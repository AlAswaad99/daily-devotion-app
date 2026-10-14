import { Pressable, StyleSheet, Text, View } from 'react-native'
import { toEthiopic, type Language } from '@abide/domain'
import { translate } from '../lib/i18n'
import { lastDays, weekdayOf, STRIP_LENGTHS, type StripLength } from '../lib/streak-days'
import { fonts, theme, themedStyles, tint } from '../lib/theme'
import { CellFace, WEEKDAY_HEADS, numberColour, type CalendarCell } from './StreakCalendar'

/**
 * The last few days at a glance: seven by default, three if that is all someone wants to look at.
 *
 * The month grid is a lot to read for a question that is usually "did I keep it this week?", so the
 * streak screen leads with this and keeps the month one tap away. Each day is drawn exactly as the
 * month draws it — the same faces, the same number colours — so there is one vocabulary for a day
 * that was read, repaired, backfilled or missed.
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
                  {translate(n === 3 ? 'streakLast3' : 'streakLast7', language)}
                </Text>
              </Pressable>
            )
          })}
        </View>
      </View>

      <View style={styles.row}>
        {days.map((iso) => {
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
              style={[styles.cell, isToday && styles.cellToday]}
            >
              <Text style={[styles.weekday, { fontFamily: f.labelStrong }]}>
                {WEEKDAY_HEADS[language][weekdayOf(iso)]}
              </Text>
              <Text style={[styles.day, { fontFamily: f.labelStrong, color: numberColour(state, isToday) }]}>
                {toEthiopic(iso).day}
              </Text>
              <CellFace state={state} />
            </Pressable>
          )
        })}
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

  row: { flexDirection: 'row', gap: 6 },
  cell: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    gap: 3,
    backgroundColor: 'rgba(255,255,255,.04)',
  },
  cellToday: {
    backgroundColor: tint('rgba(169,200,106,.16)'),
    borderWidth: 1.5,
    borderColor: theme.color.accentBright,
  },
  weekday: { fontSize: 9, letterSpacing: 1, color: theme.color.onInkDim },
  day: { fontSize: 13 },
}))
