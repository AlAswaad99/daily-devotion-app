-- Abide — the round queue.
--
-- Scheduling used to be four disconnected things: a round's `starts_on` that dated nothing, a
-- per-book "assign dates" form, an import-time start date, and a calendar that only displayed. This
-- makes dates DERIVED. A round is either being prepared (`queue_position` null, status 'draft') or in
-- the queue (`queue_position` set, status 'published'); every queue change calls `reschedule_queue`,
-- which lays the rounds' days out back to back in one transaction.
--
-- Nothing here changes what members can read. RLS and `pull_content` still look at `status` and
-- `scheduled_date`; these functions are simply the only thing that writes them for a queued round.
--
-- This migration is additive and moves no existing data. Putting today's published rounds into the
-- queue is a separate, reviewed step: supabase/data-moves/20261122_round_queue_backfill.sql.

alter table rounds
  add column queue_position   int,
  -- Days left empty before this round starts. Only means something while the round has not started.
  add column gap_days         int not null default 0 check (gap_days >= 0),
  -- An explicit "not before" date. Null means "straight after the round before it".
  add column start_not_before date,
  add column copied_from      uuid references rounds (id) on delete set null,
  add column run_number       int not null default 1 check (run_number >= 1);

create index rounds_queue_idx on rounds (ministry_id, queue_position)
  where queue_position is not null;

comment on column rounds.queue_position is
  'Order in the schedule queue. Null = still being prepared. Set only by the queue functions.';

-- ----------------------------------------------------------------- helpers

-- A day is frozen when members may already have it (it is within the three-day early window) or
-- anyone has finished it. Frozen days never move. SECURITY DEFINER because completions are
-- own-row-only under RLS and an admin could not otherwise see anyone else's.
create or replace function day_is_frozen(p_day uuid, p_date date)
  returns boolean
  language sql stable security definer set search_path = public
as $fn$
  select p_date is not null
    and (p_date <= ministry_today() + 3
         or exists (select 1 from day_completions c where c.devotion_day_id = p_day))
$fn$;

create or replace function round_is_started(p_round uuid)
  returns boolean
  language sql stable security definer set search_path = public
as $fn$
  select exists (
    select 1
    from devotion_days d
    join books b on b.id = d.book_id
    where b.round_id = p_round
      and day_is_frozen(d.id, d.scheduled_date))
$fn$;

revoke all on function day_is_frozen(uuid, date) from public;
revoke all on function round_is_started(uuid) from public;
grant execute on function round_is_started(uuid) to authenticated;

-- ------------------------------------------------------------------- core

-- Lay every queued round's unfrozen days out, back to back, in queue order. Frozen days keep their
-- dates and the next day follows them. Internal: callers below check who is asking.
create or replace function reschedule_queue(p_ministry uuid)
  returns void
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_church  uuid;
  v_today   date := ministry_today();
  v_cursor  date;
  v_round   record;
  v_day     record;
  v_placed  boolean;
begin
  select church_id into v_church from ministries where id = p_ministry;
  if v_church is null then
    raise exception 'unknown ministry';
  end if;

  -- 1. Free every day that is allowed to move. Done first and separately because the one-per-date
  --    unique index is checked row by row, so shuffling dates in place could collide mid-statement.
  update devotion_days dd
     set scheduled_date = null
    from books b, rounds r
   where dd.book_id = b.id
     and b.round_id = r.id
     and r.ministry_id = p_ministry
     and r.queue_position is not null
     and dd.scheduled_date is not null
     and not day_is_frozen(dd.id, dd.scheduled_date);

  -- 2. Walk the queue.
  for v_round in
    select * from rounds
     where ministry_id = p_ministry and queue_position is not null
     order by queue_position
  loop
    v_placed := false;

    for v_day in
      select d.id, d.scheduled_date
        from devotion_days d
        join books b on b.id = d.book_id
       where b.round_id = v_round.id
       order by b.sequence, d.day_number
    loop
      if v_day.scheduled_date is not null then
        -- Frozen: it stays; whatever follows continues after it.
        v_cursor := greatest(coalesce(v_cursor, v_day.scheduled_date + 1), v_day.scheduled_date + 1);
        v_placed := true;
        continue;
      end if;

      if not v_placed then
        -- First movable day of a round that has not started: this is where the round begins.
        if v_cursor is null then
          v_cursor := greatest(coalesce(v_round.start_not_before, v_today + 1), v_today + 1);
        else
          v_cursor := greatest(v_cursor + v_round.gap_days,
                               coalesce(v_round.start_not_before, v_cursor),
                               v_today + 1);
        end if;
        v_placed := true;
      end if;

      -- A date held by something outside the queue (content not yet moved into it) is skipped
      -- rather than failing the whole reschedule.
      while exists (select 1 from devotion_days
                     where church_id = v_church and scheduled_date = v_cursor) loop
        v_cursor := v_cursor + 1;
      end loop;

      update devotion_days set scheduled_date = v_cursor where id = v_day.id;
      v_cursor := v_cursor + 1;
    end loop;

    update rounds
       set starts_on = coalesce((
             select min(d.scheduled_date)
               from devotion_days d join books b on b.id = d.book_id
              where b.round_id = v_round.id), starts_on)
     where id = v_round.id;
  end loop;
end;
$fn$;

revoke all on function reschedule_queue(uuid) from public;

-- Common guard for the actions below: an admin, acting on a round in their own ministry.
create or replace function queue_guard(p_round uuid)
  returns rounds
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_round rounds;
begin
  if not auth_is_admin() then
    raise exception 'Only a leader can change the schedule.' using errcode = '42501';
  end if;
  select * into v_round from rounds where id = p_round and ministry_id = auth_ministry_id();
  if not found then
    raise exception 'That round does not exist.' using errcode = 'P0002';
  end if;
  return v_round;
end;
$fn$;

revoke all on function queue_guard(uuid) from public;

-- Add a round to the end of the schedule. This is also the moment it goes live: its books and days
-- are published together and given their dates, and members see each day when its date arrives.
create or replace function schedule_round(
  p_round uuid, p_start_not_before date default null, p_gap_days int default 0
) returns jsonb
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_round rounds := queue_guard(p_round);
  v_days  int;
  v_first date;
  v_last  date;
begin
  if v_round.queue_position is not null then
    raise exception 'That round is already in the schedule.';
  end if;

  select count(*) into v_days
    from devotion_days d join books b on b.id = d.book_id where b.round_id = p_round;
  if v_days = 0 then
    raise exception 'This round has no days yet, so there is nothing to schedule.';
  end if;

  update books set status = 'published' where round_id = p_round;
  update devotion_days set status = 'published'
   where book_id in (select id from books where round_id = p_round);

  update rounds
     set status = 'published',
         queue_position = coalesce((select max(queue_position) from rounds
                                     where ministry_id = v_round.ministry_id), 0) + 1,
         gap_days = greatest(coalesce(p_gap_days, 0), 0),
         start_not_before = p_start_not_before
   where id = p_round;

  perform reschedule_queue(v_round.ministry_id);

  select min(d.scheduled_date), max(d.scheduled_date) into v_first, v_last
    from devotion_days d join books b on b.id = d.book_id where b.round_id = p_round;

  return jsonb_build_object('first_date', v_first, 'last_date', v_last, 'days', v_days);
end;
$fn$;

-- Take a round that has not started back out of the schedule. Later rounds close up the gap.
create or replace function unschedule_round(p_round uuid)
  returns void
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_round rounds := queue_guard(p_round);
begin
  if v_round.queue_position is null then
    return;
  end if;
  if round_is_started(p_round) then
    raise exception 'This round has already started, so it cannot be taken out of the schedule.';
  end if;

  update devotion_days set scheduled_date = null, status = 'draft'
   where book_id in (select id from books where round_id = p_round);
  update books set status = 'draft' where round_id = p_round;
  update rounds set status = 'draft', queue_position = null, start_not_before = null, gap_days = 0
   where id = p_round;

  -- Close the numbering up, then the dates.
  update rounds r set queue_position = n.rn
    from (select id, row_number() over (order by queue_position) as rn
            from rounds where ministry_id = v_round.ministry_id and queue_position is not null) n
   where r.id = n.id;

  perform reschedule_queue(v_round.ministry_id);
end;
$fn$;

-- Move a round that has not started to a new place in the queue (1 = first). A round that has begun
-- keeps its place, and nothing can be moved ahead of it.
create or replace function move_round(p_round uuid, p_to int)
  returns void
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_round   rounds := queue_guard(p_round);
  v_ids     uuid[];
  v_started int := 0;
  v_target  int;
  v_id      uuid;
begin
  if v_round.queue_position is null then
    raise exception 'That round is not in the schedule yet.';
  end if;
  if round_is_started(p_round) then
    raise exception 'This round has already started and cannot be moved.';
  end if;

  select coalesce(array_agg(id order by queue_position), '{}') into v_ids
    from rounds where ministry_id = v_round.ministry_id and queue_position is not null;

  foreach v_id in array v_ids loop
    exit when not round_is_started(v_id);
    v_started := v_started + 1;
  end loop;

  v_ids := array_remove(v_ids, p_round);
  v_target := least(greatest(p_to, v_started + 1), coalesce(array_length(v_ids, 1), 0) + 1);
  v_ids := v_ids[1:v_target - 1] || p_round || v_ids[v_target:coalesce(array_length(v_ids, 1), 0)];

  update rounds r set queue_position = o.ord
    from unnest(v_ids) with ordinality as o(id, ord)
   where r.id = o.id;

  perform reschedule_queue(v_round.ministry_id);
end;
$fn$;

-- Change the gap before a round, or the earliest date it may start.
create or replace function set_round_timing(p_round uuid, p_gap_days int, p_start_not_before date)
  returns void
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_round rounds := queue_guard(p_round);
begin
  if v_round.queue_position is not null and round_is_started(p_round) then
    raise exception 'This round has already started, so its start cannot change.';
  end if;
  update rounds
     set gap_days = greatest(coalesce(p_gap_days, 0), 0), start_not_before = p_start_not_before
   where id = p_round;
  if v_round.queue_position is not null then
    perform reschedule_queue(v_round.ministry_id);
  end if;
end;
$fn$;

-- Run a round again: a fresh copy of the round, its books, its days and its closing questions,
-- as a draft. The first run is untouched — its days, dates and everybody's completions stay exactly
-- as they were, which is the whole reason this copies instead of re-dating.
create or replace function repeat_round(p_round uuid)
  returns uuid
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_round  rounds := queue_guard(p_round);
  v_new    uuid;
  v_root   uuid := coalesce(v_round.copied_from, v_round.id);
  v_code   text;
  v_colour text;
begin
  select lpad((coalesce(max(round_code::int), 0) + 1)::text, 2, '0') into v_code
    from rounds where ministry_id = v_round.ministry_id and round_code ~ '^\d+$';

  -- Least-used colour, so the calendar tells neighbouring rounds apart.
  select c.k into v_colour
    from unnest(array['terracotta','blue','green','violet','gold','magenta']) as c(k)
    left join rounds r on r.colour = c.k and r.ministry_id = v_round.ministry_id
   group by c.k
   order by count(r.id), c.k
   limit 1;

  insert into rounds (church_id, ministry_id, phase_id, phase_code, round_code,
                      main_verse_en, main_verse_am, starts_on, status, colour,
                      copied_from, run_number)
  values (v_round.church_id, v_round.ministry_id, v_round.phase_id, v_round.phase_code, v_code,
          v_round.main_verse_en, v_round.main_verse_am, ministry_today() + 1, 'draft',
          coalesce(v_colour, v_round.colour), v_root,
          1 + (select count(*) from rounds where id = v_root or copied_from = v_root))
  returning id into v_new;

  insert into books (church_id, round_id, sequence, source_id, title_en, title_am, status)
  select church_id, v_new, sequence, source_id,
         regexp_replace(title_en, ' \(Archived\)$', ''),
         regexp_replace(title_am, ' \(Archived\)$', ''),
         'draft'
    from books where round_id = p_round;

  insert into devotion_days (church_id, book_id, day_number, kind, topic_en, topic_am,
                             purpose_en, purpose_am, prayer_en, prayer_am,
                             passage, key_verses, cross_refs,
                             passage_raw, key_verses_raw, cross_refs_raw,
                             expected_seconds, expected_seconds_overridden,
                             scheduled_date, status)
  select d.church_id, nb.id, d.day_number, d.kind, d.topic_en, d.topic_am,
         d.purpose_en, d.purpose_am, d.prayer_en, d.prayer_am,
         d.passage, d.key_verses, d.cross_refs,
         d.passage_raw, d.key_verses_raw, d.cross_refs_raw,
         d.expected_seconds, d.expected_seconds_overridden,
         null, 'draft'
    from devotion_days d
    join books ob on ob.id = d.book_id and ob.round_id = p_round
    join books nb on nb.round_id = v_new and nb.sequence = ob.sequence;

  insert into summary_questions (church_id, book_id, ordinal, question_en, question_am)
  select q.church_id, nb.id, q.ordinal, q.question_en, q.question_am
    from summary_questions q
    join books ob on ob.id = q.book_id and ob.round_id = p_round
    join books nb on nb.round_id = v_new and nb.sequence = ob.sequence;

  return v_new;
end;
$fn$;

-- Called after a day is added to or removed from a round that is already in the schedule: the new day
-- goes live with its round and every date after it shifts to keep the days back to back.
create or replace function refresh_schedule()
  returns void
  language plpgsql security definer set search_path = public
as $fn$
begin
  if not auth_is_admin() then
    raise exception 'Only a leader can change the schedule.' using errcode = '42501';
  end if;

  update devotion_days set status = 'published'
   where status = 'draft'
     and book_id in (select b.id from books b join rounds r on r.id = b.round_id
                      where r.ministry_id = auth_ministry_id() and r.queue_position is not null);

  perform reschedule_queue(auth_ministry_id());
end;
$fn$;

revoke all on function refresh_schedule() from public;
grant execute on function refresh_schedule() to authenticated;

revoke all on function schedule_round(uuid, date, int) from public;
revoke all on function unschedule_round(uuid) from public;
revoke all on function move_round(uuid, int) from public;
revoke all on function set_round_timing(uuid, int, date) from public;
revoke all on function repeat_round(uuid) from public;
grant execute on function schedule_round(uuid, date, int) to authenticated;
grant execute on function unschedule_round(uuid) to authenticated;
grant execute on function move_round(uuid, int) to authenticated;
grant execute on function set_round_timing(uuid, int, date) to authenticated;
grant execute on function repeat_round(uuid) to authenticated;

-- ---------------------------------------------------------------- fixing a hole
--
-- A published round could be deleted-blocked but a *copied draft* may be deleted freely, and a draft
-- round that was once queued and taken out again has no dates left. Neither needs a guard change.
-- What does need one: an admin editing a day inside a queued round must never be able to hand-set
-- a date any more, or the queue and the days disagree. Dates are derived; refuse a direct change
-- to a queued round's day unless it comes from the queue functions (which run as the owner role).
-- Deliberately NOT security definer: current_user must be the caller's role. The queue functions
-- above are definer functions, so inside them it is the owner and this lets them through.
create or replace function block_manual_queued_date() returns trigger
  language plpgsql set search_path = public as $fn$
begin
  if new.scheduled_date is distinct from old.scheduled_date
     and current_user = 'authenticated'
     and exists (select 1 from books b join rounds r on r.id = b.round_id
                  where b.id = new.book_id and r.queue_position is not null) then
    raise exception 'Dates in the schedule are set automatically. Move the round instead.'
      using errcode = '23514';
  end if;
  return new;
end;
$fn$;

create trigger devotion_days_block_manual_date before update of scheduled_date on devotion_days
  for each row execute function block_manual_queued_date();
