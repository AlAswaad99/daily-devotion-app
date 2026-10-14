import { useCallback, useEffect, useState } from 'react'
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native'
import type { Language } from '@abide/domain'
import {
  alarmStatus, deviceFeatures, openExactAlarmSettings, openFullScreenSettings, testAlarm,
  type AlarmStatus,
} from '../../modules/temuagn-device'
import {
  SNOOZE_CHOICES, loadAlarmSettings, saveAlarmSettings, type AlarmSettings as Settings,
  DEFAULT_ALARM,
} from '../lib/alarm-settings'
import { syncAlarm } from '../lib/device-sync'
import { translate } from '../lib/i18n'
import { fonts, theme, themedStyles } from '../lib/theme'
import { SettingsToggle } from './SettingsToggle'
import { Chip, PaperCard, UiText } from './ui'

/**
 * "Wake me with an alarm": the daily reminder as something that rings until it is dealt with.
 *
 * It rings at the start of the devotion window already chosen above, so there is nothing more to
 * set but whether, and how long a snooze lasts. Turning it on is also where the two things Android
 * wants a member to allow are explained and asked for — exact alarms, and being allowed to appear
 * over the lock screen — each on a system screen, because neither can be granted from a dialog.
 * It only exists on Android builds that have the native side; elsewhere it draws nothing.
 */
export function AlarmSettings({
  language,
  name,
  startMinute,
}: {
  language: Language
  name: string
  startMinute: number
}) {
  const [settings, setSettings] = useState<Settings>(DEFAULT_ALARM)
  const [loaded, setLoaded] = useState(false)
  const [status, setStatus] = useState<AlarmStatus | null>(null)
  const f = fonts(language)
  const t = (key: Parameters<typeof translate>[0], vars?: Record<string, string | number>) =>
    translate(key, language, vars)

  const refreshStatus = useCallback(() => setStatus(alarmStatus()), [])

  useEffect(() => {
    void loadAlarmSettings().then((s) => {
      setSettings(s)
      setLoaded(true)
    })
    refreshStatus()
    // Coming back from a system settings screen, what was granted has changed.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshStatus()
    })
    return () => sub.remove()
  }, [refreshStatus])

  // Whatever changes the alarm — the switch, the snooze, the window — re-sets it.
  useEffect(() => {
    if (!loaded) return
    void syncAlarm({ language, name, startMinute })
  }, [loaded, settings, language, name, startMinute])

  if (!deviceFeatures()) return null

  const change = (next: Settings) => {
    setSettings(next)
    void saveAlarmSettings(next)
  }

  return (
    <View style={styles.wrap}>
      <PaperCard radius={theme.radius.xl} lift="none">
        <View style={styles.row}>
          <View style={styles.rowText}>
            <UiText language={language} size={15} colour={theme.color.ink} strong>
              {t('alarmSetting')}
            </UiText>
            <UiText language={language} size={12} colour={theme.color.inkMuted} style={styles.sub}>
              {t('alarmSettingHelp')}
            </UiText>
          </View>
          <SettingsToggle
            value={settings.enabled}
            accessibilityLabel={t('alarmSetting')}
            onChange={(enabled) => change({ ...settings, enabled })}
          />
        </View>

        {settings.enabled && (
          <View style={styles.body}>
            <UiText language={language} size={12} colour={theme.color.inkMuted}>
              {t('alarmSnoozeFor')}
            </UiText>
            <View style={styles.chips}>
              {SNOOZE_CHOICES.map((minutes) => (
                <Chip
                  key={minutes}
                  small
                  label={t('alarmMinutes', { n: minutes })}
                  on={settings.snoozeMinutes === minutes}
                  language={language}
                  onPress={() => change({ ...settings, snoozeMinutes: minutes })}
                />
              ))}
            </View>

            {status !== null && !status.exact && (
              <Pressable accessibilityRole="button" style={styles.ask} onPress={openExactAlarmSettings}>
                <Text style={[styles.askTitle, { fontFamily: f.uiMedium }]}>{t('alarmAllowExact')}</Text>
                <Text style={[styles.askBody, { fontFamily: f.body }]}>{t('alarmAllowExactHelp')}</Text>
              </Pressable>
            )}
            {status !== null && !status.fullScreen && (
              <Pressable accessibilityRole="button" style={styles.ask} onPress={openFullScreenSettings}>
                <Text style={[styles.askTitle, { fontFamily: f.uiMedium }]}>{t('alarmAllowScreen')}</Text>
                <Text style={[styles.askBody, { fontFamily: f.body }]}>{t('alarmAllowScreenHelp')}</Text>
              </Pressable>
            )}
            {status !== null && !status.notifications && (
              <Text style={[styles.askBody, { fontFamily: f.body }]}>{t('alarmNeedsNotifications')}</Text>
            )}

            <Pressable accessibilityRole="button" style={styles.test} onPress={testAlarm}>
              <Text style={[styles.testText, { fontFamily: f.uiMedium }]}>{t('alarmTest')}</Text>
            </Pressable>
          </View>
        )}
      </PaperCard>
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: { marginTop: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 15,
    paddingHorizontal: 18,
  },
  rowText: { flex: 1 },
  sub: { marginTop: 3, lineHeight: 16 },
  body: { gap: 12, paddingHorizontal: 18, paddingBottom: 16 },
  chips: { flexDirection: 'row', gap: 8 },
  ask: {
    gap: 3,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.tagBg,
  },
  askTitle: { fontSize: 14, color: theme.color.tagInk },
  askBody: { fontSize: 12.5, lineHeight: 18, color: theme.color.inkSecondary },
  test: {
    alignSelf: 'flex-start',
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: theme.radius.pillSoft,
    backgroundColor: theme.color.selected,
  },
  testText: { fontSize: 13, color: theme.color.accentBright },
}))
