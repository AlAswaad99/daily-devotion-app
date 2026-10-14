/**
 * A stable index into a list of n, seeded on a string.
 *
 * The prototype picks `Math.random()` once per mount, which in React Native would mean a different
 * greeting every time the tab is focused. Seeding on the ministry date gives the same variety
 * across days with none of the flicker within one.
 */
export function seededIndex(seed: string, n: number): number {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return Math.abs(hash) % n
}
