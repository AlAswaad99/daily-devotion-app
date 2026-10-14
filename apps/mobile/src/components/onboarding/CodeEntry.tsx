import { useCallback, useEffect, useRef, useState } from 'react'
import { AppState, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import type { Language } from '@abide/domain'
import { extractCode } from '../../lib/code-paste'
import { translate } from '../../lib/i18n'
import { RiseFade } from '../ui'
import { fonts, theme, themedStyles, tint } from '../../lib/theme'

export const CODE_LENGTH = 6

/**
 * Six character boxes over one real input.
 *
 * There is no six-field version of this: separate inputs mean managing focus on every
 * keystroke and on backspace, and they defeat SMS autofill and paste. So the boxes are
 * decoration drawn over a single transparent `TextInput` that holds the whole value,
 * and tapping anywhere focuses it.
 */
export function CodeEntry({
  value,
  onChange,
  language,
  numeric = false,
}: {
  value: string
  onChange: (next: string) => void
  language: Language
  /** An OTP is digits only — no case to normalise, no letters to reject. */
  numeric?: boolean
}) {
  const input = useRef<TextInput>(null)
  const [focused, setFocused] = useState(false)
  /** A code found on the clipboard, offered as a chip; and whether a tap found nothing to paste. */
  const [offered, setOffered] = useState<string | null>(null)
  const [nothing, setNothing] = useState(false)
  const f = fonts(language)
  const complete = value.length === CODE_LENGTH

  /*
   * Join codes are upper-case alphanumeric; an OTP is digits only. Normalising on
   * the way in rather than validating on the way out means someone typing lower
   * case or pasting a code with a stray space never sees an error for something
   * we could simply accept.
   */
  const handle = (next: string) =>
    onChange(
      numeric
        ? next.replace(/[^0-9]/g, '').slice(0, CODE_LENGTH)
        : next.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH),
    )

  /*
   * The code arrives in another app, so it is usually sitting on the clipboard when this screen
   * opens or is returned to. Looking is limited to those two moments — on opening and on coming
   * back to the app — because reading the clipboard is something iPhones and recent Androids tell
   * the person about, and doing it on every keystroke would be a nuisance and a worry.
   */
  const lookForCode = useCallback(async () => {
    try {
      if (!(await Clipboard.hasStringAsync())) {
        setOffered(null)
        return
      }
      setOffered(extractCode(await Clipboard.getStringAsync(), numeric))
    } catch {
      // No clipboard access (a browser that refuses, a denied prompt): the Paste button still works.
    }
  }, [numeric])

  useEffect(() => {
    void lookForCode()
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void lookForCode()
    })
    return () => subscription.remove()
  }, [lookForCode])

  /** The member asked: read the clipboard now, and say so if there is no code on it. */
  const pasteNow = useCallback(async () => {
    try {
      const code = extractCode(await Clipboard.getStringAsync(), numeric)
      if (code) {
        setNothing(false)
        onChange(code)
        return
      }
    } catch {
      // Falls through to the "nothing to paste" note.
    }
    setNothing(true)
  }, [numeric, onChange])

  return (
    <View style={styles.wrap}>
      <Pressable
        accessibilityRole="none"
        style={styles.boxes}
        onPress={() => input.current?.focus()}
      >
        {Array.from({ length: CODE_LENGTH }).map((_, index) => {
          const char = value[index]
          /*
           * The caret box is the first empty one — or the last box once the code is
           * full, so the highlight does not vanish on the final keystroke.
           */
          /*
           * The design highlights the box the next character will land in whether or not
           * the field has focus — on a fresh screen that is the only thing telling a
           * member where to start typing.
           */
          const active = !complete && index === value.length
          return (
            <View
              key={index}
              style={[
                styles.box,
                char !== undefined && styles.boxFilled,
                complete && styles.boxComplete,
                active && styles.boxActive,
              ]}
            >
              <Text style={[styles.char, { fontFamily: f.numeric }]}>{char ?? ''}</Text>
            </View>
          )
        })}
      </Pressable>

      <TextInput
        ref={input}
        value={value}
        onChangeText={handle}
        maxLength={CODE_LENGTH}
        autoCapitalize={numeric ? 'none' : 'characters'}
        autoCorrect={false}
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        keyboardType={
          numeric ? 'number-pad' : Platform.OS === 'ios' ? 'ascii-capable' : 'visible-password'
        }
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        // Spoken as one field, because that is what it is.
        accessibilityLabel={translate(numeric ? 'enterOtpTitle' : 'joinTitle', language)}
        style={styles.hiddenInput}
        /* caretHidden, not opacity 0: the boxes draw their own caret highlight. */
        caretHidden
      />

      {!complete && (
        <View style={styles.pasteRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={translate('pasteFromClipboard', language)}
            style={styles.pasteChip}
            onPress={() => {
              if (offered) {
                setNothing(false)
                onChange(offered)
              } else {
                void pasteNow()
              }
            }}
          >
            <Text style={[styles.pasteText, { fontFamily: f.label }]}>
              {offered
                ? translate('pasteCode', language, { code: offered })
                : translate('pasteFromClipboard', language)}
            </Text>
          </Pressable>
          {nothing && (
            <Text style={[styles.pasteNote, { fontFamily: f.uiMedium }]}>
              {translate('pasteNothingFound', language)}
            </Text>
          )}
        </View>
      )}

      {!numeric && (
        <Text style={[styles.hint, { fontFamily: f.uiMedium }]}>
          {translate('codeHint', language)}
        </Text>
      )}

      {complete && (
        <RiseFade style={styles.accepted}>
          <View style={styles.tick}>
            <Text style={styles.tickMark}>✓</Text>
          </View>
          <Text style={[styles.acceptedText, { fontFamily: f.label }]}>
            {translate('codeComplete', language)}
          </Text>
        </RiseFade>
      )}
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  wrap: { marginTop: 30 },
  pasteRow: { marginTop: 14, alignItems: 'center', gap: 8 },
  pasteChip: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: theme.radius.pill,
    borderWidth: 1.5,
    borderColor: theme.color.accent,
    backgroundColor: theme.color.surface,
  },
  pasteText: { fontSize: 13, color: theme.color.accentDeep },
  pasteNote: { fontSize: 12, color: theme.color.inkMuted },
  boxes: { flexDirection: 'row', gap: 8 },
  box: {
    flex: 1,
    height: 58,
    borderRadius: theme.radius.code,
    backgroundColor: theme.color.surface,
    borderWidth: 1.5,
    borderColor: theme.color.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxActive: {
    borderColor: theme.color.accent,
    /* The design's 3px ring, as the only outward glow RN gives without another view. */
    shadowColor: theme.color.accentMid,
    shadowOpacity: 0.35,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 0 },
    elevation: 3,
  },
  /* A typed box that is not yet the whole code: darker than empty, quieter than done. */
  boxFilled: { borderColor: tint('#b9c49a') },
  boxComplete: { borderColor: theme.color.accentMid },
  char: { fontSize: 26, color: theme.color.ink },

  /*
   * Sits exactly over the boxes and is invisible but focusable. Zero opacity rather
   * than `display: none`, which would take it out of the tree and stop it taking input.
   */
  hiddenInput: {
    ...StyleSheet.absoluteFillObject,
    bottom: undefined,
    height: 58,
    opacity: 0,
    color: 'transparent',
  },

  hint: {
    marginTop: 10,
    paddingLeft: 4,
    fontSize: 11.5,
    color: theme.color.inkFaint,
  },

  accepted: {
    marginTop: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: tint('rgba(94,126,51,.1)'),
  },
  tick: {
    width: 28,
    height: 28,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: theme.color.accentMid,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tickMark: { fontSize: 15, color: theme.color.inkDeep, lineHeight: 18 },
  acceptedText: { fontSize: 14, color: theme.color.accentDeep },
}))
