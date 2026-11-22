import type { Simulation } from '../dev/simulation'

/**
 * The app's one view of the developer tools' simulations.
 *
 * Everything else asks here, so nothing outside `src/dev/` has to know whether the tools are in the
 * build. They are in a build made with `EXPO_PUBLIC_DEV_TOOLS=1` and in no other: the test is written
 * out below, where Metro can see it, so in any other build the `require` is dropped and every export
 * is the plain, unsimulated answer. The type import is erased and brings nothing with it.
 */
type Dev = typeof import('../dev/simulation')
const dev: Dev | null = process.env.EXPO_PUBLIC_DEV_TOOLS === '1' ? require('../dev/simulation') : null

/** Whether the phone is to be treated as having no connection at all. */
export const simulatedOffline = (): boolean => dev?.getSimulation().network === 'offline'

/** The `fetch` for the Supabase client: the developer tools' logging one, or nothing (the real one). */
export const toolsFetch: typeof fetch | undefined = dev ? (dev.simulatedFetch as typeof fetch) : undefined

/** The simulation in force, re-reading as it changes; null when the tools are not in this build. */
export const useSimulated: () => Simulation | null = dev ? dev.useSimulation : () => null
