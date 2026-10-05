import type { Language, ScriptureRef } from '@abide/domain'
import { chapterVerses, translationFor } from './scripture'

export interface PassageVerse {
  chapter: number
  verse: number
  text: string
}

/**
 * The verses a reference names, in the member's reading language.
 *
 * Returns `null` when no text is bundled for that language — an ordinary answer, not an
 * error, as everywhere else the scripture database is read. A reference with no verse
 * numbers is the whole chapter; one with `chapterEnd` runs from `verseStart` of the first
 * chapter to `verseEnd` of the last, taking the chapters between whole.
 */
export async function passageVerses(
  language: Language,
  ref: ScriptureRef,
): Promise<PassageVerse[] | null> {
  const translation = await translationFor(language)
  if (!translation) return null

  const last = ref.chapterEnd ?? ref.chapter
  const out: PassageVerse[] = []

  for (let chapter = ref.chapter; chapter <= last; chapter++) {
    const verses = await chapterVerses(translation.code, ref.book, chapter)
    const from = chapter === ref.chapter ? (ref.verseStart ?? 1) : 1
    const to = chapter === last ? (ref.verseEnd ?? Number.POSITIVE_INFINITY) : Number.POSITIVE_INFINITY
    for (const v of verses) {
      if (v.verse >= from && v.verse <= to) out.push({ chapter, verse: v.verse, text: v.text })
    }
  }
  return out
}
