import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'
import { theme, tint } from '../lib/theme'

/**
 * A streak shield, drawn: whole and gold while it can still be used, a cracked outline once it has
 * been, and dim with a keyhole while the round has not yet given it. The three read apart by shape
 * as well as by colour, so the row of them says how many are left without a number.
 */
export type ShieldState = 'full' | 'spent' | 'locked'

const SHIELD = 'M12 1.8 L20.2 4.9 V11.2 C20.2 16.4 16.8 20.4 12 22.4 C7.2 20.4 3.8 16.4 3.8 11.2 V4.9 Z'

export function ShieldIcon({ size = 28, state = 'full' }: { size?: number; state?: ShieldState }) {
  const gold = theme.color.flame
  const dim = tint('#7c8a70')

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {state === 'full' && (
        <>
          <Defs>
            <LinearGradient id="shieldFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#FFD26A" />
              <Stop offset="1" stopColor={gold} />
            </LinearGradient>
          </Defs>
          <Path d={SHIELD} fill="url(#shieldFill)" stroke="#E8A21E" strokeWidth="1" strokeLinejoin="round" />
          {/* A glint down the left edge, and a check in the middle. */}
          <Path d="M7 6.6 V11.4 C7 14.4 8.6 16.8 10.6 18.2" stroke="#FFF3C4" strokeWidth="1.4" strokeLinecap="round" fill="none" opacity={0.85} />
          <Path d="M8.6 11.6 L11 14 L15.6 8.8" stroke="#7a4a00" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </>
      )}
      {state === 'spent' && (
        <>
          <Path d={SHIELD} fill="none" stroke={dim} strokeWidth="1.4" strokeDasharray="2.4 2.2" strokeLinejoin="round" opacity={0.7} />
          {/* The crack. */}
          <Path d="M13 4.6 L11 9.6 L14 11.6 L11.4 17.8" stroke={dim} strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" fill="none" opacity={0.7} />
        </>
      )}
      {state === 'locked' && (
        <>
          <Path d={SHIELD} fill="rgba(255,255,255,.06)" stroke={dim} strokeWidth="1.2" strokeLinejoin="round" opacity={0.8} />
          <Path d="M9.8 11.6 V10.4 A2.2 2.2 0 0 1 14.2 10.4 V11.6" stroke={dim} strokeWidth="1.4" fill="none" strokeLinecap="round" />
          <Path d="M9 11.6 H15 V16 H9 Z" fill={dim} opacity={0.8} />
        </>
      )}
    </Svg>
  )
}
