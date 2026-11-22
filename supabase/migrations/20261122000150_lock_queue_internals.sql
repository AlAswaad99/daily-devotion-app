-- Abide — keep the round queue's internals out of reach of the public API.
--
-- 20261122000100_round_queue.sql created its helpers with `revoke ... from public`, which is not enough
-- on Supabase: new functions are also granted to `anon` and `authenticated` by default privileges (see
-- 20261005000200_lock_planner_functions.sql, which fixed the same thing for the planner). That left
-- `reschedule_queue(uuid)` callable by anyone holding the anon key — which ships inside the app. It has
-- no caller check of its own, because it is only ever meant to be reached from the leader-checked
-- actions below. Its effect is bounded (it recomputes dates the same way every time) but it writes, and
-- no member or stranger has any business triggering it.
--
-- `queue_guard`, `day_is_frozen` and `round_is_started` are internal too: the last two answer "has
-- anyone finished this day", which only the definer functions need to know.
--
-- Nothing the dashboard calls changes: schedule_round, unschedule_round, move_round, set_round_timing,
-- repeat_round and refresh_schedule keep their own `auth_is_admin()` checks and stay executable by
-- signed-in users. The internal functions are reached through those actions' definer rights.

revoke execute on function reschedule_queue(uuid) from public, anon, authenticated;
revoke execute on function queue_guard(uuid) from public, anon, authenticated;
revoke execute on function day_is_frozen(uuid, date) from public, anon, authenticated;
revoke execute on function round_is_started(uuid) from public, anon, authenticated;

-- The dashboard's actions are for signed-in leaders; an anonymous caller is refused by their own admin
-- check, but there is no reason to let one reach them at all.
revoke execute on function schedule_round(uuid, date, int) from anon;
revoke execute on function unschedule_round(uuid) from anon;
revoke execute on function move_round(uuid, int) from anon;
revoke execute on function set_round_timing(uuid, int, date) from anon;
revoke execute on function repeat_round(uuid) from anon;
revoke execute on function refresh_schedule() from anon;
