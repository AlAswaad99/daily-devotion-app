import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { useNotificationAccess } from '../lib/notification-access'
import { useProfile } from '../lib/profile'
import { fonts, theme, themedStyles } from '../lib/theme'

/**
 * Says so when the phone will not deliver reminders the member has switched on.
 *
 * The same shape as the alarm's permission asks: what is wrong, what it costs, and one button
 * that goes to the right place. Nothing is drawn when reminders are off, when permission is
 * granted, or when it is not yet known.
 */
export function ReminderAccessNotice({
  enabled,
  variant,
  style,
}: {
  /** The member wants reminders; with them off there is nothing to warn about. */
  enabled: boolean
  /** `card` on Settings, `line` on the dark Today screen. */
  variant: 'card' | 'line'
  style?: StyleProp<ViewStyle>
}) {
  const { access, fix } = useNotificationAccess()
  const { language, t } = useProfile()
  const f = fonts(language)

  if (!enabled || (access !== 'denied' && access !== 'undetermined')) return null

  const ask = access === 'undetermined'
  const title = t(ask ? 'remindersAskTitle' : 'remindersBlockedTitle')
  const body = t(ask ? 'remindersAskBody' : 'remindersBlockedBody')
  const action = t(ask ? 'remindersAskAction' : 'remindersBlockedAction')

  if (variant === 'line') {
    return (
      <Pressable accessibilityRole="button" onPress={() => void fix()} style={[styles.line, style]}>
        <Text style={[styles.lineText, { fontFamily: f.ui }]}>
          {title} · <Text style={[styles.lineAction, { fontFamily: f.label }]}>{action}</Text>
        </Text>
      </Pressable>
    )
  }

  return (
    <Pressable accessibilityRole="button" onPress={() => void fix()} style={[styles.ask, style]}>
      <View style={styles.askText}>
        <Text style={[styles.askTitle, { fontFamily: f.uiMedium }]}>{title}</Text>
        <Text style={[styles.askBody, { fontFamily: f.body }]}>{body}</Text>
        <Text style={[styles.askAction, { fontFamily: f.label }]}>{action}</Text>
      </View>
    </Pressable>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  ask: {
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: theme.radius.md,
    backgroundColor: theme.color.tagBg,
  },
  askText: { gap: 3 },
  askTitle: { fontSize: 14, color: theme.color.tagInk },
  askBody: { fontSize: 12.5, lineHeight: 18, color: theme.color.inkSecondary },
  askAction: { marginTop: 4, fontSize: 13, color: theme.color.accent },
  line: { alignItems: 'center', paddingVertical: 4 },
  lineText: { textAlign: 'center', fontSize: 11.5, color: theme.color.onInkDim },
  lineAction: { fontSize: 12.5, color: theme.color.accentBright },
}))
