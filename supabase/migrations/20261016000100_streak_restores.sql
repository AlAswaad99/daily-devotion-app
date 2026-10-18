-- Temuagn — the streak rework.
--
-- The rules, in short (docs/STREAK.md has every case with an example):
--   * A streak starts at seven straight scheduled days. Before that it is progress, not a streak.
--   * Once a member has seven straight days in a round, the round gives them a pool of restores:
--     15% of the round's scheduled days (summary days included), rounded up. The pool belongs to
--     the round; what is left over is not carried into the next one.
--   * A restore forgives one missed day outright. After a miss the streak is *held* — it is still
--     the member's, with a Restore button — for as long as the restores left can cover every
--     missed day between the streak and now, all of them inside the current round.
--
-- This replaces both of the old repair rules (double-up and the monthly credit) and
-- `repair_day`. `recompute_streak` mirrors `computeStreak` in packages/domain exactly, and the
-- parity test in packages/domain runs both over the same fixtures.
--
-- `streak_state` stays a cache. `repair_credits` keeps its name but now means "restores left in
-- the current round", so the old planner and the admin screens that read it keep working.

alter table streak_state
  add column if not exists run               int     not null default 0 check (run >= 0),
  add column if not exists restores_unlocked boolean not null default false,
  add column if not exists restore_total     int     not null default 0 check (restore_total >= 0),
  add column if not exists restore_used      int     not null default 0 check (restore_used >= 0);

alter table streak_state alter column repair_credits set default 0;

-- Runs of fewer than seven days are no longer a streak, and so were never a best. The restore
-- columns fill in the next time each member's streak is refreshed (every sync does it).
update streak_state set best = 0 where best < 7;
update streak_state set repair_credits = 0;

-- The days that count for a user, with the round each belongs to and the two facts the rules need
-- about each: whether it counts, and whether it counts because a restore forgave it.
create or replace function streak_days_r(p_user uuid)
  returns table (id uuid, scheduled_date date, round_id uuid, counted boolean, restored boolean)
  language sql stable security definer set search_path = public
as $fn$
  select d.id, d.scheduled_date, b.round_id,
         exists (
           select 1 from day_completions c
           where c.user_id = p_user and c.devotion_day_id = d.id and c.method <> 'backfill'),
         exists (
           select 1 from day_completions c
           where c.user_id = p_user and c.devotion_day_id = d.id and c.method = 'repair')
  from devotion_days d
  join books b on b.id = d.book_id
  join profiles p on p.id = p_user
  where p_user = auth.uid()
    and d.church_id = p.church_id
    and d.status = 'published'
    and d.scheduled_date is not null
    and d.scheduled_date >= p.joined_on
    and d.scheduled_date <= ministry_today()
  order by d.scheduled_date, d.id
$fn$;

drop function if exists recompute_streak(uuid);

/**
 * The streak, recomputed from day_completions. `streak_state` is a cache that can be dropped and
 * rebuilt; this is the source of truth.
 */
create or replace function recompute_streak(p_user uuid)
  returns table (
    current int, run int, best int, last_counted_date date, missed_dates date[],
    restores_unlocked boolean, restore_total int, restore_used int, restore_remaining int,
    held_number int, held_restored_to int, held_missed_days int,
    held_dates date[], held_day_ids uuid[])
  language plpgsql stable security definer set search_path = public
as $fn$
declare
  c_start     constant int := 7;
  v_today     date := ministry_today();
  v_ids       uuid[];
  v_dates     date[];
  v_rounds    uuid[];
  v_counted   boolean[];
  v_restored  boolean[];
  v_runlen    int[] := '{}';
  n           int;
  i           int;
  f           int;
  v_best      int := 0;
  v_last      date;
  v_missed    date[] := '{}';
  v_closed    int;
  v_run       int := 0;
  v_round     uuid;
  v_round_days int := 0;
  v_first     date;
  v_total     int := 0;
  v_unlocked  boolean := false;
  v_used      int := 0;
  v_remaining int := 0;
  v_cost      int := 0;
  v_before    int;
  v_gap_ok    boolean;
  v_gap_dates date[] := '{}';
  v_gap_ids   uuid[] := '{}';
  v_h_number  int;
  v_h_to      int;
  v_h_dates   date[];
  v_h_ids     uuid[];
begin
  -- SECURITY DEFINER: without this, any authenticated user could read anyone else's streak by
  -- passing their id.
  if p_user <> auth.uid() then
    raise exception 'can only recompute your own streak' using errcode = '42501';
  end if;

  select array_agg(s.id), array_agg(s.scheduled_date), array_agg(s.round_id),
         array_agg(s.counted), array_agg(s.restored)
    into v_ids, v_dates, v_rounds, v_counted, v_restored
  from streak_days_r(p_user) s;
  n := coalesce(array_length(v_ids, 1), 0);

  -- The length of the run of counted days ending at each day; best; the last counted date; the
  -- days missed.
  for i in 1..n loop
    if v_counted[i] then
      v_runlen[i] := case when i > 1 then v_runlen[i - 1] else 0 end + 1;
      if v_runlen[i] > v_best then v_best := v_runlen[i]; end if;
      v_last := v_dates[i];
    else
      v_runlen[i] := 0;
      -- Today is still open: not completed yet is not the same as missed.
      if v_dates[i] < v_today then v_missed := v_missed || v_dates[i]; end if;
    end if;
  end loop;

  -- An uncompleted today does not break anything, so everything that looks back leaves it out.
  v_closed := n;
  if n > 0 and v_dates[n] = v_today and not v_counted[n] then v_closed := n - 1; end if;

  i := v_closed;
  while i >= 1 and v_counted[i] loop
    v_run := v_run + 1;
    i := i - 1;
  end loop;

  -- The current round, and its restores.
  if n > 0 then
    v_round := v_rounds[n];

    select count(*), min(d.scheduled_date) into v_round_days, v_first
    from devotion_days d
    join books b on b.id = d.book_id
    join profiles p on p.id = p_user
    where b.round_id = v_round
      and d.church_id = p.church_id
      and d.status = 'published'
      and b.status in ('published', 'archived')
      and d.scheduled_date is not null;

    v_total := case when v_round_days <= 0 then 0 else (v_round_days * 15 + 99) / 100 end;

    -- Seven straight days with the seventh in this round...
    for i in 1..n loop
      if v_rounds[i] = v_round and v_counted[i] and v_runlen[i] >= c_start then
        v_unlocked := true;
      end if;
      if v_rounds[i] = v_round and v_restored[i] then v_used := v_used + 1; end if;
    end loop;

    -- ...or a streak of seven already running when the round began: the pool is there on day one.
    if not v_unlocked then
      f := 0;
      for i in 1..n loop
        if v_rounds[i] = v_round then f := i; exit; end if;
      end loop;
      if f > 1 and v_dates[f] = v_first then
        v_unlocked := v_counted[f - 1] and v_runlen[f - 1] >= c_start;
      end if;
    end if;

    v_remaining := case when v_unlocked then greatest(0, v_total - v_used) else 0 end;
  end if;

  -- A streak that can still be saved. Walk back over the run just read, then over each gap of
  -- missed days and the run before it, until reaching a run that was a streak. The gaps passed on
  -- the way are what a restore has to cover: all of them, all inside this round, within what is
  -- left of the pool.
  i := v_closed - v_run;
  while i >= 1 loop
    v_gap_ok := true;
    while i >= 1 and not v_counted[i] loop
      if v_rounds[i] is distinct from v_round then v_gap_ok := false; end if;
      v_gap_dates := v_gap_dates || v_dates[i];
      v_gap_ids := v_gap_ids || v_ids[i];
      v_cost := v_cost + 1;
      i := i - 1;
    end loop;
    exit when not v_gap_ok;
    exit when v_cost > v_remaining;

    v_before := 0;
    while i >= 1 and v_counted[i] loop
      v_before := v_before + 1;
      i := i - 1;
    end loop;
    exit when v_before = 0;

    if v_before >= c_start then
      v_h_number := v_before;
      v_h_to := v_closed - i;
      select array_agg(g.d order by g.d), array_agg(g.id order by g.d)
        into v_h_dates, v_h_ids
      from unnest(v_gap_dates, v_gap_ids) as g(d, id);
      exit;
    end if;
  end loop;

  return query select
    case when v_run >= c_start then v_run else 0 end,
    v_run,
    case when v_best >= c_start then v_best else 0 end,
    v_last,
    v_missed,
    v_unlocked,
    v_total,
    v_used,
    v_remaining,
    v_h_number,
    v_h_to,
    case when v_h_number is null then null else v_cost end,
    v_h_dates,
    v_h_ids;
end;
$fn$;

/** Refresh the cache from the ledger. Safe to call as often as you like. */
create or replace function refresh_streak_state(p_user uuid)
  returns streak_state
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_calc record;
  v_row  streak_state;
begin
  select * into v_calc from recompute_streak(p_user);

  insert into streak_state as s (
    user_id, current, run, best, last_counted_date,
    repair_credits, restores_unlocked, restore_total, restore_used, updated_at)
  values (
    p_user, v_calc.current, v_calc.run, v_calc.best, v_calc.last_counted_date,
    v_calc.restore_remaining, v_calc.restores_unlocked, v_calc.restore_total,
    v_calc.restore_used, now())
  on conflict (user_id) do update
    set current = excluded.current,
        run = excluded.run,
        -- `best` never goes down, even if a completion is removed.
        best = greatest(s.best, excluded.best),
        last_counted_date = excluded.last_counted_date,
        repair_credits = excluded.repair_credits,
        restores_unlocked = excluded.restores_unlocked,
        restore_total = excluded.restore_total,
        restore_used = excluded.restore_used,
        updated_at = now()
  returning * into v_row;

  return v_row;
end;
$fn$;

/**
 * Restore the held streak: forgive every missed day between it and now, spending one restore for
 * each. The server decides what can be restored — the caller names nothing — so there is no way
 * to ask for a day the rules would not give.
 */
create or replace function restore_streak()
  returns streak_state
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_user uuid := auth.uid();
  v_calc record;
  i      int;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  -- Two restores arriving together (a double tap, two phones) are served one after the other, so
  -- the second finds nothing left to restore instead of spending the pool twice.
  insert into streak_state (user_id) values (v_user) on conflict (user_id) do nothing;
  perform 1 from streak_state where user_id = v_user for update;

  select * into v_calc from recompute_streak(v_user);
  if v_calc.held_number is null then
    raise exception 'there is no streak to restore' using errcode = '22023';
  end if;

  for i in 1..array_length(v_calc.held_day_ids, 1) loop
    insert into day_completions as c (
      user_id, devotion_day_id, completed_at, counted_for_streak, method)
    values (v_user, v_calc.held_day_ids[i], now(), true, 'repair')
    on conflict (user_id, devotion_day_id) do update
      set method = 'repair', counted_for_streak = true;

    insert into streak_events (user_id, kind, scheduled_date, meta)
    values (v_user, 'repaired', v_calc.held_dates[i], jsonb_build_object('rule', 'restore'));
  end loop;

  return refresh_streak_state(v_user);
end;
$fn$;

drop function if exists repair_day(uuid, text);

-- The old server-side notification planner asked this for the repair offer. With the old rules
-- gone there is nothing for it to offer; phones that plan their own ladder (every current build)
-- decide the offer from the streak itself.
create or replace function repairable_dates(p_user uuid, p_date date)
  returns table (missed_date date, rule text)
  language sql stable security definer set search_path = public as $fn$
  select null::date, null::text where false
$fn$;

/** How current streaks are distributed. Buckets, not people. */
create or replace function ministry_streaks()
  returns table (bucket text, members bigint)
  language sql stable security definer set search_path = public
as $fn$
  select bucket, count(*) as members
  from (
    select case
             when s.current >= 100 then '100+'
             when s.current >= 30 then '30-99'
             when s.current >= 14 then '14-29'
             when s.current >= 7 then '7-13'
             when s.run between 1 and 6 then 'building'
             else 'none'
           end as bucket
    from streak_state s
    join profiles p on p.id = s.user_id
    where auth_is_admin() and p.ministry_id = auth_ministry_id()
  ) buckets
  group by bucket
$fn$;

-- The default wording of the repair nudge, for every ministry that never edited it. A ministry that
-- wrote its own keeps its own.
update notification_templates
   set title_en = 'Your streak is on hold',
       title_am = 'ተከታታይህ ቆሟል',
       body_en  = 'Your shields can still save it before it slips away.',
       body_am  = 'ሳይጠፋ ጋሻዎችህ አሁንም ሊያድኑት ይችላሉ።'
 where kind = 'repair_available'
   and title_en = 'You can repair your streak'
   and body_en = 'A day you missed can still be put right.';

revoke all on function streak_days_r(uuid) from public, anon;
revoke all on function recompute_streak(uuid) from public, anon;
revoke all on function refresh_streak_state(uuid) from public, anon;
revoke all on function restore_streak() from public, anon;
revoke all on function repairable_dates(uuid, date) from public, anon, authenticated;
revoke all on function ministry_streaks() from public, anon;

grant execute on function streak_days_r(uuid) to authenticated;
grant execute on function recompute_streak(uuid) to authenticated;
grant execute on function restore_streak() to authenticated;
grant execute on function ministry_streaks() to authenticated;
