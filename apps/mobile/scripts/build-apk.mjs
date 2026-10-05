/**
 * One command from source to an installable APK.
 *
 *   pnpm build:apk                 prebuild, build a release APK for arm64, copy it to builds/
 *   pnpm build:apk --no-prebuild   skip the prebuild (nothing in app.json, icons or splash changed)
 *   pnpm build:apk --all-abis      build for every ABI instead of arm64 only (much slower, larger)
 *
 * The APK lands in `apps/mobile/builds/temuagn-YYYYMMDD-HHMM-arm64.apk`. It is signed with the
 * debug key, as every earlier build was: fine for installing on a phone, not for the Play Store.
 */
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const mobile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const android = path.join(mobile, 'android')
const args = process.argv.slice(2)
const prebuild = !args.includes('--no-prebuild')
const allAbis = args.includes('--all-abis')
const isWindows = process.platform === 'win32'

function run(label, command, commandArgs, cwd) {
  console.log(`\n▶ ${label}\n  ${[command, ...commandArgs].join(' ')}\n`)
  const result = spawnSync(command, commandArgs, { cwd, stdio: 'inherit', shell: isWindows })
  if (result.status !== 0) {
    console.error(`\n✖ ${label} failed (exit ${result.status ?? 'signal'})`)
    process.exit(result.status ?? 1)
  }
}

/*
 * Windows' Gradle/Metro entry-file resolution needs a real copy of expo-router inside this
 * package's node_modules, and `pnpm install` wipes it. Recreate it only when it is missing.
 */
if (!existsSync(path.join(mobile, 'node_modules', 'expo-router'))) {
  run('Restore the local expo-router copy', 'node', ['scripts/fix-expo-router-local-copy.js'], mobile)
}

if (prebuild) {
  // No --clean: this refreshes icons, splash and manifest entries and leaves the Gradle files alone.
  run('Refresh native resources', 'npx', ['expo', 'prebuild', '--platform', 'android', '--no-install'], mobile)
}

const gradle = path.join(android, isWindows ? 'gradlew.bat' : 'gradlew')
run(
  allAbis ? 'Build release APK (all ABIs)' : 'Build release APK (arm64)',
  gradle,
  ['assembleRelease', ...(allAbis ? [] : ['-PreactNativeArchitectures=arm64-v8a']), '--console=plain'],
  android,
)

const built = path.join(android, 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk')
if (!existsSync(built)) {
  console.error(`\n✖ Gradle finished but ${built} is not there`)
  process.exit(1)
}

const now = new Date()
const pad = (n) => String(n).padStart(2, '0')
const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
const outDir = path.join(mobile, 'builds')
mkdirSync(outDir, { recursive: true })
const out = path.join(outDir, `temuagn-${stamp}-${allAbis ? 'universal' : 'arm64'}.apk`)
copyFileSync(built, out)

console.log(`\n✔ ${path.relative(process.cwd(), out)}  (${(statSync(out).size / 1048576).toFixed(1)} MB)`)
