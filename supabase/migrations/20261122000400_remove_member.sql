-- Abide — a leader can remove a member, and bring them back.
--
-- "Remove" must do three things without erasing anyone's history: the person stops seeing the
-- ministry's content, they drop out of every count and message that is about the ministry's members,
-- and a leader can undo it. About thirty functions (notifications, broadcasts, streaks, analytics) treat
-- any profile as an active member, so teaching each of them to skip "removed" people would be a long
-- list of chances to miss one.
--
-- Instead a removed member is MOVED: their profile points at a holding church and ministry that nothing
-- else uses. Everything that scopes by ministry or church — what they can read (RLS and `pull_content`
-- both go through `auth_church_id()` / `auth_ministry_id()`), who a broadcast reaches, who the
-- dashboard's counts include, which days the notification planner has to plan for — then simply no
-- longer finds them, with no change to any of those functions. Their completions, streak and writing
-- are untouched: nothing is deleted, so restoring puts everything back exactly as it was.
--
-- Two things move with them on purpose: their push tokens are deleted so no notification reaches the
-- phone, and the sign-up function refuses them, so an old join code cannot walk them back in.
--
-- Leaders and owners cannot be removed — make them a member first — so a ministry can never remove the
-- people who run it by accident.

insert into churches (id, name_en, name_am)
  values ('00000000-0000-4000-8000-00000000dead', 'Removed members', 'የተወገዱ አባላት')
  on conflict (id) do nothing;
insert into ministries (id, church_id, name_en, name_am)
  values ('00000000-0000-4000-8000-00000000dea1', '00000000-0000-4000-8000-00000000dead',
          'Removed members', 'የተወገዱ አባላት')
  on conflict (id) do nothing;

alter table profiles
  add column removed_at            timestamptz,
  add column removed_by            uuid references profiles (id) on delete set null,
  add column removed_from_church_id   uuid references churches (id),
  add column removed_from_ministry_id uuid references ministries (id);

create or replace function remove_member(p_user uuid)
  returns void
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_role text;
begin
  if not auth_is_admin() then
    raise exception 'Only a leader can remove a member.' using errcode = '42501';
  end if;
  if p_user = auth.uid() then
    raise exception 'You cannot remove yourself.' using errcode = '22023';
  end if;

  select role::text into v_role from profiles where id = p_user and ministry_id = auth_ministry_id();
  if v_role is null then
    raise exception 'No such member in this ministry.' using errcode = '42501';
  end if;
  if v_role <> 'user' then
    raise exception 'Leaders and owners cannot be removed. Make them a member first.' using errcode = '22023';
  end if;

  update profiles
     set removed_at = now(),
         removed_by = auth.uid(),
         removed_from_church_id = church_id,
         removed_from_ministry_id = ministry_id,
         church_id = '00000000-0000-4000-8000-00000000dead',
         ministry_id = '00000000-0000-4000-8000-00000000dea1'
   where id = p_user;

  -- No push notification should reach a removed member's phone.
  delete from devices where user_id = p_user;
end;
$fn$;

create or replace function restore_member(p_user uuid)
  returns void
  language plpgsql security definer set search_path = public
as $fn$
begin
  if not auth_is_admin() then
    raise exception 'Only a leader can restore a member.' using errcode = '42501';
  end if;

  update profiles
     set church_id = removed_from_church_id,
         ministry_id = removed_from_ministry_id,
         removed_at = null,
         removed_by = null,
         removed_from_church_id = null,
         removed_from_ministry_id = null
   where id = p_user
     and removed_at is not null
     and removed_from_ministry_id = auth_ministry_id();

  if not found then
    raise exception 'No such removed member in this ministry.' using errcode = '42501';
  end if;
end;
$fn$;

-- Who has been removed from this ministry. A function rather than a query because the removed people
-- are, by design, no longer in the ministry that row-level security shows a leader.
create or replace function removed_members()
  returns table (id uuid, display_name text, removed_at timestamptz)
  language sql stable security definer set search_path = public
as $fn$
  select p.id, p.display_name, p.removed_at
    from profiles p
   where auth_is_admin()
     and p.removed_from_ministry_id = auth_ministry_id()
   order by p.removed_at desc
$fn$;

revoke execute on function remove_member(uuid) from public, anon;
revoke execute on function restore_member(uuid) from public, anon;
revoke execute on function removed_members() from public, anon;
grant execute on function remove_member(uuid) to authenticated;
grant execute on function restore_member(uuid) to authenticated;
grant execute on function removed_members() to authenticated;

-- ------------------------------------------------- sign-up refuses the removed
--
-- 20260910000400_redeem_join_code_record_fix.sql, with one addition: a profile that was removed is not
-- handed back as if nothing had happened. `v_profile` stays a `record` for the reason that file gives.
create or replace function redeem_join_code(
  p_code                  text,
  p_display_name          text,
  p_ui_language           language default 'am',
  p_reminder_at           time     default '06:00',
  p_reminder_duration_min int      default 30
) returns profiles
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_code    join_codes;
  v_church  uuid;
  v_profile record;
  v_uid     uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  select p.* into v_profile from profiles p where p.id = v_uid;
  if v_profile.id is not null then
    if v_profile.removed_at is not null then
      raise exception 'This account was removed from the ministry. Please speak to a leader.'
        using errcode = '42501';
    end if;
    return v_profile;
  end if;

  if p_reminder_duration_min not between 15 and 120 then
    raise exception 'devotion window must be 15 to 120 minutes' using errcode = '22023';
  end if;

  select * into v_code from join_codes
    where code = upper(trim(p_code)) for update;

  if v_code is null then
    raise exception 'unknown join code' using errcode = '22023';
  end if;
  if v_code.expires_at is not null and v_code.expires_at < now() then
    raise exception 'join code expired' using errcode = '22023';
  end if;
  if v_code.uses >= v_code.max_uses then
    raise exception 'join code exhausted' using errcode = '22023';
  end if;

  select church_id into v_church from ministries where id = v_code.ministry_id;

  -- part_of_day is omitted deliberately: the before-insert trigger derives it.
  insert into profiles (id, church_id, ministry_id, display_name, ui_language,
                        reader_language, reminder_at, reminder_duration_min)
  values (v_uid, v_church, v_code.ministry_id, p_display_name, p_ui_language,
          p_ui_language, p_reminder_at, p_reminder_duration_min)
  returning * into v_profile;

  insert into streak_state (user_id) values (v_uid);
  update join_codes set uses = uses + 1, redeemed_by = v_uid, redeemed_at = now()
    where code = v_code.code;

  return v_profile;
end;
$fn$;
