import { Pressable, StyleSheet, Text, View } from 'react-native'
import { toEthiopic, type Language } from '@abide/domain'
import { translate } from '../lib/i18n'
import { lastDays, weekdayOf, STRIP_LENGTHS, type StripLength } from '../lib/streak-days'
import { fonts, theme, themedStyles, tint } from '../lib/theme'
import { CellFace, WEEKDAY_HEADS, numberColour, type CalendarCell } from './StreakCalendar'

/**
 * The last few days at a glance: seven by default, three if that is all someone wants to look at,
 * thirty for the month behind them.
 *
 * The question is usually "did I keep it this week?", so the streak screen leads with a short row,
 * and the thirty-day grid is one tap away on the same switch. Every day is drawn the same way — a
 * face on a disc, a smile for a day kept and a frown for one missed, large enough to tell apart at
 * a glance — so there is one vocabulary for a day that was read, restored, read late or missed.
 */
export function StreakStrip({
  cells,
  today,
  length,
  onLength,
  language,
  onOpenDay,
}: {
  cells: Map<string, CalendarCell>
  today: string
  length: StripLength
  onLength: (next: StripLength) => void
  language: Language
  onOpenDay: (id: string) => void
}) {
  const f = fonts(language)
  const days = lastDays(today, length)
  /* Thirty days is a grid of six across, five down; three and seven are one row. */
  const month = length === 30
  const rows = month ? Array.from({ length: 5 }, (_, i) => days.slice(i * 6, i * 6 + 6)) : [days]
  const face = length === 3 ? 34 : length === 7 ? 26 : 22

  return (
    <View>
      <View style={styles.header}>
        <Text style={[styles.title, { fontFamily: f.labelStrong }]}>{translate('streakRecent', language)}</Text>
        <View style={styles.toggle} accessibilityRole="tablist">
          {STRIP_LENGTHS.map((n) => {
            const on = n === length
            return (
              <Pressable
                key={n}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[styles.toggleOption, on && styles.toggleOn]}
                onPress={() => onLength(n)}
              >
                <Text style={[styles.toggleText, { fontFamily: f.label }, on && styles.toggleTextOn]}>
                  {translate(n === 3 ? 'streakLast3' : n === 7 ? 'streakLast7' : 'streakLast30', language)}
                </Text>
              </Pressable>
            )
          })}
        </View>
      </View>

      <View style={styles.rows}>
        {rows.map((row, r) => (
          <View key={r} style={styles.row}>
            {row.map((iso) => {
              const entry = cells.get(iso)
              const state = entry?.state
              const isToday = iso === today
              const open = entry !== undefined && state !== 'future' && state !== 'preJoin'
              return (
                <Pressable
                  key={iso}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: !open }}
                  disabled={!open}
                  onPress={() => entry && onOpenDay(entry.id)}
                  style={[styles.cell, month && styles.cellMonth, isToday && styles.cellToday]}
                >
                  {!month && (
                    <Text style={[styles.weekday, { fontFamily: f.labelStrong }]}>
                      {WEEKDAY_HEADS[language][weekdayOf(iso)]}
                    </Text>
                  )}
                  <Text
                    style={[
                      { fontFamily: f.labelStrong, fontSize: length === 3 ? 16 : month ? 12 : 13.5 },
                      { color: numberColour(state, isToday) },
                    ]}
                  >
                    {toEthiopic(iso).day}
                  </Text>
                  <CellFace state={state} size={face} />
                </Pressable>
              )
            })}
          </View>
        ))}
      </View>
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.space(1.5),
  },
  title: {
    fontSize: 11.5,
    letterSpacing: theme.tracking.kicker,
    color: theme.color.onInk,
    textTransform: 'uppercase',
  },
  toggle: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,.08)',
    borderRadius: theme.radius.pill,
    padding: 3,
  },
  toggleOption: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: theme.radius.pill },
  toggleOn: { backgroundColor: theme.color.accentBright },
  toggleText: { fontSize: 11.5, color: theme.color.onInkSecondary },
  toggleTextOn: { color: theme.color.inkDeep },

  rows: { gap: 6 },
  row: { flexDirection: 'row', gap: 6 },
  cell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    gap: 4,
    backgroundColor: 'rgba(255,255,255,.04)',
  },
  cellMonth: { paddingVertical: 7, gap: 2 },
  cellToday: {
    backgroundColor: tint('rgba(169,200,106,.16)'),
    borderWidth: 1.5,
    borderColor: theme.color.accentBright,
  },
  weekday: { fontSize: 9, letterSpacing: 1, color: theme.color.onInkDim },
}))
