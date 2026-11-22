-- Removing and restoring a member (20261122000400_remove_member.sql).
--
-- A removed member is moved to a holding ministry, so everything scoped by ministry stops seeing them;
-- nothing is deleted, restoring puts them back, and the sign-up function will not let them in again.

begin;
select plan(9);

set local role postgres;

insert into churches (id, name_en, name_am)
  values ('c3c3c3c3-0000-4000-8000-000000000001', 'Removal', 'ማስወገድ');
insert into ministries (id, church_id, name_en, name_am)
  values ('c3c3c3c3-0000-4000-8000-000000000002',
          'c3c3c3c3-0000-4000-8000-000000000001', 'Youth', 'ወጣቶች');

insert into auth.users (id, email, instance_id, aud, role) values
  ('c3c3c3c3-0000-4000-8000-0000000000a1', 'rl@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c3c3c3c3-0000-4000-8000-0000000000a2', 'rm@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('c3c3c3c3-0000-4000-8000-0000000000a3', 'rl2@example.com', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');
insert into profiles (id, church_id, ministry_id, display_name, role, joined_on) values
  ('c3c3c3c3-0000-4000-8000-0000000000a1', 'c3c3c3c3-0000-4000-8000-000000000001', 'c3c3c3c3-0000-4000-8000-000000000002', 'Leader', 'admin', ministry_today() - 30),
  ('c3c3c3c3-0000-4000-8000-0000000000a2', 'c3c3c3c3-0000-4000-8000-000000000001', 'c3c3c3c3-0000-4000-8000-000000000002', 'Member', 'user', ministry_today() - 30),
  ('c3c3c3c3-0000-4000-8000-0000000000a3', 'c3c3c3c3-0000-4000-8000-000000000001', 'c3c3c3c3-0000-4000-8000-000000000002', 'Other Leader', 'admin', ministry_today() - 30);
insert into streak_state (user_id) values ('c3c3c3c3-0000-4000-8000-0000000000a2');
insert into devices (user_id, fcm_token, platform)
  values ('c3c3c3c3-0000-4000-8000-0000000000a2', 'token-for-removal-test', 'android');

set local role authenticated;
set local request.jwt.claims to '{"sub":"c3c3c3c3-0000-4000-8000-0000000000a1","role":"authenticated"}';

select throws_ok(
  $$select remove_member('c3c3c3c3-0000-4000-8000-0000000000a3')$$,
  '22023', null, 'a leader cannot be removed');
select throws_ok(
  $$select remove_member('c3c3c3c3-0000-4000-8000-0000000000a1')$$,
  '22023', null, 'and nobody can remove themselves');

select lives_ok(
  $$select remove_member('c3c3c3c3-0000-4000-8000-0000000000a2')$$,
  'a leader can remove a member');

set local role postgres;
select is(
  (select ministry_id from profiles where id = 'c3c3c3c3-0000-4000-8000-0000000000a2'),
  '00000000-0000-4000-8000-00000000dea1'::uuid,
  'who is moved to the holding ministry');
select is(
  (select count(*)::int from devices where user_id = 'c3c3c3c3-0000-4000-8000-0000000000a2'),
  0, 'and loses their push tokens');
select is(
  (select count(*)::int from streak_state where user_id = 'c3c3c3c3-0000-4000-8000-0000000000a2'),
  1, 'while their streak is left alone');

-- The removed member is refused by sign-up.
set local role authenticated;
set local request.jwt.claims to '{"sub":"c3c3c3c3-0000-4000-8000-0000000000a2","role":"authenticated"}';
select throws_ok(
  $$select redeem_join_code('ANYCODE', 'Member')$$,
  '42501', null, 'a removed member cannot get back in with a join code');

-- A leader can see who was removed, and bring them back.
set local request.jwt.claims to '{"sub":"c3c3c3c3-0000-4000-8000-0000000000a1","role":"authenticated"}';
select is((select count(*)::int from removed_members()), 1, 'a leader can list removed members');
select lives_ok(
  $$select restore_member('c3c3c3c3-0000-4000-8000-0000000000a2')$$,
  'and restore one');

select * from finish();
rollback;
