import { useState } from 'react'
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { useProfile } from '../lib/profile'
import { isSyncOverdue } from '../lib/sync-overdue'
import { isOnline } from '../sync/sync'
import { fonts, theme, themedStyles } from '../lib/theme'

/**
 * Asks the member to turn their data on and sync, once changes have waited several days.
 *
 * The phone keeps working without a connection, by design, but a change that has been waiting for
 * days is the only copy of it. This is the one place the app asks for something: one sentence on
 * why, one button, and an answer to the press that says what happened, including "no connection yet"
 * with what to do about it. It draws nothing when nothing has waited that long.
 */
export function SyncOverdueBanner({ style }: { style?: StyleProp<ViewStyle> }) {
  const { unsyncedDays, sync, retryStuck, language, t } = useProfile()
  const [state, setState] = useState<'idle' | 'busy' | 'offline' | 'failed' | 'done'>('idle')
  const f = fonts(language)

  const overdue = isSyncOverdue(unsyncedDays)
  // Once it has been fixed the banner says so for the rest of this visit instead of vanishing.
  if (!overdue && state !== 'done') return null

  const press = async () => {
    setState('busy')
    if (!(await isOnline())) {
      setState('offline')
      return
    }
    try {
      await retryStuck()
      await sync({ force: true })
      setState('done')
    } catch {
      setState('failed')
    }
  }

  const message =
    state === 'done'
      ? t('syncOverdueDone')
      : state === 'offline'
        ? t('syncOverdueOffline')
        : state === 'failed'
          ? t('syncOverdueFailed')
          : t('syncOverdueBody', { days: unsyncedDays })

  return (
    <View style={[styles.card, style]}>
      {state !== 'done' && (
        <Text style={[styles.title, { fontFamily: f.uiMedium }]}>{t('syncOverdueTitle')}</Text>
      )}
      <Text style={[styles.body, { fontFamily: f.body }]}>{message}</Text>
      {state !== 'done' && (
        <Pressable
          accessibilityRole="button"
          disabled={state === 'busy'}
          style={styles.button}
          onPress={() => void press()}
        >
          <Text style={[styles.buttonText, { fontFamily: f.label }]}>
            {state === 'busy' ? t('syncOverdueBusy') : t('syncOverdueAction')}
          </Text>
        </Pressable>
      )}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  card: {
    gap: 6,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.tagBg,
  },
  title: { fontSize: 14.5, color: theme.color.tagInk },
  body: { fontSize: 12.5, lineHeight: 18, color: theme.color.inkSecondary },
  button: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingVertical: 9,
    paddingHorizontal: 18,
    borderRadius: theme.radius.pillSoft,
    backgroundColor: theme.color.selected,
  },
  buttonText: { fontSize: 13, color: theme.color.accentBright },
}))
