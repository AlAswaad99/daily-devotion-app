-- When people read and for how long: the hour in ministry time, the phone's own moment for one
-- made offline, a wrong clock falling back to the server's, and only for an admin's own ministry.

begin;
select plan(14);

set local role postgres;

insert into churches (id, name_en, name_am)
  values ('e3000000-0000-4000-8000-000000000001', 'Times', 'ሰዓት');
insert into ministries (id, church_id, name_en, name_am) values
  ('e3000000-0000-4000-8000-000000000002', 'e3000000-0000-4000-8000-000000000001', 'Youth', 'ወጣቶች'),
  ('e3000000-0000-4000-8000-000000000003', 'e3000000-0000-4000-8000-000000000001', 'Elders', 'ሽማግሌዎች');

insert into auth.users (id, email, instance_id, aud, role) values
  ('e3000000-0000-4000-8000-00000000000a', 'admin@example.com',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e3000000-0000-4000-8000-00000000000b', 'member@example.com',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e3000000-0000-4000-8000-00000000000c', 'elder@example.com',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

insert into profiles (id, church_id, ministry_id, display_name, role, reminder_at, joined_on) values
  ('e3000000-0000-4000-8000-00000000000a', 'e3000000-0000-4000-8000-000000000001',
   'e3000000-0000-4000-8000-000000000002', 'Admin', 'admin', '06:00', ministry_today()),
  ('e3000000-0000-4000-8000-00000000000b', 'e3000000-0000-4000-8000-000000000001',
   'e3000000-0000-4000-8000-000000000002', 'Member', 'user', '06:00', ministry_today()),
  ('e3000000-0000-4000-8000-00000000000c', 'e3000000-0000-4000-8000-000000000001',
   'e3000000-0000-4000-8000-000000000003', 'Elder', 'user', '06:00', ministry_today());

insert into rounds (id, church_id, ministry_id, phase_code, round_code, starts_on, status)
  values ('e3000000-0000-4000-8000-000000000004', 'e3000000-0000-4000-8000-000000000001',
          'e3000000-0000-4000-8000-000000000002', '03', '01', current_date - 30, 'published');
insert into books (id, church_id, round_id, sequence, source_id, title_en, title_am, status)
  values ('e3000000-0000-4000-8000-000000000005', 'e3000000-0000-4000-8000-000000000001',
          'e3000000-0000-4000-8000-000000000004', 1, 'BOOK 01', 'Ruth', 'ሩት', 'published');
insert into devotion_days (id, church_id, book_id, day_number, topic_en, topic_am, status, scheduled_date)
  select ('e3000000-0000-4000-8000-0000000001' || lpad(n::text, 2, '0'))::uuid,
         'e3000000-0000-4000-8000-000000000001', 'e3000000-0000-4000-8000-000000000005',
         n, 'Day ' || n, 'ቀን ' || n, 'published', current_date - (10 - n)
  from generate_series(1, 5) n;

-- The member's completions, all inside the last 60 days:
--   day 1  phone says 03:30 UTC = 06:30 ministry time, heard by the server at 09:00 UTC; 120 s
--   day 2  phone says 04:10 UTC = 07:10, heard at the same time;                         180 s
--   day 3  phone says 03:45 UTC = 06:45, heard at 06:00 UTC (a clock ahead: falls back to
--          the server's 06:00 UTC = 09:00 ministry time);                                  60 s
--   day 4  no phone time at all, server heard 15:20 UTC = 18:20;                            0 s
insert into day_completions (user_id, devotion_day_id, completed_at, client_completed_at,
                             reading_seconds, method, counted_for_streak) values
  ('e3000000-0000-4000-8000-00000000000b', 'e3000000-0000-4000-8000-000000000101',
   date_trunc('day', now()) - interval '5 days' + interval '9 hours',
   date_trunc('day', now()) - interval '5 days' + interval '3 hours 30 minutes', 120, 'live', true),
  ('e3000000-0000-4000-8000-00000000000b', 'e3000000-0000-4000-8000-000000000102',
   date_trunc('day', now()) - interval '4 days' + interval '9 hours',
   date_trunc('day', now()) - interval '4 days' + interval '4 hours 10 minutes', 180, 'live', true),
  ('e3000000-0000-4000-8000-00000000000b', 'e3000000-0000-4000-8000-000000000103',
   date_trunc('day', now()) - interval '3 days' + interval '6 hours',
   date_trunc('day', now()) - interval '3 days' + interval '3 hours 45 minutes' + interval '1 day', 60, 'live', true),
  ('e3000000-0000-4000-8000-00000000000b', 'e3000000-0000-4000-8000-000000000104',
   date_trunc('day', now()) - interval '2 days' + interval '15 hours 20 minutes',
   null, 0, 'live', true);
-- Someone in another ministry, who must never appear.
insert into day_completions (user_id, devotion_day_id, completed_at, client_completed_at,
                             reading_seconds, method, counted_for_streak) values
  ('e3000000-0000-4000-8000-00000000000c', 'e3000000-0000-4000-8000-000000000101',
   date_trunc('day', now()) - interval '5 days' + interval '12 hours',
   date_trunc('day', now()) - interval '5 days' + interval '12 hours', 500, 'live', true);

-- ------------------------------------------------------------------- an admin
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e3000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

select is((select completions from ministry_completion_hours(current_date - 10, current_date + 1) where hour = 6),
  1::bigint, 'the phone''s own moment is used, in ministry time (03:30 UTC is 06:30)');
select is((select completions from ministry_completion_hours(current_date - 10, current_date + 1) where hour = 7),
  1::bigint, 'a second completion lands in its own hour');
select is((select completions from ministry_completion_hours(current_date - 10, current_date + 1) where hour = 9),
  1::bigint, 'a phone clock ahead of the server falls back to the server''s time');
select is((select completions from ministry_completion_hours(current_date - 10, current_date + 1) where hour = 18),
  1::bigint, 'a completion with no phone time uses the server''s');
select is((select completions from ministry_completion_hours(current_date - 10, current_date + 1) where hour = 15),
  0::bigint, 'another ministry''s completion is not counted');
select is((select sum(completions)::int from ministry_completion_hours(current_date - 10, current_date + 1)),
  4, 'every hour is present and the total is the ministry''s completions');

select is(
  (select row(completions, timed, median_seconds)::text
     from ministry_reading_duration(current_date - 10, current_date + 1)),
  '(4,3,120)', 'reading time: four completions, three timed, a median of two minutes');
select is(
  (select row(under_1m, from_1_to_2m, from_2_to_3m, from_3_to_5m, from_5_to_10m, over_10m)::text
     from ministry_reading_duration(current_date - 10, current_date + 1)),
  '(0,1,1,1,0,0)', 'the durations fall into their bands');

select is(
  (select row(completions_60d, usual_hour, median_seconds)::text from admin_member_activity()
    where user_id = 'e3000000-0000-4000-8000-00000000000b'),
  '(4,6,120)', 'a member''s recent count, the hour they usually finish in, and their median read');
select is((select count(*)::int from admin_member_activity()), 2,
  'only the admin''s own ministry is listed');

select is((select reading_seconds from admin_member_recent('e3000000-0000-4000-8000-00000000000b') limit 1),
  0, 'recent completions run newest first');
select is((select count(*)::int from admin_member_recent('e3000000-0000-4000-8000-00000000000c')), 0,
  'a member of another ministry cannot be looked up');

-- ----------------------------------------------------------------- a member
select set_config('request.jwt.claims',
  '{"sub":"e3000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is(
  (select count(*)::int from ministry_completion_hours(current_date - 10, current_date + 1))
    + (select count(*)::int from admin_member_activity())
    + (select count(*)::int from admin_member_recent('e3000000-0000-4000-8000-00000000000b')),
  0, 'a member who is not an admin gets nothing from any of them');

select ok(
  not has_function_privilege('anon', 'admin_member_activity()', 'execute')
  and not has_function_privilege('anon', 'ministry_completion_hours(date, date)', 'execute')
  and not has_function_privilege('anon', 'admin_member_recent(uuid, int)', 'execute'),
  'the anon role cannot execute them');

select * from finish();
rollback;
