-- Abide — when people read, and for how long, for the dashboard.
--
-- Until now an admin could count completions per day and nothing about *when* in the day or *how
-- long*. Both were already being recorded: `completed_at` is when the server heard of a
-- completion, `client_completed_at` is the moment the phone says the member finished — which is
-- what matters for one made offline and synced hours later — and `reading_seconds` is the time on
-- the page. This migration only reads them.
--
-- **The moment of a completion** is the phone's own time when it is believable and the server's
-- when it is not: a claim later than the time the server heard of it can only be a wrong clock, so
-- the earlier of the two is used. All hours are ministry time (Addis Ababa), as every day in this
-- system is.
--
-- **Who can see what.** Every function is `security definer` and admin-gated, and scoped to the
-- admin's own ministry. Two of them are about a whole ministry and carry no person. Two are about
-- one member — when they usually read and how long they read for, and their last few completions.
-- None returns a reflection, a note, or any word a member wrote; those tables still have no admin
-- policy at all. The Members page says plainly what an admin can now see, and the app tells
-- members the same.

/** The moment a completion happened: the phone's claim, unless it is later than the server heard. */
create or replace function completion_moment(p_client timestamptz, p_server timestamptz)
  returns timestamptz
  language sql immutable
as $fn$
  select least(coalesce(p_client, p_server), p_server)
$fn$;

/** Completions by hour of the day, across the ministry, for completions between two dates. */
create or replace function ministry_completion_hours(p_from date, p_to date)
  returns table (hour int, completions bigint)
  language sql stable security definer set search_path = public
as $fn$
  with moments as (
    select (completion_moment(c.client_completed_at, c.completed_at)
              at time zone 'Africa/Addis_Ababa') as local_moment
    from day_completions c
    join profiles p on p.id = c.user_id
    where auth_is_admin()
      and p.ministry_id = auth_ministry_id()
  )
  select h.hour, count(m.local_moment) as completions
  from generate_series(0, 23) as h (hour)
  left join moments m
    on extract(hour from m.local_moment)::int = h.hour
   and m.local_moment::date between p_from and p_to
  where auth_is_admin()
  group by h.hour
  order by h.hour
$fn$;

/**
 * How long people read for: the middle and the average, and how the completions spread over
 * lengths of time. Completions with no time on the page (finished at once, or from before it was
 * recorded) are left out of the durations and counted separately.
 */
create or replace function ministry_reading_duration(p_from date, p_to date)
  returns table (
    completions bigint,
    timed bigint,
    median_seconds numeric,
    average_seconds numeric,
    under_1m bigint,
    from_1_to_2m bigint,
    from_2_to_3m bigint,
    from_3_to_5m bigint,
    from_5_to_10m bigint,
    over_10m bigint
  )
  language sql stable security definer set search_path = public
as $fn$
  select
    count(*),
    count(*) filter (where c.reading_seconds > 0),
    percentile_cont(0.5) within group (order by c.reading_seconds)
      filter (where c.reading_seconds > 0),
    avg(c.reading_seconds) filter (where c.reading_seconds > 0),
    count(*) filter (where c.reading_seconds > 0 and c.reading_seconds < 60),
    count(*) filter (where c.reading_seconds >= 60 and c.reading_seconds < 120),
    count(*) filter (where c.reading_seconds >= 120 and c.reading_seconds < 180),
    count(*) filter (where c.reading_seconds >= 180 and c.reading_seconds < 300),
    count(*) filter (where c.reading_seconds >= 300 and c.reading_seconds < 600),
    count(*) filter (where c.reading_seconds >= 600)
  from day_completions c
  join profiles p on p.id = c.user_id
  where auth_is_admin()
    and p.ministry_id = auth_ministry_id()
    and (completion_moment(c.client_completed_at, c.completed_at)
           at time zone 'Africa/Addis_Ababa')::date between p_from and p_to
$fn$;

/**
 * One row per member of the admin's ministry: how much they have read lately, when in the day they
 * usually do, and for how long. "Lately" is the last 60 days; a member with nothing in it gets
 * nulls. The usual hour is the one they finish in most often.
 */
create or replace function admin_member_activity()
  returns table (
    user_id uuid,
    completions_60d bigint,
    last_completed_at timestamptz,
    usual_hour int,
    median_seconds numeric
  )
  language sql stable security definer set search_path = public
as $fn$
  select p.id,
         count(c.id) filter (where recent.is_recent),
         max(completion_moment(c.client_completed_at, c.completed_at)),
         mode() within group (
           order by extract(hour from (completion_moment(c.client_completed_at, c.completed_at)
                                         at time zone 'Africa/Addis_Ababa'))::int)
           filter (where recent.is_recent),
         percentile_cont(0.5) within group (order by c.reading_seconds)
           filter (where recent.is_recent and c.reading_seconds > 0)
  from profiles p
  left join day_completions c on c.user_id = p.id
  left join lateral (
    select completion_moment(c.client_completed_at, c.completed_at) >= now() - interval '60 days'
             as is_recent
  ) recent on true
  where auth_is_admin()
    and p.ministry_id = auth_ministry_id()
  group by p.id
$fn$;

/** One member's last completions, newest first: which day, when, for how long. */
create or replace function admin_member_recent(p_user uuid, p_limit int default 14)
  returns table (
    scheduled_date date,
    completed_at timestamptz,
    reading_seconds int,
    method completion_method,
    confirmed_early boolean
  )
  language sql stable security definer set search_path = public
as $fn$
  select d.scheduled_date,
         completion_moment(c.client_completed_at, c.completed_at),
         c.reading_seconds,
         c.method,
         c.confirmed_early
  from day_completions c
  join devotion_days d on d.id = c.devotion_day_id
  join profiles p on p.id = c.user_id
  where auth_is_admin()
    and p.ministry_id = auth_ministry_id()
    and c.user_id = p_user
  order by completion_moment(c.client_completed_at, c.completed_at) desc
  limit least(greatest(p_limit, 1), 60)
$fn$;

revoke all on function completion_moment(timestamptz, timestamptz) from public, anon;
revoke all on function ministry_completion_hours(date, date) from public, anon;
revoke all on function ministry_reading_duration(date, date) from public, anon;
revoke all on function admin_member_activity() from public, anon;
revoke all on function admin_member_recent(uuid, int) from public, anon;
grant execute on function completion_moment(timestamptz, timestamptz) to authenticated;
grant execute on function ministry_completion_hours(date, date) to authenticated;
grant execute on function ministry_reading_duration(date, date) to authenticated;
grant execute on function admin_member_activity() to authenticated;
grant execute on function admin_member_recent(uuid, int) to authenticated;
