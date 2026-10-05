import type { ProfileRow } from './profile'

/**
 * Web has no scheduled local notifications to speak of, so the ladder is simply absent
 * there: the same exports as `local-notifications.ts`, all of them no-ops.
 */
export const rescheduleLocalLadder = (_profile: ProfileRow): Promise<void> => Promise.resolve()
export const clearLocalLadder = (): Promise<void> => Promise.resolve()
export const invalidateLadderCache = (): Promise<void> => Promise.resolve()
export const requestLadderRefresh = (): Promise<void> => Promise.resolve()
export const onLadderRefreshRequested = (_listener: () => void): (() => void) => () => {}
