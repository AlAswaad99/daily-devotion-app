-- Abide — keep the notification planner's internals out of reach of the public API.
--
-- These functions are the planner's own machinery: cron, the service role and the
-- migrations call them, and nothing in the app or the dashboard does. They were created
-- with `revoke ... from public`, which is not enough on Supabase: new functions are also
-- granted to `anon` and `authenticated` by default privileges, so each was callable over the
-- REST API by anyone holding the anon key — which ships inside the app. Checked on the
-- hosted project: `user_has_local_ladder` answered an anonymous call.
--
-- What that exposed: `user_has_local_ladder(uuid)` and `repairable_dates(uuid, date)` take
-- any member's id, so they answered questions about people the caller has no business asking
-- about (does this person have a phone that plans its own ladder; which days did they miss).
-- `plan_notifications` and `apply_notification_cap` write notification rows; both are
-- idempotent, so the harm was bounded, but there is no reason for either to be public.
--
-- Revoking from the three roles changes nothing that runs today: cron and the service-role
-- scripts connect as `postgres` / `service_role`, and other functions reach these through
-- their own definer rights.

revoke execute on function plan_notifications(date) from public, anon, authenticated;
revoke execute on function apply_notification_cap(date) from public, anon, authenticated;
revoke execute on function repairable_dates(uuid, date) from public, anon, authenticated;
revoke execute on function user_has_local_ladder(uuid) from public, anon, authenticated;

-- The service role is how `scripts/plan-notifications.mjs` and the checks reach the planner.
grant execute on function plan_notifications(date) to service_role;
grant execute on function apply_notification_cap(date) to service_role;
