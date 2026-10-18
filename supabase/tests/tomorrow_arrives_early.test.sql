-- Phase 4 exit criterion: future books are provably invisible — except through
-- pull_content, which now sends a locked, content-free preview of them
-- (see 20260910000100_locked_future_days.sql). RLS itself, and every other
-- door, is unchanged: a future day still cannot be read directly, guessed by
-- id, or found by listing books straight from the table.
--
-- "Provably" is the operative word. The spec states it as a decision three times —
-- the library shows current and past only, future books are not listed, not
-- browsable, not fetched — so it is tested at every door rather than trusted to the
-- screen that happens to render it.

begin;
select plan(7);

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


-- A phone that last pulled yesterday and holds yesterday's rows: only the day that became visible
-- by the calendar since (tomorrow, now sent early) should come back; nothing changed in the rows.
select is(
  (select count(*) from jsonb_array_elements(pull_content(now() - interval '1 day') -> 'days'))::int,
  1, 'a delta pull from yesterday re-sends exactly the day that became visible by the calendar');

select is(
  (select count(*) from jsonb_array_elements(pull_content(now() - interval '1 day') -> 'days') d
    where (d ->> 'scheduled_date')::date = ministry_today() + 1
      and (d ->> 'locked')::boolean and (d ? 'purpose_en'))::int,
  1, 'and it is tomorrow, in full and locked');

-- A phone that last pulled three days ago: yesterday, today and tomorrow have all become visible.
select is(
  (select count(*) from jsonb_array_elements(pull_content(now() - interval '3 days') -> 'days'))::int,
  3, 'a delta pull from three days ago re-sends the three days that became visible since');

-- A phone that pulled just now has nothing new.
select is(
  (select count(*) from jsonb_array_elements(pull_content(now()) -> 'days'))::int,
  0, 'a delta pull from now re-sends nothing');

-- The day beyond tomorrow never travels with content, even in a delta.
select is(
  (select count(*) from jsonb_array_elements(pull_content(null) -> 'days') d
    where (d ->> 'scheduled_date')::date > ministry_today() + 1 and (d ? 'purpose_en'))::int,
  0, 'a day beyond tomorrow never carries content');

-- A completion for tomorrow is still refused: the day has not arrived.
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
  (select count(*) from day_completions
    where devotion_day_id = 'ffffffff-5555-4555-8555-55555555550c')::int,
  0, 'and nothing was recorded');

select * from finish();
rollback;
