import type { ComponentType } from 'react'
import { Redirect } from 'expo-router'

/**
 * A route for the situation simulator. In a build without the developer tools the condition below is a
 * constant false, the require is dropped from the bundle, and this is only a redirect home.
 *
 * The condition is written out in full, not imported from `src/dev/flag.ts`: Metro can only remove
 * a branch whose test it can see in the same file.
 */
const Screen: ComponentType | null =
  process.env.EXPO_PUBLIC_DEV_TOOLS === '1' ? require('../../src/dev/Simulator').default : null

export default function DevRoute() {
  return Screen ? <Screen /> : <Redirect href="/" />
}
