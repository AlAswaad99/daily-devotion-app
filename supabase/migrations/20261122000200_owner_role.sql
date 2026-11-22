-- Abide — an Owner above the admins.
--
-- The dashboard now has two levels. An existing `admin` is a Leader: they run studies, the schedule,
-- people and announcements. An `owner` can do all of that and is the only one who can change roles.
-- The stored value for a Leader stays 'admin' — renaming it would touch every policy and function that
-- checks it for no gain; the dashboard says "Leader".
--
-- Why compare `role::text`: a new enum value cannot be used in the same transaction that adds it, and
-- SQL-language functions are checked when they are created. Comparing as text keeps this one file safe
-- to run in one go.
--
-- This changes who counts as an admin everywhere RLS says `auth_is_admin()`, so an owner has every
-- admin power with no further policy edits. It promotes nobody: see
-- supabase/data-moves/20261122_make_owner.sql.

alter type user_role add value if not exists 'owner';

create or replace function auth_is_admin() returns boolean
  language sql stable security definer set search_path = public
  as $fn$ select coalesce((select role::text in ('admin', 'owner') from profiles where id = auth.uid()), false) $fn$;

create or replace function auth_is_owner() returns boolean
  language sql stable security definer set search_path = public
  as $fn$ select coalesce((select role::text = 'owner' from profiles where id = auth.uid()), false) $fn$;

revoke all on function auth_is_owner() from public;
grant execute on function auth_is_owner() to authenticated;

-- Only an owner changes roles. Until a ministry has an owner at all, any admin may — otherwise nobody
-- could ever appoint the first one. Nobody can change their own role, so a ministry can never be left
-- without anyone who can sign in to the dashboard by its last owner demoting themselves.
create or replace function set_member_role(p_user uuid, p_role user_role)
  returns profiles
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_row profiles;
  v_has_owner boolean;
begin
  if not auth_is_admin() then
    raise exception 'Only a leader can change a role.' using errcode = '42501';
  end if;

  select exists (select 1 from profiles where ministry_id = auth_ministry_id() and role::text = 'owner')
    into v_has_owner;
  if v_has_owner and not auth_is_owner() then
    raise exception 'Only an owner can change who is a leader or an owner.' using errcode = '42501';
  end if;

  if p_user = auth.uid() then
    raise exception 'You cannot change your own role.' using errcode = '22023';
  end if;

  update profiles
     set role = p_role
   where id = p_user
     and ministry_id = auth_ministry_id()
  returning * into v_row;

  if v_row is null then
    raise exception 'No such member in this ministry.' using errcode = '42501';
  end if;

  return v_row;
end;
$fn$;

revoke all on function set_member_role(uuid, user_role) from public;
grant execute on function set_member_role(uuid, user_role) to authenticated;
