import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { STREAK_STARTS_AT, type Language, type StreakSummary } from '@abide/domain'
import { Flame } from './Flame'
import { ShieldIcon } from './ShieldIcon'
import { ShieldInfoSheet } from './ShieldInfoSheet'
import type { CalendarCell } from './StreakCalendar'
import { StreakStrip } from './StreakStrip'
import { Kicker, Numeral, UiText } from './ui'
import { STREAK_COPY, fill, lineHeightFor, translate } from '../lib/i18n'
import type { StripLength } from '../lib/streak-days'
import type { StreakFace } from '../lib/streak-view'
import { fonts, theme, themedStyles, tint } from '../lib/theme'

/**
 * Everything on the Streak screen below its header: the flame, the number, what to do next, the
 * shields, the totals and the days.
 *
 * It takes a `StreakSummary` and draws it, nothing more — no data loading, no network. That is what
 * lets the developer Streak lab put any case in front of the same code the real screen runs.
 */
export function StreakBody({
  summary,
  face,
  best,
  totalCounted,
  cells,
  today,
  language,
  online,
  restoring,
  onRestore,
  onOpenDay,
  stripLength,
  onStripLength,
}: {
  summary: StreakSummary | null
  face: StreakFace
  best: number
  totalCounted: number
  cells: Map<string, CalendarCell>
  today: string | null
  language: Language
  online: boolean
  restoring: boolean
  onRestore: () => void
  onOpenDay: (id: string) => void
  stripLength: StripLength
  onStripLength: (next: StripLength) => void
}) {
  const f = fonts(language)
  const t = (key: Parameters<typeof translate>[0], vars?: Record<string, string | number>) =>
    translate(key, language, vars)
  const copy = STREAK_COPY[language][face.stage === 'out' && face.vars.best === 0 ? 'lapsed' : face.stage]
  const countColour = face.muted
    ? tint('#7c8a70')
    : face.stage === 'streak'
      ? theme.color.flame
      : face.stage === 'building'
        ? '#D8A85C'
        : tint('#7c8a70')

  const [infoOpen, setInfoOpen] = useState(false)
  const held = summary?.held ?? null
  const restores = summary?.restores ?? null

  return (
    <>
      <View style={styles.flameBlock}>
        <Flame state={face.flame} size={120} />
      </View>

      <View style={styles.countBlock}>
        <Numeral language={language} size={92} colour={countColour}>
          {face.number}
        </Numeral>
        <Kicker
          language={language}
          tracking={theme.tracking.kickerWide}
          colour={theme.color.onInkSecondary}
          style={styles.countLabel}
        >
          {face.stage === 'building' ? t('buildingTitle') : t('dayStreak')}
        </Kicker>

        {face.stage === 'building' && <Pips run={face.number} />}

        <Text
          style={[styles.message, { fontFamily: f.italic, lineHeight: lineHeightFor(language, 19) }]}
        >
          {fill(copy.msg, face.vars)}
        </Text>
        <Text
          style={[styles.sub, { fontFamily: f.ui, lineHeight: lineHeightFor(language, 12.5) }]}
        >
          {fill(copy.sub, face.vars)}
        </Text>
      </View>

      {/* A streak that can still be saved: the one thing on this screen that asks for a decision. */}
      {held && restores && (
        <View style={styles.holdCard}>
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: restoring, busy: restoring }}
            style={[styles.holdButton, (!online || restoring) && styles.holdButtonOff]}
            disabled={restoring}
            onPress={onRestore}
          >
            <ShieldIcon size={22} />
            <Text style={[styles.holdButtonText, { fontFamily: f.label }]}>
              {restoring
                ? t('restoring')
                : held.missedDays === 1
                  ? t('holdUseOne')
                  : t('holdUseMany', { cost: held.missedDays })}
            </Text>
          </Pressable>
          <Text style={[styles.holdAfter, { fontFamily: f.ui }]}>
            {t('holdAfter', { after: restores.remaining - held.missedDays, to: held.restoredTo })}
          </Text>
          {!online && (
            <UiText language={language} size={12.5} colour={theme.color.onInkSecondary}>
              {t('restoreNeedsConnection')}
            </UiText>
          )}
        </View>
      )}

      {/* The round's shields: whole, spent, or still to be earned. The maths is one tap away. */}
      {restores && restores.total > 0 && (
        <View style={styles.shieldsCard}>
          <View style={styles.shieldsHead}>
            <Kicker language={language} colour={theme.color.onInkSecondary}>
              {t('shieldTitle')}
            </Kicker>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t('shieldInfoLabel')}
              hitSlop={10}
              style={styles.info}
              onPress={() => setInfoOpen(true)}
            >
              <Text style={[styles.infoGlyph, { fontFamily: f.labelStrong }]}>i</Text>
            </Pressable>
          </View>
          {restores.unlocked && (
            <Text style={[styles.shieldsLeft, { fontFamily: f.title }]}>
              {t('shieldLeft', { left: restores.remaining, total: restores.total })}
            </Text>
          )}
          <View
            style={styles.shieldRow}
            accessible
            accessibilityLabel={
              restores.unlocked
                ? t('shieldLeft', { left: restores.remaining, total: restores.total })
                : t('shieldLocked', { total: restores.total })
            }
          >
            {Array.from({ length: restores.total }, (_, i) => (
              <ShieldIcon
                key={i}
                size={restores.total > 10 ? 26 : 32}
                state={!restores.unlocked ? 'locked' : i < restores.remaining ? 'full' : 'spent'}
              />
            ))}
          </View>
          <Text style={[styles.shieldsNote, { fontFamily: f.ui, lineHeight: lineHeightFor(language, 12.5) }]}>
            {restores.unlocked ? t('shieldCovers') : t('shieldLocked', { total: restores.total })}
          </Text>
        </View>
      )}

      {restores && (
        <ShieldInfoSheet
          visible={infoOpen}
          language={language}
          roundDays={restores.roundDays}
          total={restores.total}
          onClose={() => setInfoOpen(false)}
        />
      )}

      <View style={styles.tiles}>
        <Tile value={best} label={t('bestStreakLabel')} language={language} />
        <Tile value={totalCounted} label={t('devotionsLabel')} language={language} />
      </View>

      <View style={styles.calendarCard}>
        {today ? (
          <StreakStrip
            cells={cells}
            today={today}
            length={stripLength}
            onLength={onStripLength}
            language={language}
            onOpenDay={onOpenDay}
          />
        ) : null}
      </View>
    </>
  )
}

/** Seven pips toward the streak, the days so far lit. */
function Pips({ run }: { run: number }) {
  return (
    <View
      style={styles.pips}
      accessible
      accessibilityLabel={`${run} / ${STREAK_STARTS_AT}`}
    >
      {Array.from({ length: STREAK_STARTS_AT }, (_, i) => (
        <View key={i} style={[styles.pip, i < run && styles.pipOn]} />
      ))}
    </View>
  )
}

function Tile({ value, label, language }: { value: number; label: string; language: Language }) {
  return (
    <View style={styles.tile}>
      <Numeral language={language} size={30} colour={theme.color.onInkBright}>
        {value}
      </Numeral>
      <Kicker
        language={language}
        size={9.5}
        colour={theme.color.onInkSecondary}
        style={styles.tileLabel}
      >
        {label}
      </Kicker>
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  flameBlock: {
    height: 172,
    marginTop: 14,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },

  countBlock: { alignItems: 'center', paddingHorizontal: 20 },
  countLabel: { marginTop: 4 },
  pips: { flexDirection: 'row', gap: 8, marginTop: 12 },
  pip: { width: 14, height: 14, borderRadius: 7, backgroundColor: 'rgba(255,255,255,.14)' },
  pipOn: { backgroundColor: '#D8A85C' },
  message: {
    marginTop: 14,
    fontSize: 19,
    color: theme.color.onInkBright,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
  sub: {
    marginTop: 6,
    fontSize: 12.5,
    color: theme.color.onInkMuted,
    textAlign: 'center',
    paddingHorizontal: 24,
  },

  holdCard: {
    marginHorizontal: 20,
    marginTop: 20,
    padding: 18,
    borderRadius: theme.radius.lg,
    backgroundColor: 'rgba(246,188,69,.12)',
    borderWidth: 1,
    borderColor: 'rgba(246,188,69,.32)',
    gap: 12,
  },
  holdHead: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  holdText: { flex: 1, gap: 2 },
  holdTitle: { fontSize: 18, color: theme.color.onInkBright },
  holdBody: { fontSize: 13, color: theme.color.onInkSecondary },
  holdButton: {
    backgroundColor: theme.color.flame,
    borderRadius: theme.radius.md,
    paddingVertical: 15,
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  holdButtonOff: { opacity: 0.6 },
  holdButtonText: { fontSize: 15, color: theme.color.inkDeep },
  holdAfter: { fontSize: 12, color: theme.color.onInkMuted, textAlign: 'center' },

  shieldsCard: {
    marginHorizontal: 20,
    marginTop: 14,
    padding: 16,
    borderRadius: theme.radius.lg,
    backgroundColor: 'rgba(255,255,255,.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,.06)',
    gap: 10,
  },
  shieldsHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  info: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: theme.color.onInkSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoGlyph: { fontSize: 12, color: theme.color.onInkSecondary, lineHeight: 15 },
  shieldsLeft: { fontSize: 22, color: theme.color.onInkBright },
  shieldRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  shieldsNote: { fontSize: 12.5, color: theme.color.onInkMuted },

  tiles: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 20 },
  tile: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 14,
    paddingBottom: 12,
    borderRadius: theme.radius.md,
    backgroundColor: 'rgba(255,255,255,.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,.06)',
  },
  tileLabel: { marginTop: 3 },

  calendarCard: {
    marginHorizontal: 20,
    marginTop: 14,
    paddingTop: 16,
    paddingHorizontal: 14,
    paddingBottom: 14,
    borderRadius: theme.radius.calendar,
    backgroundColor: 'rgba(255,255,255,.06)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,.06)',
  },
}))
