import { useEffect, useState } from 'react'
import { useKeyboardHeight } from '../../lib/keyboard'
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View,
} from 'react-native'
import type { Language } from '@abide/domain'
import { PrimaryButton } from '../PrimaryButton'
import { translate, type StringKey } from '../../lib/i18n'
import { fonts, theme, themedStyles, tint } from '../../lib/theme'

/**
 * A small dialog that asks for one name. Android has no text prompt of its own, and the folder
 * rules (not empty, not a repeat) need to show beside the field rather than after a dismissal.
 */
export function NameDialog({
  visible,
  title,
  initial,
  confirmLabel,
  problem,
  onConfirm,
  onCancel,
  language,
}: {
  visible: boolean
  title: string
  initial: string
  confirmLabel: string
  /** Called with what is typed, to say why it will not do: 'empty', 'taken' or nothing. */
  problem: (name: string) => 'empty' | 'taken' | null
  onConfirm: (name: string) => void
  onCancel: () => void
  language: Language
}) {
  const [value, setValue] = useState(initial)
  /* A dialog in its own window is not shrunk with the app: it lifts itself above the keyboard. */
  const keyboard = useKeyboardHeight()
  const [tried, setTried] = useState(false)
  const f = fonts(language)

  useEffect(() => {
    if (visible) {
      setValue(initial)
      setTried(false)
    }
  }, [visible, initial])

  const issue = problem(value)
  const message =
    issue === 'taken'
      ? translate('folderNameTaken' satisfies StringKey, language)
      : issue === 'empty' && tried
        ? translate('folderNameEmpty' satisfies StringKey, language)
        : null

  const submit = () => {
    setTried(true)
    if (issue === null) onConfirm(value)
  }

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.centre, { paddingBottom: keyboard }]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityRole="none" />
        <View style={styles.card}>
          <Text style={[styles.title, { fontFamily: f.title }]}>{title}</Text>
          <TextInput
            style={[styles.input, { fontFamily: f.body }]}
            value={value}
            onChangeText={setValue}
            placeholder={translate('folderNamePlaceholder', language)}
            placeholderTextColor={theme.color.inkMuted}
            maxLength={60}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={submit}
          />
          {message !== null && <Text style={[styles.problem, { fontFamily: f.label }]}>{message}</Text>}
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" hitSlop={8} onPress={onCancel} style={styles.cancel}>
              <Text style={[styles.cancelText, { fontFamily: f.label }]}>{translate('cancel', language)}</Text>
            </Pressable>
            <PrimaryButton
              language={language}
              label={confirmLabel}
              arrow={false}
              glow={false}
              style={styles.confirm}
              onPress={submit}
            />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  centre: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: tint('rgba(5,8,2,.55)'),
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: theme.color.bg,
    borderRadius: theme.radius.xl,
    padding: 22,
    gap: 14,
  },
  title: { fontSize: 24, lineHeight: 30, color: theme.color.ink },
  input: {
    paddingVertical: 13,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: theme.color.field,
    color: theme.color.inputText,
    fontSize: 16,
  },
  problem: { fontSize: 12.5, color: theme.color.danger },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 16, marginTop: 4 },
  cancel: { paddingVertical: 10, paddingHorizontal: 6 },
  cancelText: { fontSize: 14, color: theme.color.accent },
  confirm: { minWidth: 120 },
}))
