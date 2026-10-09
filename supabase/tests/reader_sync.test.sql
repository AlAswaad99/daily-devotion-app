-- Highlights and bookmarks: synced between phones, last write wins, private to the member.
--
-- A removal is a row with its own timestamp, which is what lets a removal made later on one phone
-- beat an addition made earlier on another — and an old removal lose to a newer addition.

begin;
select plan(10);

set local role postgres;

insert into churches (id, name_en, name_am)
  values ('e0000000-0000-4000-8000-000000000001', 'Reader', 'አንባቢ');
insert into ministries (id, church_id, name_en, name_am)
  values ('e0000000-0000-4000-8000-000000000002',
          'e0000000-0000-4000-8000-000000000001', 'Youth', 'ወጣቶች');

insert into auth.users (id, email, instance_id, aud, role) values
  ('e0000000-0000-4000-8000-00000000000a', 'reader@example.com',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated'),
  ('e0000000-0000-4000-8000-00000000000b', 'other@example.com',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated');

insert into profiles (id, church_id, ministry_id, display_name, reminder_at, joined_on) values
  ('e0000000-0000-4000-8000-00000000000a', 'e0000000-0000-4000-8000-000000000001',
   'e0000000-0000-4000-8000-000000000002', 'Reader', '06:00', ministry_today()),
  ('e0000000-0000-4000-8000-00000000000b', 'e0000000-0000-4000-8000-000000000001',
   'e0000000-0000-4000-8000-000000000002', 'Other', '06:00', ministry_today());

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"e0000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

-- A highlight and a bookmark go up and come back down.
select sync_reader_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'highlight', 'op', 'upsert',
    'payload', jsonb_build_object('book', 19, 'chapter', 23, 'verse', 1, 'at', now() - interval '1 hour')),
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'bookmark', 'op', 'upsert',
    'payload', jsonb_build_object('book', 43, 'chapter', 15, 'at', now() - interval '1 hour'))));

select is(
  jsonb_array_length(pull_reader_data(null) -> 'highlights'), 1,
  'a highlight that was synced is pulled back');
select is(
  jsonb_array_length(pull_reader_data(null) -> 'bookmarks'), 1,
  'a bookmark that was synced is pulled back');

-- Sending the same batch again changes nothing.
select sync_reader_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'highlight', 'op', 'upsert',
    'payload', jsonb_build_object('book', 19, 'chapter', 23, 'verse', 1, 'at', now() - interval '1 hour'))));
select is(
  (select count(*)::int from reader_highlights
    where user_id = 'e0000000-0000-4000-8000-00000000000a'),
  1, 'replaying a change does not duplicate it');

-- A later removal wins, and is returned as a removal so another phone can apply it.
select sync_reader_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'highlight', 'op', 'delete',
    'payload', jsonb_build_object('book', 19, 'chapter', 23, 'verse', 1, 'at', now() - interval '10 minutes'))));
select is(
  (pull_reader_data(null) -> 'highlights' -> 0 ->> 'deleted')::boolean, true,
  'a later removal beats the earlier highlight');

-- An older addition cannot bring it back.
select sync_reader_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'highlight', 'op', 'upsert',
    'payload', jsonb_build_object('book', 19, 'chapter', 23, 'verse', 1, 'at', now() - interval '30 minutes'))));
select is(
  (pull_reader_data(null) -> 'highlights' -> 0 ->> 'deleted')::boolean, true,
  'an older addition does not undo a newer removal');

-- A phone with its clock in the future does not get an edit nothing could overwrite.
select sync_reader_data(jsonb_build_array(
  jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'bookmark', 'op', 'upsert',
    'payload', jsonb_build_object('book', 1, 'chapter', 1, 'at', now() + interval '10 days'))));
select ok(
  (select updated_at <= now() from reader_bookmarks
    where user_id = 'e0000000-0000-4000-8000-00000000000a' and book = 1 and chapter = 1),
  'a timestamp from the future is capped at the server''s clock');

-- Only what changed since the cursor.
select is(
  jsonb_array_length(pull_reader_data(now() + interval '1 minute') -> 'highlights'), 0,
  'a pull from a later cursor returns nothing new');

-- An entity it does not know is refused by name, not silently dropped.
select is(
  sync_reader_data(jsonb_build_array(
    jsonb_build_object('client_id', gen_random_uuid(), 'entity', 'mystery', 'op', 'upsert',
      'payload', '{}'::jsonb))) -> 'rejected' -> 0 ->> 'reason',
  'unknown_entity', 'an unknown entity is rejected');

-- Private to the member.
select set_config('request.jwt.claims',
  '{"sub":"e0000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
select is(
  jsonb_array_length(pull_reader_data(null) -> 'highlights')
    + jsonb_array_length(pull_reader_data(null) -> 'bookmarks'),
  0, 'another member sees none of it');

-- Signed-in members only: the anon key that ships inside the app cannot call either function.
select ok(
  not has_function_privilege('anon', 'sync_reader_data(jsonb)', 'execute')
  and not has_function_privilege('anon', 'pull_reader_data(timestamptz)', 'execute'),
  'the anon role cannot execute the reader sync functions');

select * from finish();
rollback;
