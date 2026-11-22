/** Where a translation was last being read: the book, the chapter, and the verse at the top of the screen. */
export interface ReadPosition {
  book: number
  chapter: number
  verse: number
}

/** Parses what was stored; anything that is not a real place is no place at all. */
export function parsePosition(raw: string | null): ReadPosition | null {
  if (!raw) return null
  try {
    const { book, chapter, verse } = JSON.parse(raw) as Partial<ReadPosition>
    if (
      Number.isInteger(book) && Number.isInteger(chapter) && Number.isInteger(verse) &&
      book! >= 1 && book! <= 66 && chapter! >= 1 && verse! >= 1
    ) {
      return { book: book!, chapter: chapter!, verse: verse! }
    }
  } catch {
    /* A corrupted value is just forgotten. */
  }
  return null
}
