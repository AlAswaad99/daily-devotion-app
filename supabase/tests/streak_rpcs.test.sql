-- Phase 2: the streak RPCs.
--
-- The parity test in packages/domain proves the two engines agree on the *maths*.
-- This proves the write path enforces what only the server can: which day you are
-- allowed to complete, what method that completion gets, and that a repair rule
-- cannot be talked into restoring something it should not.

begin;
select plan(20);

set local role postgres;

insert into churches (id, name_en, name_am)
  values ('cccccccc-1111-4111-8111-111111111111', 'Streak Church', 'ፈተና');
insert into ministries (id, church_id, name_en, name_am)
  values ('cccccccc-2222-4222-8222-222222222222',
          'cccccccc-1111-4111-8111-111111111111', 'Youth', 'ወጣቶች');

insert into auth.users (id, email, instance_id, aud, role)
  values ('cccccccc-0000-4000-8000-000000000001', 'streaker@example.com',
          '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

insert into profiles (id, church_id, ministry_id, display_name, joined_on)
  values ('cccccccc-0000-4000-8000-000000000001',
          'cccccccc-1111-4111-8111-111111111111',
          'cccccccc-2222-4222-8222-222222222222', 'Streaker',
          ministry_today() - 10);
insert into streak_state (user_id)
  values ('cccccccc-0000-4000-8000-000000000001');

insert into rounds (id, church_id, ministry_id, phase_code, round_code, starts_on, status)
  values ('cccccccc-3333-4333-8333-333333333333',
          'cccccccc-1111-4111-8111-111111111111',
          'cccccccc-2222-4222-8222-222222222222', '77', '01',
          ministry_today() - 10, 'published');

insert into books (id, church_id, round_id, sequence, source_id, title_en, title_am, status)
  values ('cccccccc-4444-4444-8444-444444444444',
          'cccccccc-1111-4111-8111-111111111111',
          'cccccccc-3333-4333-8333-333333333333', 1, 'S', 'Streak', 'Streak', 'published');

-- Days at today-3 .. today, plus one in the future and one before the user joined.
insert into devotion_days (id, church_id, book_id, day_number, topic_en, topic_am,
                           status, scheduled_date)
values
  ('dddddddd-0000-4000-8000-00000000000a', 'cccccccc-1111-4111-8111-111111111111',
   'cccccccc-4444-4444-8444-444444444444', 1, 'minus3', 'x', 'published', ministry_today() - 3),
  ('dddddddd-0000-4000-8000-00000000000b', 'cccccccc-1111-4111-8111-111111111111',
   'cccccccc-4444-4444-8444-444444444444', 2, 'minus2', 'x', 'published', ministry_today() - 2),
  ('dddddddd-0000-4000-8000-00000000000c', 'cccccccc-1111-4111-8111-111111111111',
   'cccccccc-4444-4444-8444-444444444444', 3, 'minus1', 'x', 'published', ministry_today() - 1),
  ('dddddddd-0000-4000-8000-00000000000d', 'cccccccc-1111-4111-8111-111111111111',
   'cccccccc-4444-4444-8444-444444444444', 4, 'today',  'x', 'published', ministry_today()),
  ('dddddddd-0000-4000-8000-00000000000e', 'cccccccc-1111-4111-8111-111111111111',
   'cccccccc-4444-4444-8444-444444444444', 5, 'future', 'x', 'published', ministry_today() + 1),
  ('dddddddd-0000-4000-8000-00000000000f', 'cccccccc-1111-4111-8111-111111111111',
   'cccccccc-4444-4444-8444-444444444444', 6, 'prejoin','x', 'published', ministry_today() - 30);

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"cccccccc-0000-4000-8000-000000000001","role":"authenticated"}';

-- ------------------------------------------------------------ completing today
select is(
  (select run from complete_day('dddddddd-0000-4000-8000-00000000000d', 120, 1.0))::int,
  1, 'completing today starts a run of 1 (a streak only begins at seven)');

select is(
  (select method::text from day_completions
     where devotion_day_id = 'dddddddd-0000-4000-8000-00000000000d'),
  'live', 'a day completed on its own date is live');

select is(
  (select counted_for_streak from day_completions
     where devotion_day_id = 'dddddddd-0000-4000-8000-00000000000d'),
  true, 'and it counts');

-- ------------------------------------------------------------ backfilling
select is(
  (select run from complete_day('dddddddd-0000-4000-8000-00000000000b'))::int,
  1, 'backfilling a missed day does not extend the run');

select is(
  (select method::text from day_completions
     where devotion_day_id = 'dddddddd-0000-4000-8000-00000000000b'),
  'backfill', 'the method is decided by the server, not the caller');

select is(
  (select counted_for_streak from day_completions
     where devotion_day_id = 'dddddddd-0000-4000-8000-00000000000b'),
  false, 'a backfilled day never counts');

-- The client cannot pass a method, so there is no way to ask for 'live' on a past
-- day. The column constraint is the second line of defence.
select throws_ok(
  $$insert into day_completions (user_id, devotion_day_id, method, counted_for_streak)
    values ('cccccccc-0000-4000-8000-000000000001',
            'dddddddd-0000-4000-8000-00000000000a', 'backfill', true)$$,
  '23514', null,
  'a backfill that claims to count is rejected by the check constraint');

-- ------------------------------------------------------------ visibility
select throws_ok(
  $$select complete_day('dddddddd-0000-4000-8000-00000000000e')$$,
  '42501', null,
  'a future day cannot be completed');

-- Pre-join days are readable but outside streak math, so they are simply not in
-- the completable set — the same refusal a future day gets.
select throws_ok(
  $$select complete_day('dddddddd-0000-4000-8000-00000000000f')$$,
  '42501', null,
  'a pre-join day cannot be completed');

-- ------------------------------------------------------------ restoring
-- A second church, so its days do not share dates with the ones above: a 20-day round, which
-- gives a pool of three restores (15% of 20).
set local role postgres;

insert into churches (id, name_en, name_am)
  values ('eeeeeeee-1111-4111-8111-111111111111', 'Restore Church', 'ፈተና');
insert into ministries (id, church_id, name_en, name_am)
  values ('eeeeeeee-2222-4222-8222-222222222222',
          'eeeeeeee-1111-4111-8111-111111111111', 'Youth', 'ወጣቶች');

insert into auth.users (id, email, instance_id, aud, role)
  values ('eeeeeeee-0000-4000-8000-000000000001', 'held@example.com',
          '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
         ('eeeeeeee-0000-4000-8000-000000000002', 'toofar@example.com',
          '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

insert into profiles (id, church_id, ministry_id, display_name, joined_on)
  values ('eeeeeeee-0000-4000-8000-000000000001',
          'eeeeeeee-1111-4111-8111-111111111111',
          'eeeeeeee-2222-4222-8222-222222222222', 'Held', ministry_today() - 12),
         ('eeeeeeee-0000-4000-8000-000000000002',
          'eeeeeeee-1111-4111-8111-111111111111',
          'eeeeeeee-2222-4222-8222-222222222222', 'Too far', ministry_today() - 12);
insert into streak_state (user_id) values
  ('eeeeeeee-0000-4000-8000-000000000001'),
  ('eeeeeeee-0000-4000-8000-000000000002');

insert into rounds (id, church_id, ministry_id, phase_code, round_code, starts_on, status)
  values ('eeeeeeee-3333-4333-8333-333333333333',
          'eeeeeeee-1111-4111-8111-111111111111',
          'eeeeeeee-2222-4222-8222-222222222222', '88', '01',
          ministry_today() - 12, 'published');
insert into books (id, church_id, round_id, sequence, source_id, title_en, title_am, status)
  values ('eeeeeeee-4444-4444-8444-444444444444',
          'eeeeeeee-1111-4111-8111-111111111111',
          'eeeeeeee-3333-4333-8333-333333333333', 1, 'R', 'Restore', 'Restore', 'published');

-- Twenty days: twelve behind us, today, and seven to come.
insert into devotion_days (church_id, book_id, day_number, topic_en, topic_am,
                           status, scheduled_date)
select 'eeeeeeee-1111-4111-8111-111111111111',
       'eeeeeeee-4444-4444-8444-444444444444',
       n + 1, 'Day ' || (n + 1), 'x', 'published', ministry_today() - 12 + n
from generate_series(0, 19) as n;

-- Held: nine straight days, two missed, then yesterday.
insert into day_completions (user_id, devotion_day_id, method, counted_for_streak)
select 'eeeeeeee-0000-4000-8000-000000000001', d.id, 'live', true
from devotion_days d
where d.book_id = 'eeeeeeee-4444-4444-8444-444444444444'
  and (d.scheduled_date between ministry_today() - 12 and ministry_today() - 4
       or d.scheduled_date = ministry_today() - 1);

-- Too far: seven straight days, then five missed.
insert into day_completions (user_id, devotion_day_id, method, counted_for_streak)
select 'eeeeeeee-0000-4000-8000-000000000002', d.id, 'live', true
from devotion_days d
where d.book_id = 'eeeeeeee-4444-4444-8444-444444444444'
  and d.scheduled_date between ministry_today() - 12 and ministry_today() - 6;

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"eeeeeeee-0000-4000-8000-000000000001","role":"authenticated"}';

select is(
  (select held_number from recompute_streak('eeeeeeee-0000-4000-8000-000000000001'))::int,
  9, 'a streak of nine, then two missed days, is held while restores can cover them');

select is(
  (select current from recompute_streak('eeeeeeee-0000-4000-8000-000000000001'))::int,
  0, 'and the number itself is not counted until it is restored');

select is(
  (select current from restore_streak())::int,
  12, 'restoring joins the runs: nine, the two forgiven days and yesterday');

select is(
  (select restore_used from streak_state
     where user_id = 'eeeeeeee-0000-4000-8000-000000000001')::int,
  2, 'two missed days cost two restores');

select is(
  (select repair_credits from streak_state
     where user_id = 'eeeeeeee-0000-4000-8000-000000000001')::int,
  1, 'and one is left of the three the round gave');

select is(
  (select count(*) from day_completions
     where user_id = 'eeeeeeee-0000-4000-8000-000000000001' and method = 'repair')::int,
  2, 'the forgiven days are recorded as restored, not as read');

select throws_ok(
  $$select restore_streak()$$,
  '22023', null,
  'with nothing left to restore it refuses, rather than spending a restore for nothing');

set local request.jwt.claims to
  '{"sub":"eeeeeeee-0000-4000-8000-000000000002","role":"authenticated"}';

select is(
  (select restores_unlocked from recompute_streak('eeeeeeee-0000-4000-8000-000000000002')),
  true, 'seven straight days unlock the round''s restores');

select ok(
  (select held_number from recompute_streak('eeeeeeee-0000-4000-8000-000000000002')) is null,
  'but five missed days are more than the three restores the round gave');

select throws_ok(
  $$select restore_streak()$$,
  '22023', null,
  'so there is nothing the server will restore');

select ok(
  not has_function_privilege('anon', 'restore_streak()', 'execute'),
  'restoring is for signed-in members only');

select * from finish();
rollback;
