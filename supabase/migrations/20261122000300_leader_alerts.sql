-- Abide — tell the leaders when something needs them, on Telegram.
--
-- Two things a leader should not have to open the dashboard to find out:
--   * someone new has joined the ministry, and
--   * the schedule is about to run out (7 days left, then 3), so the next round can be added in time.
--
-- Leaders already have Telegram linked — it is how they sign in — so the message goes to the same chat
-- the bot already talks to them in.
--
-- The hop is the one notifications use: pg_cron → pg_net → an Edge Function that holds the bot token.
-- Alerts are queued here, in the database, with a `dedupe_key` so the same thing is never sent twice;
-- the function (send-leader-alerts) only delivers what is waiting.
--
-- Nothing in this table is reachable from the dashboard or the app: no policy exists for any role, so
-- only the service role and the functions below can touch it.

create table leader_alerts (
  id          uuid primary key default gen_random_uuid(),
  ministry_id uuid not null references ministries (id) on delete cascade,
  kind        text not null check (kind in ('new_member', 'schedule_low')),
  -- What makes this alert "the same one": a member's id, or a threshold plus the date the schedule ends
  -- on. Adding a round moves that date, which re-arms the warning for the new end date.
  dedupe_key  text not null,
  body        text not null,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  error       text,
  unique (ministry_id, dedupe_key)
);

alter table leader_alerts enable row level security;

create index leader_alerts_pending_idx on leader_alerts (created_at) where sent_at is null;

-- --------------------------------------------------------------- new members

create or replace function queue_new_member_alert() returns trigger
  language plpgsql security definer set search_path = public as $fn$
begin
  -- A leader being appointed, or one created by hand, is not "someone joined".
  if new.role::text <> 'user' then
    return new;
  end if;

  insert into leader_alerts (ministry_id, kind, dedupe_key, body)
  values (new.ministry_id, 'new_member', 'member:' || new.id,
          '👋 ' || coalesce(nullif(trim(new.display_name), ''), 'Someone new') ||
          ' just joined. You can see them under Members in the dashboard.')
  on conflict (ministry_id, dedupe_key) do nothing;

  return new;
end;
$fn$;

create trigger profiles_new_member_alert after insert on profiles
  for each row execute function queue_new_member_alert();

-- ------------------------------------------------------------ schedule low

-- Called by the dispatcher before each delivery. One alert per threshold per end date.
create or replace function queue_schedule_alerts() returns int
  language plpgsql security definer set search_path = public as $fn$
declare
  v_row     record;
  v_runway  int;
  v_level   int;
  v_added   int := 0;
begin
  for v_row in
    select r.ministry_id, max(d.scheduled_date) as last_date
      from devotion_days d
      join books b on b.id = d.book_id
      join rounds r on r.id = b.round_id
     where d.scheduled_date is not null and d.status = 'published'
     group by r.ministry_id
  loop
    v_runway := v_row.last_date - ministry_today();
    -- Past the end already counts as the urgent level; nothing scheduled at all is a new ministry, not
    -- an emergency, and is left alone.
    v_level := case when v_runway <= 3 then 3 when v_runway <= 7 then 7 else null end;
    continue when v_level is null;

    insert into leader_alerts (ministry_id, kind, dedupe_key, body)
    values (
      v_row.ministry_id, 'schedule_low',
      'low' || v_level || ':' || v_row.last_date,
      case
        when v_runway < 0 then
          '⚠️ The schedule has run out — members are seeing "nothing scheduled". Add the next round in Studies.'
        else
          (case when v_level = 3 then '⚠️ Only ' else '⏳ ' end) ||
          v_runway || case when v_runway = 1 then ' day' else ' days' end ||
          ' of the schedule left. Add the next round in Studies so members are not left without a devotion.'
      end)
    on conflict (ministry_id, dedupe_key) do nothing;
    if found then v_added := v_added + 1; end if;
  end loop;

  return v_added;
end;
$fn$;

-- -------------------------------------------------------------- delivery

-- What is waiting, and where each message should go: the Telegram chats of the ministry's leaders.
-- Alerts older than three days are dropped rather than delivered stale.
create or replace function due_leader_alerts()
  returns table (id uuid, body text, chat_ids bigint[])
  language sql stable security definer set search_path = public, auth as $fn$
  select a.id, a.body,
         coalesce(array(
           select distinct t.chat_id
             from profiles p
             join auth.users u on u.id = p.id
             join telegram_links t on replace(t.phone, '+', '') = replace(u.phone, '+', '')
            where p.ministry_id = a.ministry_id
              and p.role::text in ('admin', 'owner')), '{}'::bigint[])
    from leader_alerts a
   where a.sent_at is null
     and a.created_at > now() - interval '3 days'
   order by a.created_at
   limit 50
$fn$;

create or replace function finish_leader_alert(p_id uuid, p_error text default null) returns void
  language sql security definer set search_path = public as $fn$
  update leader_alerts set sent_at = now(), error = p_error where id = p_id
$fn$;

create or replace function dispatch_leader_alerts() returns bigint
  language plpgsql security definer set search_path = public, extensions as $fn$
declare
  v_target record;
begin
  perform queue_schedule_alerts();

  -- Nothing waiting: do not wake the function for nothing.
  if not exists (select 1 from leader_alerts
                  where sent_at is null and created_at > now() - interval '3 days') then
    return null;
  end if;

  select * into v_target from notification_dispatch_target();

  return net.http_post(
    url := replace(v_target.url, '/send-notifications', '/send-leader-alerts'),
    headers := jsonb_build_object(
      'content-type', 'application/json',
      'authorization', 'Bearer ' || v_target.service_key
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 20000
  );
end;
$fn$;

-- Internal machinery: cron and the service role reach these, nothing a user or the app does. Revoking
-- from `public` alone is not enough on Supabase (see 20261005000200_lock_planner_functions.sql).
revoke execute on function queue_new_member_alert() from public, anon, authenticated;
revoke execute on function queue_schedule_alerts() from public, anon, authenticated;
revoke execute on function due_leader_alerts() from public, anon, authenticated;
revoke execute on function finish_leader_alert(uuid, text) from public, anon, authenticated;
revoke execute on function dispatch_leader_alerts() from public, anon, authenticated;
grant execute on function due_leader_alerts() to service_role;
grant execute on function finish_leader_alert(uuid, text) to service_role;

do $$
begin
  -- Every ten minutes: a new member is worth knowing about soon, a schedule warning is not urgent to
  -- the minute.
  perform cron.schedule(
    'abide-leader-alerts',
    '*/10 * * * *',
    $cmd$ select dispatch_leader_alerts() $cmd$
  );
exception
  when others then
    raise notice 'leader alert scheduling skipped: %', sqlerrm;
end;
$$;
