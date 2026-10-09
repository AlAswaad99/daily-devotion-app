import { useState } from 'react'
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { BlurView } from 'expo-blur'
import { LinearGradient } from 'expo-linear-gradient'
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg'
import { theme, themedStyles, tint } from '../lib/theme'
import { useScheme } from '../lib/theme-provider'

/**
 * A pane of frosted glass.
 *
 * Glass only reads as glass when there is something behind it to bend, and the paper
 * ground is flat. So the card brings its own: two soft pools of colour, lime and amber,
 * laid down first and blurred by the pane above them. Over those go a translucent tint
 * (white on paper, olive on ink), a bright sheen across the top and a hairline edge —
 * the three things that make a surface look lit from above rather than merely see-through.
 *
 * The tint is painted as a plain fill rather than through `BlurView`'s own `tint`, which
 * the two platforms interpret differently; the same reason the bottom nav does it. Android
 * gets a lower blur radius because its blur is the costlier one.
 */
export function GlassCard({
  children,
  style,
  radius = theme.radius.calendar,
}: {
  children: React.ReactNode
  style?: StyleProp<ViewStyle>
  radius?: number
}) {
  const { scheme } = useScheme()
  const dark = scheme === 'dark'
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)

  return (
    <View
      style={[styles.shell, { borderRadius: radius }, style]}
      onLayout={(e) => setSize(e.nativeEvent.layout)}
    >
      {/*
        * Sized from a measured layout, not percentages: an SVG inside a box whose height
        * comes from its own content lays itself out at nothing, as the old key-verse card
        * found. Until the first pass there are simply no pools, and the tint carries it.
        */}
      {size !== null && (
        <Svg width={size.width} height={size.height} style={StyleSheet.absoluteFill} pointerEvents="none">
          <Defs>
            <RadialGradient id="poolLime" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor={tint('#A9C86A')} stopOpacity={dark ? 0.55 : 0.7} />
              <Stop offset="1" stopColor={tint('#A9C86A')} stopOpacity="0" />
            </RadialGradient>
            <RadialGradient id="poolAmber" cx="50%" cy="50%" r="50%">
              <Stop offset="0" stopColor="#F6BC45" stopOpacity={dark ? 0.4 : 0.55} />
              <Stop offset="1" stopColor="#F6BC45" stopOpacity="0" />
            </RadialGradient>
          </Defs>
          <Circle cx={size.width * 0.12} cy={size.height * 0.08} r={size.width * 0.5} fill="url(#poolLime)" />
          <Circle cx={size.width * 0.92} cy={size.height * 0.95} r={size.width * 0.46} fill="url(#poolAmber)" />
        </Svg>
      )}

      <BlurView
        intensity={Platform.OS === 'ios' ? 55 : 32}
        tint={dark ? 'dark' : 'light'}
        style={StyleSheet.absoluteFill}
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          { backgroundColor: dark ? tint('rgba(24,31,15,.46)') : 'rgba(255,255,255,.32)' },
        ]}
        pointerEvents="none"
      />
      <LinearGradient
        colors={dark ? ['rgba(255,255,255,.16)', 'rgba(255,255,255,0)'] : ['rgba(255,255,255,.7)', 'rgba(255,255,255,0)']}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={styles.sheen}
        pointerEvents="none"
      />
      <View
        style={[
          StyleSheet.absoluteFill,
          styles.edge,
          { borderRadius: radius, borderColor: dark ? 'rgba(255,255,255,.16)' : 'rgba(255,255,255,.85)' },
        ]}
        pointerEvents="none"
      />

      <View style={styles.content}>{children}</View>
    </View>
  )
}

const styles = themedStyles(() => StyleSheet.create({
  shell: {
    overflow: 'hidden',
    backgroundColor: theme.color.surface,
    ...theme.shadow.card,
  },
  sheen: { position: 'absolute', top: 0, left: 0, right: 0, height: '45%' },
  edge: { borderWidth: 1 },
  content: { padding: 20 },
}))
