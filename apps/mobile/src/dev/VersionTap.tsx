import { useRef } from 'react'
import { Pressable, StyleSheet } from 'react-native'
import { useRouter } from 'expo-router'
import type { Language } from '@abide/domain'
import { UiText } from '../components/ui'
import { alert } from '../lib/alert'
import { theme } from '../lib/theme'
import { createTapCounter } from './tap-counter'
import { setUnlocked, useUnlocked } from './unlock'

/**
 * The version line in Settings, in a build with the developer tools: seven taps unlock them, and
 * once unlocked a tap opens them. Nothing about it looks different until then.
 */
export function VersionTap({ label, language }: { label: string; language: Language }) {
  const router = useRouter()
  const unlocked = useUnlocked()
  const counter = useRef(createTapCounter(7, 2000)).current

  const onPress = () => {
    if (unlocked) return router.push('/dev')
    // The last two taps tell the member what is about to happen, the way Android does.
    const left = counter.tap(Date.now())
    if (left === 0) {
      void setUnlocked(true)
      alert('Developer tools', 'Unlocked on this phone. Tap the version again to open them.')
    }
  }

  return (
    <Pressable accessibilityRole="text" onPress={onPress} style={styles.hit} hitSlop={8}>
      <UiText language={language} size={11} colour={theme.color.footnote}>
        {label}
      </UiText>
    </Pressable>
  )
}

const styles = StyleSheet.create({ hit: { paddingVertical: 6, paddingHorizontal: 12 } })
