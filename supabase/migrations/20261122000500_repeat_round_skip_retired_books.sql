-- Abide — "Run again" should not bring retired books back.
--
-- 20261122000100_round_queue.sql copied every book of the round. A live round can still hold books that
-- were archived one at a time before the round queue existed (they are hidden from members and shown as
-- "Hidden" in Studies); copying those made the new run start with duplicates of content someone had
-- deliberately retired. Found by running it against a real round: Psalms came back with its retired
-- twin and a retired 1 Timothy.
--
-- A copy now skips books that are archived. The exception is a round that is itself hidden: its books
-- are all archived by definition, and a copy of a hidden round that skipped them would be empty, so
-- those are copied whole.

create or replace function repeat_round(p_round uuid)
  returns uuid
  language plpgsql security definer set search_path = public
as $fn$
declare
  v_round  rounds := queue_guard(p_round);
  v_new    uuid;
  v_root   uuid := coalesce(v_round.copied_from, v_round.id);
  v_code   text;
  v_colour text;
  v_all    boolean := v_round.status = 'archived';
begin
  select lpad((coalesce(max(round_code::int), 0) + 1)::text, 2, '0') into v_code
    from rounds where ministry_id = v_round.ministry_id and round_code ~ '^\d+$';

  -- Least-used colour, so the calendar tells neighbouring rounds apart.
  select c.k into v_colour
    from unnest(array['terracotta','blue','green','violet','gold','magenta']) as c(k)
    left join rounds r on r.colour = c.k and r.ministry_id = v_round.ministry_id
   group by c.k
   order by count(r.id), c.k
   limit 1;

  insert into rounds (church_id, ministry_id, phase_id, phase_code, round_code,
                      main_verse_en, main_verse_am, starts_on, status, colour,
                      copied_from, run_number)
  values (v_round.church_id, v_round.ministry_id, v_round.phase_id, v_round.phase_code, v_code,
          v_round.main_verse_en, v_round.main_verse_am, ministry_today() + 1, 'draft',
          coalesce(v_colour, v_round.colour), v_root,
          1 + (select count(*) from rounds where id = v_root or copied_from = v_root))
  returning id into v_new;

  insert into books (church_id, round_id, sequence, source_id, title_en, title_am, status)
  select church_id, v_new, sequence, source_id,
         regexp_replace(title_en, ' \(Archived\)$', ''),
         regexp_replace(title_am, ' \(Archived\)$', ''),
         'draft'
    from books where round_id = p_round and (v_all or status <> 'archived');

  insert into devotion_days (church_id, book_id, day_number, kind, topic_en, topic_am,
                             purpose_en, purpose_am, prayer_en, prayer_am,
                             passage, key_verses, cross_refs,
                             passage_raw, key_verses_raw, cross_refs_raw,
                             expected_seconds, expected_seconds_overridden,
                             scheduled_date, status)
  select d.church_id, nb.id, d.day_number, d.kind, d.topic_en, d.topic_am,
         d.purpose_en, d.purpose_am, d.prayer_en, d.prayer_am,
         d.passage, d.key_verses, d.cross_refs,
         d.passage_raw, d.key_verses_raw, d.cross_refs_raw,
         d.expected_seconds, d.expected_seconds_overridden,
         null, 'draft'
    from devotion_days d
    join books ob on ob.id = d.book_id and ob.round_id = p_round and (v_all or ob.status <> 'archived')
    join books nb on nb.round_id = v_new and nb.sequence = ob.sequence;

  insert into summary_questions (church_id, book_id, ordinal, question_en, question_am)
  select q.church_id, nb.id, q.ordinal, q.question_en, q.question_am
    from summary_questions q
    join books ob on ob.id = q.book_id and ob.round_id = p_round and (v_all or ob.status <> 'archived')
    join books nb on nb.round_id = v_new and nb.sequence = ob.sequence;

  return v_new;
end;
$fn$;

-- `create or replace` keeps the grants set in 20261122000100 and 20261122000150.
