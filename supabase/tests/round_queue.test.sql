-- The round queue (20261122000100_round_queue.sql).
--
-- Dates are derived: rounds in the queue are laid out back to back, later rounds close up when an
-- earlier one leaves, a round that has started stays put, and "run again" copies without touching
-- the original run's days or the completions on them.

begin;
select plan(13);

set local role postgres;

insert into churches (id, name_en, name_am)
  values ('a1a1a1a1-0000-4000-8000-000000000001', 'Queue', 'ወረፋ');
insert into ministries (id, church_id, name_en, name_am)
  values ('a1a1a1a1-0000-4000-8000-000000000002',
          'a1a1a1a1-0000-4000-8000-000000000001', 'Youth', 'ወጣቶች');

insert into auth.users (id, email, instance_id, aud, role)
  values ('a1a1a1a1-0000-4000-8000-0000000000a1', 'qadmin@example.com',
          '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
         ('a1a1a1a1-0000-4000-8000-0000000000b1', 'qreader@example.com',
          '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
insert into profiles (id, church_id, ministry_id, display_name, role, joined_on)
  values ('a1a1a1a1-0000-4000-8000-0000000000a1',
          'a1a1a1a1-0000-4000-8000-000000000001',
          'a1a1a1a1-0000-4000-8000-000000000002', 'Admin', 'admin', ministry_today() - 30),
         ('a1a1a1a1-0000-4000-8000-0000000000b1',
          'a1a1a1a1-0000-4000-8000-000000000001',
          'a1a1a1a1-0000-4000-8000-000000000002', 'Reader', 'user', ministry_today() - 30);
insert into streak_state (user_id) values
  ('a1a1a1a1-0000-4000-8000-0000000000a1'), ('a1a1a1a1-0000-4000-8000-0000000000b1');

-- Two draft rounds: A has one book of 3 days, B one book of 2.
insert into rounds (id, church_id, ministry_id, phase_code, round_code, starts_on, status)
  values ('a1a1a1a1-1000-4000-8000-00000000000a', 'a1a1a1a1-0000-4000-8000-000000000001',
          'a1a1a1a1-0000-4000-8000-000000000002', '91', '01', ministry_today(), 'draft'),
         ('a1a1a1a1-1000-4000-8000-00000000000b', 'a1a1a1a1-0000-4000-8000-000000000001',
          'a1a1a1a1-0000-4000-8000-000000000002', '91', '02', ministry_today(), 'draft');
insert into books (id, church_id, round_id, sequence, source_id, title_en, title_am)
  values ('a1a1a1a1-2000-4000-8000-00000000000a', 'a1a1a1a1-0000-4000-8000-000000000001',
          'a1a1a1a1-1000-4000-8000-00000000000a', 1, 'BOOK 01', 'Ruth', 'ሩት'),
         ('a1a1a1a1-2000-4000-8000-00000000000b', 'a1a1a1a1-0000-4000-8000-000000000001',
          'a1a1a1a1-1000-4000-8000-00000000000b', 1, 'BOOK 01', 'Psalms', 'መዝሙር');
insert into devotion_days (church_id, book_id, day_number, topic_en, topic_am)
  select 'a1a1a1a1-0000-4000-8000-000000000001', 'a1a1a1a1-2000-4000-8000-00000000000a', n, 'A' || n, 'አ' || n
    from generate_series(1, 3) n;
insert into devotion_days (church_id, book_id, day_number, topic_en, topic_am)
  select 'a1a1a1a1-0000-4000-8000-000000000001', 'a1a1a1a1-2000-4000-8000-00000000000b', n, 'B' || n, 'ለ' || n
    from generate_series(1, 2) n;

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"a1a1a1a1-0000-4000-8000-0000000000a1","role":"authenticated"}';

-- ----------------------------------------------------------- back to back
select lives_ok(
  $$select schedule_round('a1a1a1a1-1000-4000-8000-00000000000a', ministry_today() + 10, 0)$$,
  'a round can be added to the schedule with a start date');
select lives_ok(
  $$select schedule_round('a1a1a1a1-1000-4000-8000-00000000000b', null, 0)$$,
  'and a second one after it');

select is(
  (select array_agg(d.scheduled_date order by d.scheduled_date)
     from devotion_days d where d.book_id = 'a1a1a1a1-2000-4000-8000-00000000000a'),
  array[ministry_today() + 10, ministry_today() + 11, ministry_today() + 12],
  'the first round starts where it was told to, one day each');
select is(
  (select min(d.scheduled_date) from devotion_days d where d.book_id = 'a1a1a1a1-2000-4000-8000-00000000000b'),
  ministry_today() + 13,
  'the second starts the day after the first ends');
select is(
  (select status::text from rounds where id = 'a1a1a1a1-1000-4000-8000-00000000000b'),
  'published', 'adding to the schedule is the moment it goes live');

-- ------------------------------------------------------------- the guard
select throws_ok(
  $$update devotion_days set scheduled_date = ministry_today() + 99
     where book_id = 'a1a1a1a1-2000-4000-8000-00000000000b' and day_number = 1$$,
  '23514', null, 'a date inside the queue cannot be set by hand');

-- ------------------------------------------------------------ closing gaps
select lives_ok(
  $$select unschedule_round('a1a1a1a1-1000-4000-8000-00000000000a')$$,
  'a round that has not started can leave the schedule');
select is(
  (select min(d.scheduled_date) from devotion_days d where d.book_id = 'a1a1a1a1-2000-4000-8000-00000000000b'),
  ministry_today() + 1,
  'the round after it closes up the gap');
select is(
  (select count(*)::int from devotion_days d where d.book_id = 'a1a1a1a1-2000-4000-8000-00000000000a'
      and d.scheduled_date is not null),
  0, 'and the round that left has no dates left');

-- ---------------------------------------------------- a started round stays
select throws_ok(
  $$select unschedule_round('a1a1a1a1-1000-4000-8000-00000000000b')$$,
  'P0001', null, 'a round whose days are already reaching members cannot be pulled back');

-- ---------------------------------------------------------------- run again
select lives_ok(
  $$select repeat_round('a1a1a1a1-1000-4000-8000-00000000000b')$$,
  'a round can be run again');
select is(
  (select count(*)::int from devotion_days d join books b on b.id = d.book_id
     join rounds r on r.id = b.round_id
    where r.copied_from = 'a1a1a1a1-1000-4000-8000-00000000000b' and d.scheduled_date is null
      and d.status = 'draft'),
  2, 'the copy has the same days, undated and as drafts');
select is(
  (select min(d.scheduled_date) from devotion_days d where d.book_id = 'a1a1a1a1-2000-4000-8000-00000000000b'),
  ministry_today() + 1, 'while the first run keeps its dates');

select * from finish();
rollback;
