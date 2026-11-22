-- Elfegn — two Psalms key verses that were read as whole chapters.
--
-- The ministry's source wrote them with punctuation slips (CONTENT_ISSUES.md, items 4 and 5):
--
--   Psalms day 27   68፤4-6    a list separator where the chapter separator belongs
--   Psalms day 30   71፡-5-6   a stray hyphen after the chapter separator
--
-- The importer now reads both the way they were meant (Psalm 68:4-6 and Psalm 71:5-6), but a
-- database filled before that kept the chapter alone as the key verse, so the devotion showed the
-- whole of Psalm 68 under "Key verse" with nothing to say which verses were meant.
--
-- Only a day whose key verse has no verse numbers is touched, so a day already fixed, or corrected
-- by hand in the dashboard, is left as it is and this can be run again. Updating the row moves its
-- updated_at, which is how phones that already have the day pick the correction up.

update devotion_days d
   set key_verses = jsonb_build_array(jsonb_build_object(
         'book', 19, 'chapter', 68, 'verseStart', 4, 'verseEnd', 6, 'chapterEnd', null, 'raw', '68፤4-6')),
       key_verses_raw = '68፤4-6'
  from books b
 where d.book_id = b.id
   and b.source_id = 'BOOK 02'
   and d.day_number = 27
   and (d.key_verses -> 0 ->> 'verseStart') is null;

update devotion_days d
   set key_verses = jsonb_build_array(jsonb_build_object(
         'book', 19, 'chapter', 71, 'verseStart', 5, 'verseEnd', 6, 'chapterEnd', null, 'raw', '71፡-5-6')),
       key_verses_raw = '71፡-5-6'
  from books b
 where d.book_id = b.id
   and b.source_id = 'BOOK 02'
   and d.day_number = 30
   and (d.key_verses -> 0 ->> 'verseStart') is null;
