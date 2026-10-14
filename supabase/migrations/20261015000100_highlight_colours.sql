-- Abide — highlights come in five colours.
--
-- A highlight used to be one yellow wash on a verse. It now carries one of five colours, chosen
-- from the bar that opens when a verse is tapped. Every highlight that already exists stays what
-- it was: yellow, which is the column's default, so no row needs to be touched.
--
-- Only the two reader functions change, and only to carry the colour. A phone that has not been
-- updated sends no colour and gets yellow; a server that has not had this migration ignores the
-- colour an updated phone sends (the older function reads only the fields it knows), so the two
-- can be rolled out in either order.

alter table reader_highlights
  add column color text not null default 'yellow'
  check (color in ('yellow', 'green', 'blue', 'pink', 'purple'));

/**
 * Same as before, plus the colour. A recolour is an edit like any other and wins or loses on its
 * timestamp, as a highlight going on or off does.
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
  v_color    text;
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
      -- An unknown or missing colour is yellow, never an error: a mark must not be lost to it.
      v_color := coalesce(nullif(v_item -> 'payload' ->> 'color', ''), 'yellow');
      if v_color not in ('yellow', 'green', 'blue', 'pink', 'purple') then
        v_color := 'yellow';
      end if;

      insert into reader_highlights as h (user_id, book, chapter, verse, color, deleted, updated_at)
      values (
        v_user,
        (v_item -> 'payload' ->> 'book')::smallint,
        (v_item -> 'payload' ->> 'chapter')::smallint,
        (v_item -> 'payload' ->> 'verse')::smallint,
        v_color, v_deleted, v_at)
      on conflict (user_id, book, chapter, verse) do update
        set color = excluded.color, deleted = excluded.deleted, updated_at = excluded.updated_at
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

create or replace function pull_reader_data(p_since timestamptz default null)
  returns jsonb
  language sql stable security definer set search_path = public as $fn$
  select jsonb_build_object(
    'server_time', now(),
    'highlights', coalesce((
      select jsonb_agg(jsonb_build_object(
        'book', book, 'chapter', chapter, 'verse', verse, 'color', color,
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

-- `create or replace` keeps the grants of the function it replaces; stated again so that this file
-- is correct on its own.
revoke all on function sync_reader_data(jsonb) from public, anon;
revoke all on function pull_reader_data(timestamptz) from public, anon;
grant execute on function sync_reader_data(jsonb) to authenticated;
grant execute on function pull_reader_data(timestamptz) to authenticated;
