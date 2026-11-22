import { Platform } from 'react-native'
import * as Clipboard from 'expo-clipboard'
import { File, Paths } from 'expo-file-system'
import * as Sharing from 'expo-sharing'
import { log } from '../lib/log'
import { activeSimulations, getSimulation } from './simulation'
import { clock, deviceLines, hasPreviousRun, readRun } from './log-buffer'

/**
 * Sends the app's log out of the phone as a text file, through the phone's own share sheet (Telegram,
 * email, Drive, whatever the person has).
 *
 * The file starts with who and what it came from, then holds every line of the run from the first.
 * `which` picks this run or the one before it: after a crash or a force-close, the run that went wrong
 * is the previous one.
 */
export type ShareOutcome = 'shared' | 'copied' | 'empty' | 'failed'

export async function shareLogs(
  which: 'current' | 'previous' = 'current',
  facts: ReadonlyArray<readonly [string, string]> = [],
): Promise<ShareOutcome> {
  try {
    const body = await readRun(which)
    if (body.trim() === '') return 'empty'

    const simulated = activeSimulations(getSimulation())
    const header = [
      `Elfegn log · ${which === 'current' ? 'this run' : 'the run before this one'} · shared ${clock(Date.now())}`,
      '',
      ...deviceLines(),
      // The hub's facts, less what the lines above already say.
      ...facts.filter(([k]) => !['app', 'platform', 'simulating'].includes(k)).map(([k, v]) => `${k}: ${v}`),
      `simulations: ${simulated.length > 0 ? simulated.join(', ') : 'none'}`,
      '',
      '='.repeat(72),
      '',
    ].join('\n')
    const text = `${header}${body}`
    log.info('dev', `sharing the ${which} log`, { characters: text.length })

    // The web has no files to share: the text goes to the clipboard.
    if (Platform.OS === 'web' || !(await Sharing.isAvailableAsync())) {
      await Clipboard.setStringAsync(text)
      return 'copied'
    }

    const digits = clock(Date.now()).replace(/\D/g, '')
    const stamp = `${digits.slice(0, 8)}-${digits.slice(8, 14)}`
    const file = new File(Paths.cache, `elfegn-log-${which}-${stamp}.txt`)
    if (file.exists) file.delete()
    file.create()
    file.write(text)
    await Sharing.shareAsync(file.uri, { mimeType: 'text/plain', dialogTitle: 'Share the Elfegn log', UTI: 'public.plain-text' })
    return 'shared'
  } catch (error) {
    log.error('dev', 'could not share the log', error)
    return 'failed'
  }
}

export { hasPreviousRun }
