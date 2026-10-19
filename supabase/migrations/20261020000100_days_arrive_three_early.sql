-- Abide — the next three days reach the phone early, still locked.
--
-- 20261019000100 sent tomorrow in full. A member offline for two nights or more still woke to a day
-- that had not reached the phone, and for the members on the weakest connections two or three days
-- without a signal is ordinary. The owner decided on three: tomorrow and the two after it.
--
-- `pull_content` now sends every day up to three days ahead in full, marked `locked`, and the phone
-- keeps each locked until its own clock reaches the date. Days further ahead stay content-free
-- previews. This relaxes "a day's content is withheld until its date" by three days, on purpose.
-- RLS on devotion_days still blocks a direct read of any future row, `sync_outbox` still refuses a
-- completion for a day that has not arrived, and the streak is still judged on the server's date.
--
-- The delta rule follows the horizon: a day is sent again when it has become visible since the last
-- pull, that is, when its date is now within three days of today but was not within three days of the
-- day of the last pull. A summary day's closing questions travel with the day, early included.
--
-- Phones hold shells (or only tomorrow in full) for the days that now arrive in full, so their
-- `updated_at` is touched once and the next delta pull replaces them.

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
          -- The next three days: the whole day, locked. The phone opens each when its own date arrives.
          when d.scheduled_date <= ministry_today() + 3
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
             -- Newly visible by the calendar alone since the last pull: it was a shell (or absent)
             -- then, and its row has not changed since.
             or (d.scheduled_date > (p_since at time zone 'Africa/Addis_Ababa')::date + 3
                 and d.scheduled_date <= ministry_today() + 3))), '[]'::jsonb),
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
            and d.scheduled_date <= ministry_today() + 3)), '[]'::jsonb),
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

-- Replace what phones hold for the days that now arrive in full, once.
update devotion_days set updated_at = now()
 where scheduled_date is not null and scheduled_date > ministry_today();
