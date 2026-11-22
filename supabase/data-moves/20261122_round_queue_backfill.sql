-- Abide — put today's rounds into the queue.
--
-- NOT a migration, and not applied automatically. Run it only after Danny has seen the preview below
-- and approved where each round lands. It is idempotent: a round already in the queue is skipped.
--
-- Step 1 — PREVIEW. Read-only. Run this first and check it.
--
--   select round_code, phase_code, status,
--          (select min(d.scheduled_date) from devotion_days d join books b on b.id = d.book_id where b.round_id = r.id) as first_date,
--          (select max(d.scheduled_date) from devotion_days d join books b on b.id = d.book_id where b.round_id = r.id) as last_date,
--          case
--            when status = 'archived'                                   then 'Finished (was archived)'
--            when status = 'published' and last_date < ministry_today() then 'Finished'
--            when status = 'published'                                  then 'In the schedule'
--            else                                                            'Being prepared'
--          end as lands_as
--     from (select r.*, (select max(d.scheduled_date) from devotion_days d join books b on b.id = d.book_id where b.round_id = r.id) as last_date from rounds r) r
--    order by first_date nulls last, round_code;
--
-- Step 2 — MOVE. In one transaction:
--
--   * Published rounds with dates are put in the queue in date order. Past ones become "Finished" by
--     themselves (their last date has gone); the rest are the live schedule.
--   * Days left at draft inside a published book are published — the real cause of the old
--     "Sync days" button.
--   * Draft rounds stay as they are: Being prepared.
--   * ARCHIVED rounds are left archived and NOT in the queue. The plan said they become "Finished",
--     but an archived round's days are hidden from members today; making them Finished would make
--     them readable again. That is a decision for Danny, not a side effect of a data move.

begin;

-- Days stuck at draft inside books that are already published.
update devotion_days d
   set status = 'published'
  from books b
 where d.book_id = b.id and b.status = 'published' and d.status = 'draft';

-- Queue the published rounds in the order their first day falls.
with ordered as (
  select r.id,
         row_number() over (
           partition by r.ministry_id
           order by (select min(d.scheduled_date) from devotion_days d join books b on b.id = d.book_id
                      where b.round_id = r.id) nulls last, r.round_code) as pos
    from rounds r
   where r.status = 'published' and r.queue_position is null
)
update rounds r set queue_position = o.pos from ordered o where r.id = o.id;

-- Dates are already right for these rounds; reschedule_queue only touches days that may still move,
-- and would renumber nothing here. Not called, so no existing date shifts.

commit;
