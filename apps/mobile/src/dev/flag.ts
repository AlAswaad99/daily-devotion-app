/**
 * Whether this build carries the developer tools at all.
 *
 * It is a build-time switch — `EXPO_PUBLIC_DEV_TOOLS=1`, or `pnpm build:apk --dev-tools` — and
 * Metro replaces it with a constant. Everything under `src/dev/` is only ever reached through
 * `process.env.EXPO_PUBLIC_DEV_TOOLS === '1' ? require(...) : null`, so in a build without it the
 * code is not merely hidden, it is not in the bundle. That test is deliberately written out at each
 * of the five places that use it — `app/_layout.tsx`, `app/settings.tsx` and the three routes in
 * `app/dev/` — rather than imported from here: Metro folds a constant condition only when it can see
 * the whole test in the file, and an imported `DEV_TOOLS` is invisible to it. This constant is for
 * code inside `src/dev/` itself, which is already known to be present.
 *
 * Keep this file free of imports.
 */
export const DEV_TOOLS: boolean = process.env.EXPO_PUBLIC_DEV_TOOLS === '1'
