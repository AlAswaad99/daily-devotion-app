-- Abide — notes and their folders.
--
-- A member writes three kinds of note, and all three live in one table:
--
--   devotion  tied to a devotion day. Any number of them per day, beside the prompted reflection
--             (which stays in `reflections`, so the reflection counts and the admin analytics
--             that read it are untouched).
--   verse     tied to a verse or a run of verses in one chapter, by canonical reference rather
--             than by translation, so switching Bible language keeps the note on its verse.
--   custom    tied to nothing; only a folder.
--
-- Folders are one level deep and hold verse and custom notes. A note with no folder is in the
-- member's "Untitled" folder, which is not a row: it cannot be renamed or deleted because it is
-- simply where notes with `folder_id is null` are.
--
-- Everything is private. There is no admin policy on either table, exactly as for reflections,
-- so privacy is a property of the database and not of the screens.
--
-- They sync like highlights do: written on the phone first and queued, through their own pair of
-- functions so the long `sync_outbox` is not retyped, and a removal is a row (`deleted`) with its
-- own timestamp so that last write wins across phones.

create table note_folders (
  id         uuid primary key,
  user_id    uuid not null references profiles (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 60),
  deleted    boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table notes (
  id              uuid primary key,
  user_id         uuid not null references profiles (id) on delete cascade,
  kind            text not null check (kind in ('devotion', 'verse', 'custom')),
  -- The editor's small closed set of HTML, or the plain text of a note that predates it.
  body            text not null check (char_length(body) <= 100000),
  devotion_day_id uuid references devotion_days (id) on delete cascade,
  book            smallint check (book between 1 and 66),
  chapter         smallint check (chapter >= 1),
  verse_start     smallint check (verse_start >= 1),
  verse_end       smallint check (verse_end >= 1),
  folder_id       uuid references note_folders (id) on delete set null,
  deleted         boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- A devotion note names its day, a verse note names its verses, and nothing else does.
  constraint notes_devotion_shape check ((kind = 'devotion') = (devotion_day_id is not null)),
  constraint notes_verse_shape check (
    (kind = 'verse') = (book is not null and chapter is not null and verse_start is not null
                        and verse_end is not null)),
  constraint notes_verse_order check (verse_end is null or verse_end >= verse_start),
  -- Only verse and custom notes sit in a folder.
  constraint notes_folder_kind check (folder_id is null or kind <> 'devotion')
);

-- The pull asks "what changed since I last looked", per member.
create index note_folders_changed on note_folders (user_id, updated_at);
create index notes_changed on notes (user_id, updated_at);

alter table note_folders enable row level security;
alter table notes enable row level security;

create policy note_folders_own on note_folders for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notes_own on notes for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

/**
 * Applies a batch of note and folder changes from the caller's phone.
 *
 * Each item is `{ client_id, entity: 'note' | 'note_folder', op: 'upsert' | 'delete', payload }`.
 * A folder's payload is `{ id, name, created_at, updated_at }`; a note's is `{ id, kind, body,
 * devotion_day_id, book, chapter, verse_start, verse_end, folder_id, created_at, updated_at }`; a
 * removal carries `{ id, at }`.
 *
 * The newer `updated_at` (or `at`) wins, capped at the server's `now()` so a phone with its clock
 * set ahead cannot make an edit that no later edit could overwrite. Replaying a batch changes
 * nothing. Each item is its own transaction: one the database refuses (a note with no verses, a
 * day that is not there) is reported in `rejected` and the rest of the batch still lands, instead
 * of one bad row failing every attempt for ever.
 */
create or replace function sync_notes_data(p_items jsonb)
  returns jsonb
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_user     uuid := auth.uid();
  v_item     jsonb;
  v_payload  jsonb;
  v_entity   text;
  v_deleted  boolean;
  v_at       timestamptz;
  v_folder   uuid;
  v_applied  int := 0;
  v_rejected jsonb := '[]'::jsonb;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    begin
      v_entity  := v_item ->> 'entity';
      v_payload := v_item -> 'payload';
      v_deleted := (v_item ->> 'op') = 'delete';
      v_at      := least(
        coalesce((v_payload ->> 'updated_at')::timestamptz, (v_payload ->> 'at')::timestamptz, now()),
        now());

      if v_entity = 'note_folder' then
        insert into note_folders as f (id, user_id, name, deleted, created_at, updated_at)
        values (
          (v_payload ->> 'id')::uuid, v_user,
          coalesce(nullif(btrim(v_payload ->> 'name'), ''), 'Folder'),
          v_deleted,
          least(coalesce((v_payload ->> 'created_at')::timestamptz, v_at), now()),
          v_at)
        on conflict (id) do update
          set name = case when v_deleted then f.name else excluded.name end,
              deleted = excluded.deleted,
              updated_at = excluded.updated_at
          where f.user_id = v_user and excluded.updated_at > f.updated_at;
        v_applied := v_applied + 1;

      elsif v_entity = 'note' then
        -- A folder that is not this member's (or is not there) is no folder: the note is Untitled.
        v_folder := nullif(v_payload ->> 'folder_id', '')::uuid;
        if v_folder is not null and not exists (
          select 1 from note_folders where id = v_folder and user_id = v_user
        ) then
          v_folder := null;
        end if;

        if v_deleted then
          update notes
             set deleted = true, updated_at = v_at
           where id = (v_payload ->> 'id')::uuid and user_id = v_user and v_at > updated_at;
        else
          insert into notes as n (
            id, user_id, kind, body, devotion_day_id, book, chapter, verse_start, verse_end,
            folder_id, deleted, created_at, updated_at)
          values (
            (v_payload ->> 'id')::uuid, v_user, v_payload ->> 'kind',
            coalesce(v_payload ->> 'body', ''),
            nullif(v_payload ->> 'devotion_day_id', '')::uuid,
            (v_payload ->> 'book')::smallint, (v_payload ->> 'chapter')::smallint,
            (v_payload ->> 'verse_start')::smallint, (v_payload ->> 'verse_end')::smallint,
            v_folder, false,
            least(coalesce((v_payload ->> 'created_at')::timestamptz, v_at), now()),
            v_at)
          on conflict (id) do update
            set body = excluded.body,
                folder_id = excluded.folder_id,
                book = excluded.book, chapter = excluded.chapter,
                verse_start = excluded.verse_start, verse_end = excluded.verse_end,
                deleted = false,
                updated_at = excluded.updated_at
            where n.user_id = v_user and excluded.updated_at > n.updated_at;
        end if;
        v_applied := v_applied + 1;

      else
        v_rejected := v_rejected || jsonb_build_object(
          'client_id', v_item ->> 'client_id', 'reason', 'unknown_entity');
      end if;
    exception when others then
      v_rejected := v_rejected || jsonb_build_object(
        'client_id', v_item ->> 'client_id', 'reason', 'invalid');
    end;
  end loop;

  return jsonb_build_object('applied', v_applied, 'rejected', v_rejected, 'server_time', now());
end;
$fn$;

/**
 * The caller's folders and notes changed since `p_since` (everything when null), removals
 * included, so a phone can bring its own copy level.
 */
create or replace function pull_notes_data(p_since timestamptz default null)
  returns jsonb
  language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'server_time', now(),
    'folders', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'name', name, 'deleted', deleted,
        'created_at', created_at, 'updated_at', updated_at))
      from note_folders
      where user_id = auth.uid() and (p_since is null or updated_at > p_since)
    ), '[]'::jsonb),
    'notes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', id, 'kind', kind, 'body', body, 'devotion_day_id', devotion_day_id,
        'book', book, 'chapter', chapter, 'verse_start', verse_start, 'verse_end', verse_end,
        'folder_id', folder_id, 'deleted', deleted,
        'created_at', created_at, 'updated_at', updated_at))
      from notes
      where user_id = auth.uid() and (p_since is null or updated_at > p_since)
    ), '[]'::jsonb)
  )
$fn$;

-- Signed-in members only. `revoke ... from public` is not enough on Supabase: new functions are
-- also granted to `anon` by default privileges, so both roles are named.
revoke all on function sync_notes_data(jsonb) from public, anon;
revoke all on function pull_notes_data(timestamptz) from public, anon;
grant execute on function sync_notes_data(jsonb) to authenticated;
grant execute on function pull_notes_data(timestamptz) to authenticated;
