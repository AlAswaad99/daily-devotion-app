-- Abide — greetings an admin writes.
--
-- The line above the date on Today ("GOOD MORNING, Danny") came from three built-in phrases per
-- part of the day. A ministry can now add its own, in two kinds:
--
--   a pool      — no dates. Added to the built-in phrases for that part of the day and language,
--                 so the day's pick is drawn from all of them.
--   a season    — a run of dates, "Happy Meskel" for three days. While any is in effect for a
--                 member's language (and part of the day, if it names one) the greeting is drawn
--                 from the seasonal ones alone, so a season is actually seen.
--
-- `{name}` in the text is where the member's own name goes. Text without it is shown as it is,
-- and the member's name follows it, as it does for the built-in phrases.
--
-- Members read their own church's enabled greetings, and the app keeps a copy so the greeting
-- still appears offline. Only admins write. Nothing here is about any one member.

create table greeting_messages (
  id         uuid primary key default gen_random_uuid(),
  church_id  uuid not null references churches (id) on delete cascade,
  language   text not null check (language in ('en', 'am')),
  -- Null is "any part of the day".
  part       text check (part in ('morning', 'afternoon', 'evening', 'night')),
  body       text not null check (char_length(btrim(body)) between 1 and 120),
  starts_on  date,
  ends_on    date,
  enabled    boolean not null default true,
  created_by uuid references profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- A season has both ends or neither, and runs forwards.
  constraint greeting_season_pair check ((starts_on is null) = (ends_on is null)),
  constraint greeting_season_order check (starts_on is null or ends_on >= starts_on)
);

create index greeting_messages_church on greeting_messages (church_id, enabled);

alter table greeting_messages enable row level security;

-- A member reads what is switched on in their own church; an admin reads everything, to edit it.
create policy greeting_messages_read on greeting_messages for select to authenticated
  using (church_id = auth_church_id() and (enabled or auth_is_admin()));

create policy greeting_messages_admin on greeting_messages for all to authenticated
  using (auth_is_admin() and church_id = auth_church_id())
  with check (auth_is_admin() and church_id = auth_church_id());
