-- Notes and folders: synced between phones, last write wins, private to the member.
--
-- Three kinds of note (devotion, verse, custom) share one table and its constraints, folders hold
-- verse and custom notes, and a removal is a row with its own timestamp so that it can beat an
-- earlier edit from another phone and lose to a later one.

begin;
select plan(14);

set local role postgres;

insert into churches (id, name_en, name_am)
  values ('e1000000-0000-4000-8000-000000000001', 'Notes', 'ማስታወሻ');
insert into ministries (id, church_id, name_en, name_am)
  values ('e1000000-0000-4000-8000-000000000002',
          'e1000000-0000-4000-8000-000000000001', 'Youth', 'ወጣቶች');

insert into auth.users (id, email, instance_id, aud, role) values
  ('e1000000-0000-4000-8000-00000000000a', 'writer@example.com',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e1000000-0000-4000-8000-00000000000b', 'other@example.com',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e1000000-0000-4000-8000-00000000000c', 'admin@example.com',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

insert into profiles (id, church_id, ministry_id, display_name, role, reminder_at, joined_on) values
  ('e1000000-0000-4000-8000-00000000000a', 'e1000000-0000-4000-8000-000000000001',
   'e1000000-0000-4000-8000-000000000002', 'Writer', 'user', '06:00', ministry_today()),
  ('e1000000-0000-4000-8000-00000000000b', 'e1000000-0000-4000-8000-000000000001',
   'e1000000-0000-4000-8000-000000000002', 'Other', 'user', '06:00', ministry_today()),
  ('e1000000-0000-4000-8000-00000000000c', 'e1000000-0000-4000-8000-000000000001',
   'e1000000-0000-4000-8000-000000000002', 'Admin', 'admin', '06:00', ministry_today());

insert into rounds (id, church_id, ministry_id, phase_code, round_code, starts_on, status)
  values ('e1000000-0000-4000-8000-000000000003', 'e1000000-0000-4000-8000-000000000001',
          'e1000000-0000-4000-8000-000000000002', '03', '01', current_date - 10, 'published');
insert into books (id, church_id, round_id, sequence, source_id, title_en, title_am, status)
  values ('e1000000-0000-4000-8000-000000000004', 'e1000000-0000-4000-8000-000000000001',
          'e1000000-0000-4000-8000-000000000003', 1, 'BOOK 01', 'Ruth', 'ሩት', 'published');
insert into devotion_days (id, church_id, book_id, day_number, topic_en, topic_am, status,
                           scheduled_date)
  values ('e1000000-0000-4000-8000-000000000005', 'e1000000-0000-4000-8000-000000000001',
          'e1000000-0000-4000-8000-000000000004', 1, 'Decision', 'ውሳኔ', 'published',
          current_date - 1);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

-- A folder, and one note of each kind, go up and come back down.
select sync_notes_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'note_folder', 'op', 'upsert',
    'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000f1', 'name', 'Sermons',
      'updated_at', now() - interval '1 hour')),
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'note', 'op', 'upsert',
    'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000a1', 'kind', 'custom',
      'body', '<p>Sunday</p>', 'folder_id', 'e1000000-0000-4000-8000-0000000000f1',
      'updated_at', now() - interval '1 hour')),
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'note', 'op', 'upsert',
    'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000a2', 'kind', 'verse',
      'body', '<p>Shepherd</p>', 'book', 19, 'chapter', 23, 'verse_start', 1, 'verse_end', 3,
      'updated_at', now() - interval '1 hour')),
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'note', 'op', 'upsert',
    'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000a3', 'kind', 'devotion',
      'body', '<p>Decide</p>', 'devotion_day_id', 'e1000000-0000-4000-8000-000000000005',
      'updated_at', now() - interval '1 hour'))));

select is(
  jsonb_array_length(pull_notes_data(null) -> 'notes'), 3,
  'a custom, a verse and a devotion note are pulled back');
select is(
  jsonb_array_length(pull_notes_data(null) -> 'folders'), 1, 'a folder is pulled back');

-- Replaying a batch changes nothing.
select sync_notes_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'note', 'op', 'upsert',
    'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000a1', 'kind', 'custom',
      'body', '<p>Sunday</p>', 'folder_id', 'e1000000-0000-4000-8000-0000000000f1',
      'updated_at', now() - interval '1 hour'))));
select is((select count(*)::int from notes), 3, 'replaying a change does not duplicate it');

-- A later edit wins; an older one does not undo it.
select sync_notes_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'note', 'op', 'upsert',
    'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000a1', 'kind', 'custom',
      'body', '<p>Sunday, edited</p>', 'updated_at', now() - interval '10 minutes'))));
select sync_notes_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'note', 'op', 'upsert',
    'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000a1', 'kind', 'custom',
      'body', '<p>Stale</p>', 'updated_at', now() - interval '30 minutes'))));
select is(
  (select body from notes where id = 'e1000000-0000-4000-8000-0000000000a1'),
  '<p>Sunday, edited</p>', 'the newer edit wins and an older one cannot undo it');
select is(
  (select folder_id from notes where id = 'e1000000-0000-4000-8000-0000000000a1'), null,
  'moving a note to Untitled is an edit like any other');

-- A removal is returned as a removal; an older removal loses to a newer edit, and a newer edit
-- brings a removed note back (which is how Undo works).
select sync_notes_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'note', 'op', 'delete',
    'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000a2',
      'at', now() - interval '5 minutes'))));
select is(
  (select (n ->> 'deleted')::boolean
     from jsonb_array_elements(pull_notes_data(null) -> 'notes') n
    where n ->> 'id' = 'e1000000-0000-4000-8000-0000000000a2'),
  true, 'a removal is pulled as a removal');
select sync_notes_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'note', 'op', 'upsert',
    'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000a2', 'kind', 'verse',
      'body', '<p>Shepherd</p>', 'book', 19, 'chapter', 23, 'verse_start', 1, 'verse_end', 3,
      'updated_at', now() - interval '1 minute'))));
select is(
  (select deleted from notes where id = 'e1000000-0000-4000-8000-0000000000a2'), false,
  'a newer save brings a removed note back');

-- A folder that is not the member's is no folder: the note lands in Untitled.
select sync_notes_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'note', 'op', 'upsert',
    'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000a4', 'kind', 'custom',
      'body', 'x', 'folder_id', 'e1000000-0000-4000-8000-0000000000ff',
      'updated_at', now() - interval '1 hour'))));
select is(
  (select folder_id from notes where id = 'e1000000-0000-4000-8000-0000000000a4'), null,
  'an unknown folder falls back to Untitled');

-- A note the database refuses is reported, and the rest of the batch still lands.
select is(
  (sync_notes_data(jsonb_build_array(
    jsonb_build_object('client_id', 'e1000000-0000-4000-8000-0000000000b1', 'entity', 'note',
      'op', 'upsert',
      'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000a5', 'kind', 'verse',
        'body', 'no verses given', 'updated_at', now() - interval '1 hour')),
    jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'note', 'op', 'upsert',
      'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000a6', 'kind', 'custom',
        'body', 'fine', 'updated_at', now() - interval '1 hour')))) -> 'rejected' -> 0 ->> 'reason'),
  'invalid', 'a malformed note is rejected by name');
select ok(
  exists (select 1 from notes where id = 'e1000000-0000-4000-8000-0000000000a6'),
  'the good note in the same batch still landed');

-- A phone with its clock in the future does not get an edit nothing could overwrite.
select sync_notes_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'note', 'op', 'upsert',
    'payload', jsonb_build_object('id', 'e1000000-0000-4000-8000-0000000000a6', 'kind', 'custom',
      'body', 'future', 'updated_at', now() + interval '10 days'))));
select ok(
  (select updated_at <= now() from notes where id = 'e1000000-0000-4000-8000-0000000000a6'),
  'a timestamp from the future is capped at the server''s clock');

-- Private to the member, admins included.
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is(
  jsonb_array_length(pull_notes_data(null) -> 'notes')
    + jsonb_array_length(pull_notes_data(null) -> 'folders'),
  0, 'another member sees none of it');
select set_config('request.jwt.claims',
  '{"sub":"e1000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
select is(
  (select count(*)::int from notes) + (select count(*)::int from note_folders), 0,
  'an admin cannot read a member''s notes either');

-- Signed-in members only: the anon key that ships inside the app cannot call either function.
select ok(
  not has_function_privilege('anon', 'sync_notes_data(jsonb)', 'execute')
  and not has_function_privilege('anon', 'pull_notes_data(timestamptz)', 'execute'),
  'the anon role cannot execute the notes sync functions');

select * from finish();
rollback;
