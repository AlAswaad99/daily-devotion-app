import { useState } from 'react'
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native'
import { useProfile } from '../lib/profile'
import { fonts, theme, themedStyles } from '../lib/theme'

/**
 * What the phone still owes the server, said quietly.
 *
 * Two states and no more: work that is waiting for a connection (nothing for the member to do),
 * and work that has stopped being sent (one button to try again). Neither is an error, and the
 * words always say the work is safe on this phone. Nothing is drawn when there is nothing to say.
 */
export function SyncNotice({
  tone,
  style,
}: {
  /** `ink` on the dark Today screen, `paper` on the cream screens. */
  tone: 'ink' | 'paper'
  style?: StyleProp<ViewStyle>
}) {
  const { queued, stuck, retryStuck, language, t } = useProfile()
  const [busy, setBusy] = useState(false)
  const f = fonts(language)
  const dim = tone === 'ink' ? theme.color.onInkDim : theme.color.inkMuted
  const action = tone === 'ink' ? theme.color.accentBright : theme.color.accent

  if (queued === 0 && stuck === 0) return null

  return (
    <View style={[styles.wrap, style]}>
      {stuck > 0 && (
        <>
          <Text style={[styles.line, { fontFamily: f.ui, color: dim }]}>
            {t(stuck === 1 ? 'syncStuckOne' : 'syncStuckMany', { count: stuck })}
          </Text>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            hitSlop={8}
            onPress={() => {
              setBusy(true)
              void retryStuck().finally(() => setBusy(false))
            }}
          >
            <Text style={[styles.action, { fontFamily: f.label, color: action }]}>{t('retry')}</Text>
          </Pressable>
        </>
      )}
      {queued > 0 && (
        <Text style={[styles.line, { fontFamily: f.ui, color: dim }]}>
          {t('waitingToSync', { count: queued })}
        </Text>
      )}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: { alignItems: 'center', gap: 4 },
  line: { textAlign: 'center', fontSize: 11.5 },
  action: { fontSize: 13, paddingVertical: 4 },
}))
