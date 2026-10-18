/**
 * One command from source to an installable APK.
 *
 *   pnpm build:apk                 prebuild, build a release APK for arm64, copy it to builds/
 *   pnpm build:apk --no-prebuild   skip the prebuild (nothing in app.json, icons or splash changed)
 *   pnpm build:apk --all-abis      build for every ABI instead of arm64 only (much slower, larger)
 *   pnpm build:apk --dev-tools     include the developer tools (hidden tap on the version in Settings:
 *                                  Streak lab, logs, diagnostics). The file is named ...-devtools.apk.
 *                                  Without the flag the tools are not in the app at all.
 *
 * The APK lands in `apps/mobile/builds/temuagn-YYYYMMDD-HHMM-arm64.apk`. It is signed with the
 * debug key, as every earlier build was: fine for installing on a phone, not for the Play Store.
 */
import { spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const mobile = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const android = path.join(mobile, 'android')
const args = process.argv.slice(2)
const prebuild = !args.includes('--no-prebuild')
const allAbis = args.includes('--all-abis')
const devTools = args.includes('--dev-tools')
const isWindows = process.platform === 'win32'

function run(label, command, commandArgs, cwd) {
  console.log(`\n▶ ${label}\n  ${[command, ...commandArgs].join(' ')}\n`)
  const result = spawnSync(command, commandArgs, {
    cwd,
    stdio: 'inherit',
    shell: isWindows,
    // Metro bakes EXPO_PUBLIC_* into the JavaScript bundle, so this is what decides whether the
    // developer tools are in the app. It overrides anything in .env.
    env: { ...process.env, EXPO_PUBLIC_DEV_TOOLS: devTools ? '1' : '0' },
  })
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

/*
 * Gradle decides whether to re-bundle the JavaScript from its inputs, and an environment variable is
 * not one of them. So when the developer-tools switch differs from the last build's, the previous
 * bundle is removed and Gradle has no choice but to make a new one.
 */
const marker = path.join(android, '.devtools-build')
const last = existsSync(marker) ? readFileSync(marker, 'utf8').trim() : null
if (last !== (devTools ? '1' : '0')) {
  for (const dir of ['assets', 'res']) {
    rmSync(path.join(android, 'app', 'build', 'generated', dir, 'createBundleReleaseJsAndAssets'), {
      recursive: true,
      force: true,
    })
  }
  console.log(`
↻ The developer tools are ${devTools ? 'on' : 'off'} (were ${last === '1' ? 'on' : last === '0' ? 'off' : 'unknown'}): re-bundling the JavaScript`)
}
writeFileSync(marker, devTools ? '1' : '0')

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
const out = path.join(outDir, `elfegn-${stamp}-${allAbis ? 'universal' : 'arm64'}${devTools ? '-devtools' : ''}.apk`)
copyFileSync(built, out)

console.log(`\n✔ ${path.relative(process.cwd(), out)}  (${(statSync(out).size / 1048576).toFixed(1)} MB)`)
