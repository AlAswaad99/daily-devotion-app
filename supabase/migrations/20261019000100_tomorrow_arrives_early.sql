-- Abide — tomorrow's devotion reaches the phone a day early, still locked.
--
-- A member who is offline when midnight passes used to be left with no devotion for the new day.
-- Today's text only arrived on the next successful pull after its date, so a night without data
-- meant a morning without anything to read, for exactly the members on the weakest connections.
--
-- Now `pull_content` sends tomorrow's day in full, marked `locked`, and the phone keeps it locked
-- until its own clock reaches the date. Days further ahead stay content-free previews, as before.
-- This relaxes "a day's content is withheld until its date" by exactly one day, on purpose and at
-- the owner's decision. Everything else is unchanged: RLS on devotion_days still blocks a direct
-- read of any future row, `sync_outbox` still refuses a completion for a day that has not arrived,
-- and the streak is still judged on the server's date.
--
-- Two further changes make that reliable:
--
-- * A delta pull (`p_since`) used to send a day only when its row changed, so a day that merely
--   became visible by the calendar's turning was never re-sent. It is now also sent when it has
--   become visible since the last pull, which is the case the app's "heal" full resync papered over.
-- * The closing questions of a summary day are sent along with that day, so a summary day that
--   arrives early is complete when its date does.
--
-- Rows already on phones are shells for tomorrow and beyond; their `updated_at` is touched once so
-- the next delta pull replaces them.

create or replace function pull_content(p_since timestamptz default null)
  returns jsonb
  language sql stable security definer set search_path = public
as $fn$
  select jsonb_build_object(
    'server_time', now(),
    'today', ministry_today(),
    'rounds', coalesce((
      select jsonb_agg(to_jsonb(r))
      from rounds r
      where r.ministry_id = auth_ministry_id()
        and r.status <> 'draft'
        and (p_since is null or r.updated_at > p_since)), '[]'::jsonb),
    'books', coalesce((
      select jsonb_agg(to_jsonb(b))
      from books b
      where b.church_id = auth_church_id()
        and b.status in ('published', 'archived')
        and (p_since is null or b.updated_at > p_since)), '[]'::jsonb),
    'days', coalesce((
      select jsonb_agg(
        case
          -- Arrived: the whole day.
          when d.scheduled_date <= ministry_today() then to_jsonb(d)
          -- Tomorrow: the whole day, locked. The phone opens it when its own date arrives.
          when d.scheduled_date = ministry_today() + 1
            then to_jsonb(d) || jsonb_build_object('locked', true)
          -- Further ahead: the shape of the round, none of the content.
          else jsonb_build_object(
            'id', d.id,
            'book_id', d.book_id,
            'day_number', d.day_number,
            'kind', d.kind,
            'topic_en', d.topic_en,
            'topic_am', d.topic_am,
            'scheduled_date', d.scheduled_date,
            'updated_at', d.updated_at,
            'locked', true
          )
        end
      )
      from devotion_days d
      join books b on b.id = d.book_id
      where d.church_id = auth_church_id()
        and d.status = 'published'
        and b.status in ('published', 'archived')
        and d.scheduled_date is not null
        and (p_since is null
             or d.updated_at > p_since
             -- Newly visible by the calendar alone since the last pull: it was a shell (or
             -- absent) then, and its row has not changed since.
             or (d.scheduled_date > (p_since at time zone 'Africa/Addis_Ababa')::date + 1
                 and d.scheduled_date <= ministry_today() + 1))), '[]'::jsonb),
    -- A summary day's closing questions are content, sent once its day is visible, early included.
    'summary_questions', coalesce((
      select jsonb_agg(to_jsonb(q))
      from summary_questions q
      where q.church_id = auth_church_id()
        and exists (
          select 1 from devotion_days d
          join books b on b.id = d.book_id
          where d.book_id = q.book_id and d.kind = 'summary'
            and d.status = 'published' and b.status in ('published', 'archived')
            and d.scheduled_date <= ministry_today() + 1)), '[]'::jsonb),
    'completions', coalesce((
      select jsonb_agg(to_jsonb(c))
      from day_completions c
      where c.user_id = auth.uid()), '[]'::jsonb),
    'reflections', coalesce((
      select jsonb_agg(to_jsonb(f))
      from reflections f
      where f.user_id = auth.uid()), '[]'::jsonb),
    'favorites', coalesce((
      select jsonb_agg(to_jsonb(v))
      from favorites v
      where v.user_id = auth.uid()), '[]'::jsonb),
    'streak', (select to_jsonb(s) from streak_state s where s.user_id = auth.uid())
  )
$fn$;

-- Replace the shells on phones, once: tomorrow now carries content, and the days after it are
-- re-sent as shells the same way they were.
update devotion_days set updated_at = now()
 where scheduled_date is not null and scheduled_date > ministry_today();
