import {
  Modal, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import type { Language } from '@abide/domain'
import { Icon, type IconName } from '../Icon'
import { fonts, theme, themedStyles, tint } from '../../lib/theme'

/**
 * A bottom sheet of choices: which folder to put a note in, which of several notes on a verse to
 * open. It is a list with an optional action under it ("New folder"), and choosing closes it.
 */
export interface SheetOption {
  key: string
  label: string
  /** A line under the label: how many notes a folder holds. */
  hint?: string
  selected?: boolean
  destructive?: boolean
  icon?: IconName
}

export function OptionSheet({
  visible,
  title,
  options,
  onSelect,
  onClose,
  language,
  footer,
}: {
  visible: boolean
  title: string
  options: SheetOption[]
  onSelect: (key: string) => void
  onClose: () => void
  language: Language
  footer?: { label: string; icon: IconName; onPress: () => void }
}) {
  const f = fonts(language)
  const { height } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const listMax = Math.round(height * 0.9) - 150 - insets.bottom

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable style={styles.scrim} onPress={onClose} accessibilityRole="none">
        <Pressable
          style={[styles.sheet, { paddingBottom: 22 + insets.bottom }]}
          onPress={() => {}}
          accessibilityRole="none"
        >
          <View style={styles.grabber} />
          <Text style={[styles.title, { fontFamily: f.title }]}>{title}</Text>

          <ScrollView
            style={{ maxHeight: listMax, flexGrow: 0 }}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {options.map((o) => (
              <Pressable
                key={o.key}
                accessibilityRole="button"
                accessibilityState={{ selected: o.selected === true }}
                style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
                onPress={() => onSelect(o.key)}
              >
                {o.icon !== undefined && (
                  <Icon
                    name={o.icon}
                    size={19}
                    colour={o.destructive ? theme.color.danger : theme.color.accent}
                  />
                )}
                <View style={styles.rowText}>
                  <Text
                    numberOfLines={2}
                    style={[
                      styles.label,
                      { fontFamily: o.selected ? f.uiMedium : f.body },
                      o.destructive && styles.destructive,
                    ]}
                  >
                    {o.label}
                  </Text>
                  {o.hint !== undefined && (
                    <Text style={[styles.hint, { fontFamily: f.label }]}>{o.hint}</Text>
                  )}
                </View>
                {o.selected === true && <Icon name="check" size={18} colour={theme.color.accent} />}
              </Pressable>
            ))}
          </ScrollView>

          {footer !== undefined && (
            <Pressable
              accessibilityRole="button"
              style={({ pressed }) => [styles.footer, pressed && styles.rowPressed]}
              onPress={footer.onPress}
            >
              <Icon name={footer.icon} size={19} colour={theme.color.accentDeep} />
              <Text style={[styles.footerText, { fontFamily: f.uiMedium }]}>{footer.label}</Text>
            </Pressable>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: tint('rgba(5,8,2,.55)'), justifyContent: 'flex-end' },
  sheet: {
    width: '100%',
    maxWidth: 768,
    alignSelf: 'center',
    backgroundColor: theme.color.bg,
    borderTopLeftRadius: theme.radius.sheet,
    borderTopRightRadius: theme.radius.sheet,
    paddingHorizontal: 20,
    paddingTop: 12,
    gap: 10,
  },
  grabber: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: theme.color.line,
  },
  title: { fontSize: 24, lineHeight: 30, color: theme.color.ink, marginTop: 4, marginBottom: 2 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 13,
    paddingHorizontal: 6,
    borderRadius: 12,
  },
  rowPressed: { backgroundColor: theme.color.panel },
  rowText: { flex: 1, minWidth: 0 },
  label: { fontSize: 16, color: theme.color.ink },
  hint: { fontSize: 12, color: theme.color.inkMuted, marginTop: 2 },
  destructive: { color: theme.color.danger },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: theme.color.tagBg,
    marginTop: 4,
  },
  footerText: { fontSize: 15, color: theme.color.accentDeep },
}))
