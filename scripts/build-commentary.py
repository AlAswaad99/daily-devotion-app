"""
Builds the bundled commentary: Matthew Henry's Concise Commentary on the Whole Bible (MHCC),
which is in the public domain, from CrossWire's SWORD module.

    # once: download the module
    curl -L -o scripts/.cache/MHCC.zip https://www.crosswire.org/ftpmirror/pub/sword/packages/rawzip/MHCC.zip
    python scripts/build-commentary.py

Writes `apps/mobile/assets/commentary/mhcc.db`, a small read-only SQLite file:

    commentary(book, chapter, ord, verse, heading, body)
        one row per section of a chapter, in reading order. `verse` is the first verse the section
        speaks to, `heading` is the printed edition's own heading ("Verses 3-5") or '' for a section
        with none, `body` is plain text with paragraphs separated by a blank line.
    meta(key, value)

The SWORD "zCom" format, in the parts that matter here: each testament has `.bzs` (an index of
zlib blocks: offset, compressed size, uncompressed size, 12 bytes each), `.bzz` (the blocks) and
`.bzv` (one 10-byte entry per verse: block number, start in the block, length). Entries run in
order: a module heading, a testament heading, then for every book a book heading, and for every
chapter a chapter heading followed by its verses. Every verse of a section points at the same
bytes, so a chapter's sections are its distinct entries, in order. The chapter and book headings
are recognised by their OSIS markers, which means no versification table is needed.
"""
import os
import re
import sqlite3
import struct
import sys
import zipfile
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SOURCE = os.path.join(HERE, '.cache', 'MHCC.zip')
OUT = os.path.join(ROOT, 'apps', 'mobile', 'assets', 'commentary', 'mhcc.db')

# Canonical order, as in the Bible database: the Nth book the module meets is book N.
EXPECTED_CHAPTERS = 1189


def entries(z, testament):
    base = f'modules/comments/zcom/mhcc/{testament}'
    bzs, bzv, bzz = (z.read(base + ext) for ext in ('.bzs', '.bzv', '.bzz'))
    blocks = [struct.unpack('<III', bzs[i:i + 12]) for i in range(0, len(bzs), 12)]
    index = [struct.unpack('<IIH', bzv[i:i + 10]) for i in range(0, len(bzv), 10)]
    cache = {}

    def text(entry):
        block, start, length = entry
        if length == 0:
            return ''
        if block not in cache:
            offset, size, _ = blocks[block]
            cache[block] = zlib.decompress(bzz[offset:offset + size])
        return cache[block][start:start + length].decode('utf-8', 'replace')

    return index, text


CHAPTER = re.compile(r'<chapter [^>]*osisID="([A-Za-z0-9]+)\.(\d+)"[^>]*sID=')
BOOK = re.compile(r'<div [^>]*osisID="([A-Za-z0-9]+)"[^>]*sID="[^"]*"[^>]*type="book"')
HEADING = re.compile(r'<hi type="bold">\s*(.*?)\s*</hi>', re.S)


def plain(markup):
    """OSIS to plain text: paragraphs kept, everything else dropped."""
    s = re.sub(r'<note\b.*?</note>', '', markup, flags=re.S)
    s = re.sub(r'<(?:div|p)\b[^>]*type="x-p"[^>]*sID[^>]*/>', '\n\n', s)
    s = re.sub(r'<lb\s*/>|<br\s*/>', '\n', s)
    s = re.sub(r'<[^>]+>', '', s)
    s = (s.replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>')
          .replace('&quot;', '"').replace('&apos;', "'"))
    s = re.sub(r'[ \t\r\f\v]+', ' ', s)
    s = re.sub(r' ?\n ?', '\n', s)
    s = re.sub(r'\n{3,}', '\n\n', s)
    return s.strip()


def section(markup):
    """A section's printed heading (if any) and its body."""
    first = HEADING.search(markup)
    heading = ''
    if first and re.match(r'(Verses?|Chapter)\b', plain(first.group(1))):
        heading = plain(first.group(1))
        markup = markup[:first.start()] + markup[first.end():]
    title = re.search(r'<title[^>]*>(.*?)</title>', markup, re.S)
    if title:
        # The book's own title heads its introduction.
        markup = markup.replace(title.group(0), '')
        heading = heading or 'Introduction'
    return heading, plain(markup)


def main():
    if not os.path.exists(SOURCE):
        sys.exit(f'download the module first: {SOURCE} is missing (see the top of this file)')
    z = zipfile.ZipFile(SOURCE)

    rows = []
    book = 0
    last_book = None
    for testament in ('ot', 'nt'):
        index, text = entries(z, testament)
        chapter = None
        chapter_start = 0
        seen = None
        order = 0
        for i, entry in enumerate(index):
            markup = text(entry)
            opened = BOOK.search(markup)
            if opened and opened.group(1) != last_book:
                last_book = opened.group(1)
                book += 1
                chapter = None
                continue
            m = CHAPTER.search(markup)
            if m and 'sID=' in m.group(0):
                chapter = int(m.group(2))
                chapter_start = i
                seen = None
                order = 0
                continue
            if chapter is None or not markup.strip():
                continue
            if entry == seen:
                continue  # another verse of the section just read
            seen = entry
            heading, body = section(markup)
            if not body:
                continue
            order += 1
            rows.append((book, chapter, order, i - chapter_start, heading, body))

    chapters = len({(r[0], r[1]) for r in rows})
    print(f'{len(rows)} sections in {chapters} chapters of {book} books')
    if book != 66:
        sys.exit(f'expected 66 books, found {book}')

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    if os.path.exists(OUT):
        os.remove(OUT)
    db = sqlite3.connect(OUT)
    db.executescript(
        """
        create table commentary (
          book    integer not null,
          chapter integer not null,
          ord     integer not null,
          verse   integer not null,
          heading text    not null,
          body    text    not null,
          primary key (book, chapter, ord)
        ) without rowid;
        create table meta (key text primary key, value text not null);
        """
    )
    db.executemany('insert into commentary values (?, ?, ?, ?, ?, ?)', rows)
    db.executemany('insert into meta values (?, ?)', [
        ('name', "Matthew Henry's Concise Commentary on the Whole Bible"),
        ('language', 'en'),
        ('license', 'Public domain'),
        ('source', 'CrossWire SWORD module MHCC (Moody Press, 28th printing)'),
    ])
    db.commit()
    db.execute('vacuum')
    db.close()
    print(f'wrote {OUT} ({os.path.getsize(OUT) / 1048576:.1f} MB)')


if __name__ == '__main__':
    main()
