-- The next three days reach the phone early, locked until their date
-- (20261019000100_tomorrow_arrives_early.sql, then 20261020000100_days_arrive_three_early.sql).
--
-- pull_content sends every day up to three days ahead in full, marked locked, and a day beyond
-- that as a content-free preview. A delta pull (p_since) also re-sends a day that became visible
-- by the calendar alone since the last pull, which a changed-row filter would never do. A
-- completion for a day that has not arrived is still refused, content on the phone or not.
-- Every day's updated_at is aged below so that only the calendar can make a day newly visible.

begin;
select plan(9);

set local role postgres;

insert into churches (id, name_en, name_am)
  values ('ffffffff-1111-4111-8111-111111111111', 'Visibility', 'ታይነት');
insert into ministries (id, church_id, name_en, name_am)
  values ('ffffffff-2222-4222-8222-222222222222',
          'ffffffff-1111-4111-8111-111111111111', 'Youth', 'ወጣቶች');

insert into auth.users (id, email, instance_id, aud, role)
  values ('ffffffff-0000-4000-8000-000000000001', 'member@example.com',
          '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
         ('ffffffff-0000-4000-8000-000000000002', 'admin@example.com',
          '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

insert into profiles (id, church_id, ministry_id, display_name, role, joined_on)
  values ('ffffffff-0000-4000-8000-000000000001',
          'ffffffff-1111-4111-8111-111111111111',
          'ffffffff-2222-4222-8222-222222222222', 'Member', 'user', ministry_today() - 5),
         ('ffffffff-0000-4000-8000-000000000002',
          'ffffffff-1111-4111-8111-111111111111',
          'ffffffff-2222-4222-8222-222222222222', 'Admin', 'admin', ministry_today() - 5);

insert into rounds (id, church_id, ministry_id, phase_code, round_code, starts_on, status)
  values ('ffffffff-3333-4333-8333-333333333333',
          'ffffffff-1111-4111-8111-111111111111',
          'ffffffff-2222-4222-8222-222222222222', '55', '01',
          ministry_today() - 5, 'published');

-- A book being read now, and a book whose days are all still ahead.
insert into books (id, church_id, round_id, sequence, source_id, title_en, title_am, status)
  values ('ffffffff-4444-4444-8444-44444444444a',
          'ffffffff-1111-4111-8111-111111111111',
          'ffffffff-3333-4333-8333-333333333333', 1, 'NOW', 'Current', 'አሁን', 'published'),
         ('ffffffff-4444-4444-8444-44444444444b',
          'ffffffff-1111-4111-8111-111111111111',
          'ffffffff-3333-4333-8333-333333333333', 2, 'NEXT', 'Future', 'ወደፊት', 'published'),
         -- And one the admin has not published at all.
         ('ffffffff-4444-4444-8444-44444444444c',
          'ffffffff-1111-4111-8111-111111111111',
          'ffffffff-3333-4333-8333-333333333333', 3, 'DRAFT', 'Draft', 'ረቂቅ', 'draft');

insert into devotion_days (id, church_id, book_id, day_number, topic_en, topic_am,
                           status, scheduled_date)
values
  ('ffffffff-5555-4555-8555-55555555550a', 'ffffffff-1111-4111-8111-111111111111',
   'ffffffff-4444-4444-8444-44444444444a', 1, 'yesterday', 'x', 'published',
   ministry_today() - 1),
  ('ffffffff-5555-4555-8555-55555555550b', 'ffffffff-1111-4111-8111-111111111111',
   'ffffffff-4444-4444-8444-44444444444a', 2, 'today', 'x', 'published', ministry_today()),
  -- Every day of the next book is in the future.
  ('ffffffff-5555-4555-8555-55555555550c', 'ffffffff-1111-4111-8111-111111111111',
   'ffffffff-4444-4444-8444-44444444444b', 1, 'tomorrow', 'x', 'published',
   ministry_today() + 1),
  ('ffffffff-5555-4555-8555-55555555550f', 'ffffffff-1111-4111-8111-111111111111',
   'ffffffff-4444-4444-8444-44444444444b', 3, 'in two days', 'x', 'published',
   ministry_today() + 2),
  ('ffffffff-5555-4555-8555-555555555510', 'ffffffff-1111-4111-8111-111111111111',
   'ffffffff-4444-4444-8444-44444444444b', 4, 'in three days', 'x', 'published',
   ministry_today() + 3),
  ('ffffffff-5555-4555-8555-555555555511', 'ffffffff-1111-4111-8111-111111111111',
   'ffffffff-4444-4444-8444-44444444444b', 5, 'in four days', 'x', 'published',
   ministry_today() + 4),
  ('ffffffff-5555-4555-8555-55555555550d', 'ffffffff-1111-4111-8111-111111111111',
   'ffffffff-4444-4444-8444-44444444444b', 2, 'next week', 'x', 'published',
   ministry_today() + 7),
  -- A published day inside an unpublished book.
  ('ffffffff-5555-4555-8555-55555555550e', 'ffffffff-1111-4111-8111-111111111111',
   'ffffffff-4444-4444-8444-44444444444c', 1, 'drafted', 'x', 'published',
   ministry_today() - 2);

insert into summary_questions (church_id, book_id, ordinal, question_en, question_am)
  values ('ffffffff-1111-4111-8111-111111111111',
          'ffffffff-4444-4444-8444-44444444444b', 1, 'A future question', 'x');


alter table devotion_days disable trigger user;
update devotion_days set updated_at = now() - interval '10 days';
alter table devotion_days enable trigger user;

set local role authenticated;
set local request.jwt.claims to
  '{"sub":"ffffffff-0000-4000-8000-000000000001","role":"authenticated"}';

-- A phone that last pulled yesterday holds everything visible then (up to today + 2): only the day
-- that has since come within three days of today, today + 3, should come back.
select is(
  (select count(*) from jsonb_array_elements(pull_content(now() - interval '1 day') -> 'days'))::int,
  1, 'a delta pull from yesterday re-sends exactly the day that became visible by the calendar');

select is(
  (select count(*) from jsonb_array_elements(pull_content(now() - interval '1 day') -> 'days') d
    where (d ->> 'scheduled_date')::date = ministry_today() + 3
      and (d ->> 'locked')::boolean and (d ? 'purpose_en'))::int,
  1, 'and it is in full and locked');

-- A phone that last pulled three days ago: the next three days have all become visible since.
select is(
  (select count(*) from jsonb_array_elements(pull_content(now() - interval '3 days') -> 'days'))::int,
  3, 'a delta pull from three days ago re-sends tomorrow and the two days after');

-- A phone that pulled just now has nothing new.
select is(
  (select count(*) from jsonb_array_elements(pull_content(now()) -> 'days'))::int,
  0, 'a delta pull from now re-sends nothing');

-- A full pull: the three days ahead carry content, locked.
select is(
  (select count(*) from jsonb_array_elements(pull_content(null) -> 'days') d
    where (d ->> 'scheduled_date')::date > ministry_today()
      and (d ->> 'scheduled_date')::date <= ministry_today() + 3
      and (d ->> 'locked')::boolean and (d ? 'purpose_en'))::int,
  3, 'tomorrow and the two days after arrive in full, still locked');

-- Beyond that, a preview with no content field at all.
select is(
  (select count(*) from jsonb_array_elements(pull_content(null) -> 'days') d
    where (d ->> 'scheduled_date')::date > ministry_today() + 3
      and (d ->> 'locked')::boolean and not (d ? 'purpose_en'))::int,
  2, 'a day four days ahead, and one a week ahead, are previews with no content');

-- An early day cannot be completed: it has not arrived.
select is(
  (select jsonb_array_length(sync_outbox(jsonb_build_array(jsonb_build_object(
      'client_id', '22222222-0000-4000-8000-000000000001',
      'entity', 'completion',
      'payload', jsonb_build_object(
        'devotion_day_id', 'ffffffff-5555-4555-8555-55555555550c',
        'client_completed_at', now()))
   )) -> 'rejected')),
  1, 'a completion for tomorrow is rejected even though its content is on the phone');

select is(
  (select jsonb_array_length(sync_outbox(jsonb_build_array(jsonb_build_object(
      'client_id', '22222222-0000-4000-8000-000000000002',
      'entity', 'completion',
      'payload', jsonb_build_object(
        'devotion_day_id', 'ffffffff-5555-4555-8555-555555555510',
        'client_completed_at', now()))
   )) -> 'rejected')),
  1, 'and so is one for the day three days ahead');

select is(
  (select count(*) from day_completions
    where devotion_day_id in ('ffffffff-5555-4555-8555-55555555550c',
                              'ffffffff-5555-4555-8555-555555555510'))::int,
  0, 'and nothing was recorded');

select * from finish();
rollback;
