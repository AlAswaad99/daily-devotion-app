/**
 * The library's SQL, as plain strings.
 *
 * Separated from the repository so tests can run exactly these statements against a
 * plain SQLite. An earlier inner join here silently hid a devotion whose book row
 * was missing, and nothing caught it because the SQL was unreachable outside a
 * device.
 */

/** Only books that actually have a visible day. A future book has none. */
export const BOOKS_SQL = `
  select b.id, b.round_id, b.sequence, b.title_en, b.title_am
  from books b
  where exists (select 1 from devotion_days d where d.book_id = b.id)
  order by b.sequence
`

/** The rounds on the phone, oldest first: the folders the Reflections tab keeps a series' writing in. */
export const ROUNDS_SQL = `
  select r.id, r.phase_code, r.round_code, r.main_verse_en, r.main_verse_am, r.starts_on
  from rounds r
  order by r.starts_on is null, r.starts_on, r.phase_code, r.round_code
`

/**
 * Opens the days whose date has arrived.
 *
 * The next three days' devotions reach the phone early, in full but marked locked, so that a few nights
 * without a connection does not leave the morning with nothing to read. It stays locked until the
 * phone's own clock (in Addis Ababa time) reaches the date. A row that is only a preview, with no
 * content, is left locked: opening it would show an empty devotion.
 */
export const UNLOCK_DUE_DAYS_SQL = `
  update devotion_days
     set locked = 0
   where locked = 1
     and scheduled_date <= ?
     and (purpose_en <> '' or purpose_am <> '' or prayer_en <> '' or prayer_am <> '')
`

/**
 * Every visible day with the flags the filters need.
 *
 * A locked day's text is blanked here, not trusted to the screens: the coming days' content is on the
 * phone but must not surface through search or through the passage shown under a title.
 */
export const LIBRARY_DAYS_SQL = `
select d.id, d.book_id, d.day_number, d.kind, d.topic_en, d.topic_am,
            case when d.locked = 1 then '' else d.purpose_en end as purpose_en,
            case when d.locked = 1 then '' else d.purpose_am end as purpose_am,
            d.scheduled_date,
            case when d.locked = 1 then null else d.passage end as passage,
            d.locked,
            (c.devotion_day_id is not null) as completed,
            exists (select 1 from reflections r
                     where r.devotion_day_id = d.id and trim(r.body) <> '') as reflected,
            (v.devotion_day_id is not null) as favourite
     from devotion_days d
     left join day_completions c on c.devotion_day_id = d.id
     left join favorites v on v.devotion_day_id = d.id
     where d.scheduled_date is not null
     order by d.scheduled_date desc
`
