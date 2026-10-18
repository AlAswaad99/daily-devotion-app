import { useCallback, useState, type ReactElement } from 'react'
import type { Language, StreakSummary } from '@abide/domain'
import { ElfieCard } from './ElfieCard'
import { StreakMomentView } from './StreakMomentView'
import { localStreak, restoreStreak } from '../data/repository'
import { alert } from '../lib/alert'
import { translate } from '../lib/i18n'
import { useProfile } from '../lib/profile'
import { restoredMoment, type StreakMoment } from '../lib/streak-view'

/**
 * Asking before shields are spent: "Save your 10-day streak?", with what it costs and what is left.
 * Used by the Streak screen, the Today banner and the lab, so the question is always the same.
 */
export function RestoreConfirm({
  visible,
  held,
  remaining,
  language,
  onConfirm,
  onCancel,
}: {
  visible: boolean
  held: NonNullable<StreakSummary['held']>
  remaining: number
  language: Language
  onConfirm: () => void
  onCancel: () => void
}) {
  const t = (key: Parameters<typeof translate>[0]) =>
    translate(key, language, { number: held.number, cost: held.missedDays, left: remaining, to: held.restoredTo })
  return (
    <ElfieCard
      visible={visible}
      language={language}
      mood="waiting"
      title={t('confirmTitle')}
      body={held.missedDays === 1 ? t('confirmBodyOne') : t('confirmBodyMany')}
      primary={{ label: t('confirmUse'), onPress: onConfirm }}
      secondary={{ label: t('confirmNot'), onPress: onCancel }}
      onClose={onCancel}
    />
  )
}

/**
 * Saving a held streak, from start to finish: ask, spend the shields on the server, then celebrate.
 *
 * `start` is what a button calls; `ui` is the question and the celebration, to be rendered once on
 * the screen. Saving needs the server — the shields are counted there — so it says so, and does
 * nothing, when there is no connection.
 */
export function useRestoreFlow({
  summary,
  online = true,
  after,
}: {
  summary: StreakSummary | null
  online?: boolean
  /** Called once the streak has been saved, to refresh whatever shows it. */
  after?: () => Promise<void> | void
}): { start: () => void; busy: boolean; ui: ReactElement } {
  const { profile, language, refresh, sync } = useProfile()
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [moment, setMoment] = useState<StreakMoment | null>(null)
  const held = summary?.held ?? null

  const start = useCallback(() => {
    if (!held) return
    if (!online) {
      alert(translate('shieldTitle', language), translate('restoreNeedsConnection', language))
      return
    }
    setAsking(true)
  }, [held, online, language])

  const confirm = useCallback(async () => {
    setAsking(false)
    if (!held || !profile) return
    setBusy(true)
    const result = await restoreStreak({ dayIds: held.dayIds, restoredTo: held.restoredTo })
    setBusy(false)

    if (!result.ok) {
      // The server has the final say; say why rather than pretending the offer was right.
      alert(
        translate('shieldTitle', language),
        result.reason === 'offline'
          ? translate('restoreCouldNotReach', language)
          : result.reason === 'nothing'
            ? translate('restoreNothing', language)
            : (result.message ?? translate('restoreCouldNotReach', language)),
      )
      await refresh()
      await after?.()
      return
    }

    await refresh()
    await after?.()
    const next = await localStreak(profile.joined_on)
    if (next) setMoment(restoredMoment(next, held.number))
    void sync({ force: true })
  }, [held, profile, language, refresh, sync, after])

  const ui = (
    <>
      {held && (
        <RestoreConfirm
          visible={asking}
          held={held}
          remaining={summary?.restores.remaining ?? 0}
          language={language}
          onConfirm={() => void confirm()}
          onCancel={() => setAsking(false)}
        />
      )}
      <StreakMomentView moment={moment} language={language} onClose={() => setMoment(null)} />
    </>
  )

  return { start, busy, ui }
}
