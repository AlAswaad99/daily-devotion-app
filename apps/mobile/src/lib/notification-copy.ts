import type { LadderKind, LadderTemplate } from './local-ladder'

/**
 * The words on each rung, until the ministry's own arrive.
 *
 * The real copy lives in the database, editable per ministry in the dashboard, and the app
 * fetches and caches it. These are the same starting points the database seeds a new
 * ministry with (`seed_notification_templates`), kept here so a phone that has never been
 * online since install — or whose ministry has not edited anything — still says something
 * sensible rather than nothing. If the two ever drift, the database wins, because it is
 * what the fetch returns.
 */
const empty = { title_en: '', title_am: '', body_en: '', body_am: '' }

export const DEFAULT_TEMPLATES: Record<LadderKind, LadderTemplate> = {
  daily_reminder: {
    enabled: true,
    title_en: "Today's devotion",
    title_am: 'የዛሬው ጥናት',
    body_en: 'A few quiet minutes are waiting for you.',
    body_am: 'ጥቂት ጸጥታ የሞላባቸው ደቂቃዎች እየጠበቁህ ናቸው።',
    variants: [
      {
        title_en: 'Time to abide',
        title_am: 'የመቆየት ጊዜ',
        body_en: "Today's passage is ready when you are.",
        body_am: 'የዛሬው ክፍል ዝግጁ ነው።',
      },
      {
        title_en: 'Your devotion is waiting',
        title_am: 'ጥናትህ እየጠበቀ ነው',
        body_en: 'Four minutes with the Word.',
        body_am: 'ከቃሉ ጋር አራት ደቂቃ።',
      },
    ],
  },
  streak_at_risk: {
    enabled: true,
    title_en: 'Your streak ends at midnight',
    title_am: 'ተከታታይህ በእኩለ ሌሊት ያበቃል',
    body_en: 'Today is still open. A few minutes keeps it alive.',
    body_am: 'ዛሬ አሁንም ክፍት ነው። ጥቂት ደቂቃዎች ሕያው ያደርገዋል።',
    variants: [
      {
        title_en: 'Still time today',
        title_am: 'ዛሬ አሁንም ጊዜ አለ',
        body_en: 'Your streak is safe if you read before midnight.',
        body_am: 'ከእኩለ ሌሊት በፊት ካነበብክ ተከታታይህ ደህና ነው።',
      },
    ],
  },
  streak_lost: {
    enabled: true,
    title_en: 'The streak broke — start again today',
    title_am: 'ተከታታዩ ተቋረጠ — ዛሬ እንደገና ጀምር',
    body_en: 'It happens. Today is a fresh one.',
    body_am: 'ይህ ይከሰታል። ዛሬ አዲስ ቀን ነው።',
    variants: [],
  },
  repair_available: {
    enabled: true,
    title_en: 'Your streak is on hold',
    title_am: 'ተከታታይህ ቆሟል',
    body_en: 'Your shields can still save it before it slips away.',
    body_am: 'ሳይጠፋ ጋሻዎችህ አሁንም ሊያድኑት ይችላሉ።',
    variants: [],
  },
  comeback_d3: {
    enabled: true,
    title_en: 'It has been three days',
    title_am: 'ሦስት ቀናት ሆነዋል',
    body_en: 'The study is still here whenever you are ready.',
    body_am: 'ዝግጁ በሆንክ ጊዜ ጥናቱ እዚሁ አለ።',
    variants: [],
  },
  comeback_d7: {
    enabled: true,
    title_en: 'A week away',
    title_am: 'የአንድ ሳምንት ርቀት',
    body_en: 'Pick up wherever you like — nothing is lost.',
    body_am: 'ከፈለግከው ቦታ ቀጥል — ምንም አልጠፋም።',
    variants: [],
  },
  // Off by default: two weeks of silence is a decision, and a third nudge after it risks
  // being the one that gets the app deleted.
  comeback_d14: {
    enabled: false,
    title_en: 'Still here whenever you want',
    title_am: 'በፈለግከው ጊዜ እዚሁ አለን',
    body_en: 'Your place in the study is kept.',
    body_am: 'በጥናቱ ውስጥ ያለህ ቦታ ተጠብቆልሃል።',
    variants: [],
  },
  milestone: {
    enabled: true,
    title_en: '{streak} days',
    title_am: '{streak} ቀናት',
    body_en: 'That is {streak} days of showing up. Well done.',
    body_am: 'ይህ {streak} ቀናት መገኘት ነው። በርታ።',
    variants: [],
  },
  book_complete: {
    enabled: true,
    title_en: 'Book finished',
    title_am: 'መጽሐፉ ተጠናቀቀ',
    body_en: 'You have reached the end of this study.',
    body_am: 'የዚህ ጥናት መጨረሻ ላይ ደርሰሃል።',
    variants: [],
  },
}

/** Fills what a fetched row leaves out, so a half-edited template never plans an empty message. */
export function mergeTemplate(
  base: LadderTemplate,
  row: Partial<{
    enabled: boolean
    title_en: string
    title_am: string
    body_en: string
    body_am: string
    variants: unknown
  }>,
): LadderTemplate {
  const variants = Array.isArray(row.variants) ? (row.variants as LadderTemplate['variants']) : base.variants
  return {
    enabled: row.enabled ?? base.enabled,
    title_en: row.title_en || base.title_en || empty.title_en,
    title_am: row.title_am || base.title_am || empty.title_am,
    body_en: row.body_en ?? base.body_en,
    body_am: row.body_am ?? base.body_am,
    variants,
  }
}
