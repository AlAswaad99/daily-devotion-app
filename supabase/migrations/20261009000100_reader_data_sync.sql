-- Abide — highlights and bookmarks follow the member.
--
-- Until now a verse highlight or a bookmarked chapter lived only on the phone it was made on, so
-- a reinstall or a second phone started empty. They now sync like a reflection does: written
-- on the phone first, queued, and sent when there is a connection.
--
-- Two things differ from the other synced entities, and both are on purpose.
--
-- **They have their own functions.** `sync_outbox` is long and carries the streak and the
-- offline clock check; the last time it was retyped to add an entity it lost both until a later
-- migration restored them. A new pair of functions cannot lose anything from it, and the phone
-- sends these two entities to them separately.
--
-- **A removal is a row.** Last-write-wins across phones needs to know that a highlight was taken
-- off *later* than another phone put it on, so a removal is kept as `deleted = true` with its
-- own timestamp instead of the row disappearing. The pull returns those too, which is how a
-- removal reaches the other phone.

create table reader_highlights (
  user_id    uuid not null references profiles (id) on delete cascade,
  book       smallint not null check (book between 1 and 66),
  chapter    smallint not null check (chapter >= 1),
  verse      smallint not null check (verse >= 1),
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, book, chapter, verse)
);

create table reader_bookmarks (
  user_id    uuid not null references profiles (id) on delete cascade,
  book       smallint not null check (book between 1 and 66),
  chapter    smallint not null check (chapter >= 1),
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, book, chapter)
);

-- The pull asks "what changed since I last looked", per member.
create index reader_highlights_changed on reader_highlights (user_id, updated_at);
create index reader_bookmarks_changed on reader_bookmarks (user_id, updated_at);

alter table reader_highlights enable row level security;
alter table reader_bookmarks enable row level security;

create policy reader_highlights_own on reader_highlights for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reader_bookmarks_own on reader_bookmarks for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

/**
 * Applies a batch of highlight and bookmark changes from the caller's phone.
 *
 * Each item is `{ client_id, entity: 'highlight' | 'bookmark', op: 'upsert' | 'delete',
 * payload: { book, chapter, verse?, at } }`. The phone's own clock orders its own edits, and the
 * newer `at` wins; it is capped at the server's `now()` so a phone with its clock set ahead
 * cannot make an edit that no later edit could ever overwrite. Replaying a batch changes nothing.
 */
create or replace function sync_reader_data(p_items jsonb)
  returns jsonb
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_user     uuid := auth.uid();
  v_item     jsonb;
  v_entity   text;
  v_deleted  boolean;
  v_at       timestamptz;
  v_applied  int := 0;
  v_rejected jsonb := '[]'::jsonb;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    v_entity  := v_item ->> 'entity';
    v_deleted := (v_item ->> 'op') = 'delete';
    v_at      := least(coalesce((v_item -> 'payload' ->> 'at')::timestamptz, now()), now());

    if v_entity = 'highlight' then
      insert into reader_highlights as h (user_id, book, chapter, verse, deleted, updated_at)
      values (
        v_user,
        (v_item -> 'payload' ->> 'book')::smallint,
        (v_item -> 'payload' ->> 'chapter')::smallint,
        (v_item -> 'payload' ->> 'verse')::smallint,
        v_deleted, v_at)
      on conflict (user_id, book, chapter, verse) do update
        set deleted = excluded.deleted, updated_at = excluded.updated_at
        where excluded.updated_at > h.updated_at;
      v_applied := v_applied + 1;

    elsif v_entity = 'bookmark' then
      insert into reader_bookmarks as b (user_id, book, chapter, deleted, updated_at)
      values (
        v_user,
        (v_item -> 'payload' ->> 'book')::smallint,
        (v_item -> 'payload' ->> 'chapter')::smallint,
        v_deleted, v_at)
      on conflict (user_id, book, chapter) do update
        set deleted = excluded.deleted, updated_at = excluded.updated_at
        where excluded.updated_at > b.updated_at;
      v_applied := v_applied + 1;

    else
      v_rejected := v_rejected || jsonb_build_object(
        'client_id', v_item ->> 'client_id', 'reason', 'unknown_entity');
    end if;
  end loop;

  return jsonb_build_object('applied', v_applied, 'rejected', v_rejected, 'server_time', now());
end;
$fn$;

/**
 * The caller's highlights and bookmarks changed since `p_since` (everything when null),
 * removals included, so a phone can bring its own copy level.
 */
create or replace function pull_reader_data(p_since timestamptz default null)
  returns jsonb
  language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'server_time', now(),
    'highlights', coalesce((
      select jsonb_agg(jsonb_build_object(
        'book', book, 'chapter', chapter, 'verse', verse,
        'deleted', deleted, 'updated_at', updated_at))
      from reader_highlights
      where user_id = auth.uid() and (p_since is null or updated_at > p_since)
    ), '[]'::jsonb),
    'bookmarks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'book', book, 'chapter', chapter,
        'deleted', deleted, 'updated_at', updated_at))
      from reader_bookmarks
      where user_id = auth.uid() and (p_since is null or updated_at > p_since)
    ), '[]'::jsonb)
  )
$fn$;

-- Signed-in members only. `revoke ... from public` is not enough on Supabase: new functions are
-- also granted to `anon` by default privileges, so both roles are named.
revoke all on function sync_reader_data(jsonb) from public, anon;
revoke all on function pull_reader_data(timestamptz) from public, anon;
grant execute on function sync_reader_data(jsonb) to authenticated;
grant execute on function pull_reader_data(timestamptz) to authenticated;
