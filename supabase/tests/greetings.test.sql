-- Greetings: members read their own church's enabled ones, only admins write, and a season is a
-- well-formed run of dates.

begin;
select plan(9);

set local role postgres;

insert into churches (id, name_en, name_am) values
  ('e2000000-0000-4000-8000-000000000001', 'Greet', 'ሰላምታ'),
  ('e2000000-0000-4000-8000-000000000011', 'Elsewhere', 'ሌላ');
insert into ministries (id, church_id, name_en, name_am) values
  ('e2000000-0000-4000-8000-000000000002', 'e2000000-0000-4000-8000-000000000001', 'Youth', 'ወጣቶች'),
  ('e2000000-0000-4000-8000-000000000012', 'e2000000-0000-4000-8000-000000000011', 'Youth', 'ወጣቶች');

insert into auth.users (id, email, instance_id, aud, role) values
  ('e2000000-0000-4000-8000-00000000000a', 'member@example.com',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e2000000-0000-4000-8000-00000000000b', 'admin@example.com',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

insert into profiles (id, church_id, ministry_id, display_name, role, reminder_at, joined_on) values
  ('e2000000-0000-4000-8000-00000000000a', 'e2000000-0000-4000-8000-000000000001',
   'e2000000-0000-4000-8000-000000000002', 'Member', 'user', '06:00', ministry_today()),
  ('e2000000-0000-4000-8000-00000000000b', 'e2000000-0000-4000-8000-000000000001',
   'e2000000-0000-4000-8000-000000000002', 'Admin', 'admin', '06:00', ministry_today());

-- One greeting on, one switched off, one in another church.
insert into greeting_messages (church_id, language, part, body, enabled) values
  ('e2000000-0000-4000-8000-000000000001', 'en', 'morning', 'RISE UP, {name}', true),
  ('e2000000-0000-4000-8000-000000000001', 'en', 'morning', 'SWITCHED OFF', false),
  ('e2000000-0000-4000-8000-000000000011', 'en', null, 'ANOTHER CHURCH', true);

-- ------------------------------------------------------------------ a member
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e2000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

select is(
  (select count(*)::int from greeting_messages), 1,
  'a member reads only the enabled greetings of their own church');

select throws_ok(
  $$ insert into greeting_messages (church_id, language, body)
     values ('e2000000-0000-4000-8000-000000000001', 'en', 'NOT ALLOWED') $$,
  '42501', null, 'a member cannot write a greeting');

-- ------------------------------------------------------------------- an admin
select set_config('request.jwt.claims',
  '{"sub":"e2000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);

select is(
  (select count(*)::int from greeting_messages), 2,
  'an admin also sees the greetings that are switched off, but not another church''s');

select lives_ok(
  $$ insert into greeting_messages (church_id, language, part, body, starts_on, ends_on)
     values ('e2000000-0000-4000-8000-000000000001', 'am', 'morning', 'እንኳን አደረሰህ {name}',
             current_date, current_date + 2) $$,
  'an admin can add a seasonal greeting');

select throws_ok(
  $$ insert into greeting_messages (church_id, language, body, starts_on)
     values ('e2000000-0000-4000-8000-000000000001', 'en', 'HALF A SEASON', current_date) $$,
  '23514', null, 'a season needs both its first and last day');

select throws_ok(
  $$ insert into greeting_messages (church_id, language, body, starts_on, ends_on)
     values ('e2000000-0000-4000-8000-000000000001', 'en', 'BACKWARDS', current_date + 3, current_date) $$,
  '23514', null, 'a season cannot end before it starts');

select throws_ok(
  $$ insert into greeting_messages (church_id, language, body)
     values ('e2000000-0000-4000-8000-000000000001', 'en', '   ') $$,
  '23514', null, 'a greeting cannot be empty');

select throws_ok(
  $$ insert into greeting_messages (church_id, language, body)
     values ('e2000000-0000-4000-8000-000000000011', 'en', 'WRONG CHURCH') $$,
  '42501', null, 'an admin cannot write into another church');

select throws_ok(
  $$ insert into greeting_messages (church_id, language, part, body)
     values ('e2000000-0000-4000-8000-000000000001', 'en', 'dawn', 'NOT A PART') $$,
  '23514', null, 'the part of the day must be one of the four');

select * from finish();
rollback;
