-- The Owner role (20261122000200) and leader alerts (20261122000300).
--
-- Roles: an owner is an admin for every policy; only an owner changes roles once one exists; nobody
-- changes their own. Alerts: a new member queues exactly one alert, the schedule warning fires once per
-- threshold per end date, and neither is reachable by a signed-in user.

begin;
select plan(11);

set local role postgres;

insert into churches (id, name_en, name_am)
  values ('b2b2b2b2-0000-4000-8000-000000000001', 'Alerts', 'ማንቂያ');
insert into ministries (id, church_id, name_en, name_am)
  values ('b2b2b2b2-0000-4000-8000-000000000002',
          'b2b2b2b2-0000-4000-8000-000000000001', 'Youth', 'ወጣቶች');

insert into auth.users (id, email, instance_id, aud, role) values
  ('b2b2b2b2-0000-4000-8000-0000000000a1', 'owner@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('b2b2b2b2-0000-4000-8000-0000000000a2', 'leader@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('b2b2b2b2-0000-4000-8000-0000000000a3', 'member@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

-- The leader and member exist first; the ministry has no owner yet.
insert into profiles (id, church_id, ministry_id, display_name, role, joined_on) values
  ('b2b2b2b2-0000-4000-8000-0000000000a2', 'b2b2b2b2-0000-4000-8000-000000000001',
   'b2b2b2b2-0000-4000-8000-000000000002', 'Leader', 'admin', ministry_today() - 30),
  ('b2b2b2b2-0000-4000-8000-0000000000a3', 'b2b2b2b2-0000-4000-8000-000000000001',
   'b2b2b2b2-0000-4000-8000-000000000002', 'Member', 'user', ministry_today() - 30);

-- ----------------------------------------------------- bootstrapping owners
set local role authenticated;
set local request.jwt.claims to '{"sub":"b2b2b2b2-0000-4000-8000-0000000000a2","role":"authenticated"}';

select lives_ok(
  $$select set_member_role('b2b2b2b2-0000-4000-8000-0000000000a3', 'admin')$$,
  'with no owner yet, any admin may change a role — so the first owner can be appointed');
select throws_ok(
  $$select set_member_role('b2b2b2b2-0000-4000-8000-0000000000a2', 'owner')$$,
  '22023', null, 'but nobody changes their own role');

set local role postgres;
insert into profiles (id, church_id, ministry_id, display_name, role, joined_on)
  values ('b2b2b2b2-0000-4000-8000-0000000000a1', 'b2b2b2b2-0000-4000-8000-000000000001',
          'b2b2b2b2-0000-4000-8000-000000000002', 'Owner', 'owner', ministry_today() - 30);

-- ------------------------------------------------------ owner-only changes
set local role authenticated;
set local request.jwt.claims to '{"sub":"b2b2b2b2-0000-4000-8000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$select set_member_role('b2b2b2b2-0000-4000-8000-0000000000a3', 'user')$$,
  '42501', null, 'once an owner exists, a leader can no longer change roles');

set local request.jwt.claims to '{"sub":"b2b2b2b2-0000-4000-8000-0000000000a1","role":"authenticated"}';
select lives_ok(
  $$select set_member_role('b2b2b2b2-0000-4000-8000-0000000000a3', 'user')$$,
  'an owner can');
select is(auth_is_admin(), true, 'and an owner counts as an admin for every policy');
select is(auth_is_owner(), true, 'and is recognised as an owner');

-- ----------------------------------------------------------------- alerts
set local role postgres;
select is(
  (select count(*)::int from leader_alerts
    where kind = 'new_member' and (body like '%Leader%' or body like '%Owner%')),
  0, 'a leader or an owner being created is not "someone joined", so no alert is queued for them');

insert into auth.users (id, email, instance_id, aud, role)
  values ('b2b2b2b2-0000-4000-8000-0000000000a4', 'new@example.com',
          '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
insert into profiles (id, church_id, ministry_id, display_name, role, joined_on)
  values ('b2b2b2b2-0000-4000-8000-0000000000a4', 'b2b2b2b2-0000-4000-8000-000000000001',
          'b2b2b2b2-0000-4000-8000-000000000002', 'Newcomer', 'user', ministry_today());
select is(
  (select count(*)::int from leader_alerts where kind = 'new_member' and body like '%Newcomer%'),
  1, 'a new member queues one alert');

-- A schedule ending in 5 days is in the "7 days left" band: one alert, not two, however often it runs.
insert into rounds (id, church_id, ministry_id, phase_code, round_code, starts_on, status)
  values ('b2b2b2b2-1000-4000-8000-00000000000a', 'b2b2b2b2-0000-4000-8000-000000000001',
          'b2b2b2b2-0000-4000-8000-000000000002', '92', '01', ministry_today(), 'published');
insert into books (id, church_id, round_id, sequence, source_id, title_en, title_am, status)
  values ('b2b2b2b2-2000-4000-8000-00000000000a', 'b2b2b2b2-0000-4000-8000-000000000001',
          'b2b2b2b2-1000-4000-8000-00000000000a', 1, 'BOOK 01', 'Ruth', 'ሩት', 'published');
insert into devotion_days (church_id, book_id, day_number, topic_en, topic_am, scheduled_date, status)
  values ('b2b2b2b2-0000-4000-8000-000000000001', 'b2b2b2b2-2000-4000-8000-00000000000a', 1,
          'x', 'x', ministry_today() + 5, 'published');

select is(queue_schedule_alerts(), 1, 'a schedule with 5 days left queues one warning');
select is(queue_schedule_alerts(), 0, 'and running it again queues nothing');

-- ------------------------------------------------------------ not reachable
set local role authenticated;
select throws_ok(
  $$select queue_schedule_alerts()$$,
  '42501', null, 'a signed-in user cannot call the alert machinery');

select * from finish();
rollback;
