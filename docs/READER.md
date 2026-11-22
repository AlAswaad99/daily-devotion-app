# The Bible reader: remembering, searching, commentary

## Where you left off
Each translation remembers its own place: book, chapter, and the verse at the top of the screen
(`reader.position.<code>` in the app's meta table, on the phone only). The Bible tab returns there on
the first open of a session, once the member's reader language is known. A link (from a devotion, a
cross-reference, a search result) always wins. Genesis 1 is only where a brand-new install starts.
Code: `lib/read-position.ts`, `data/reader.ts`, `app/(tabs)/bible.tsx`.

## Search (`app/bible-search.tsx`)
Opened from the search row in the book picker. Results are a full-text index (SQLite FTS5) read a
page at a time as the list is scrolled, in Bible order, with the matched words highlighted.

- **Scope:** whole Bible, Old or New Testament, or one book (the book list shows how many matches each has).
- **Match:** all the words, any of them, or the exact phrase; **whole words** or beginnings of words.
- **Typos:** off until asked for, *or* until nothing matches as typed, when the near spellings are tried
  and the screen says so. A near spelling shares the first letter, is within one letter in length, and is
  within 1 edit (4-6 letters) or 2 (7+), measured against the translation's own vocabulary.
- **Both Bibles:** a toggle; the reader's own language comes first. Recent searches are kept (8).
- Folding is the same as the index's, so Amharic ሠ finds ሰ and capitals do not matter.

How it fits together: `lib/bible-search.ts` turns a query into a *plan* (pure; tested), the phone runs
it as an FTS5 expression (`lib/bible-find.ts`), the web build, whose SQLite has no FTS5, runs the same
plan over the verses in code (`lib/bible-find.web.ts`). `test/bible-search.test.ts` runs both over the
real Bible and fails if they disagree. The index and vocabulary are built by `scripts/build-bible.mjs`
(about +7 MB).

## Commentary
Matthew Henry's Concise Commentary (public domain, English), bundled as `assets/commentary/mhcc.db`,
built by `scripts/build-commentary.py` from CrossWire's SWORD module (download instructions at the top of
the script). 4,047 sections over 1,187 of the 1,189 chapters (none for Leviticus 19 or Psalm 108 in the
source). A chapter has sections in reading order, each with the printed edition's heading ("Verses 3-5").

- A commentary icon in the Bible's header (shown only where the chapter has commentary) opens a bottom
  sheet that scrolls to the section for the verse at the top of the screen, with **Open commentary**.
- `app/commentary.tsx` is the full reader: that chapter and verse, previous/next chapter (rolling into
  the next book), a book and chapter picker, the Bible's text size, a way back to the Bible.
- Readers of the Amharic Bible see it too, with an "English only for now" note.

## Not done: section headings
The NIV and Amharic NASV texts we bundle have verses only; their published headings belong to
Biblica's licensed edition and are not in the files. The `.zbl` archives carry encrypted content, which
we do not decode. If a licensed headings file is ever supplied, headings can be a table keyed like the
search ids and drawn above the verse they begin.
