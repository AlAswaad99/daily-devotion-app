import { useEffect } from 'react'
import { AppState } from 'react-native'
import * as focus from '../../modules/temuagn-focus'
import { alert } from '../lib/alert'
import { log } from '../lib/log'
import { useProfile } from '../lib/profile'
import { translate } from '../lib/i18n'

/**
 * Puts Do Not Disturb back whenever the app comes to the front, wherever the member lands.
 *
 * A prayer session that was killed with nobody left to end it — a force-stop, a flat battery, a
 * power manager that kills without a callback — can leave the phone silent. The service and its
 * alarm are the first two layers; this is the third, and it used to run only when the Focus tab
 * was opened, so a member who never went back there waited on the alarm alone. When it does
 * have to act the member is told, because someone who missed calls is owed the reason.
 *
 * Renders nothing. The native side leaves a session that is genuinely running untouched.
 */
export function FocusGuard() {
  const { language } = useProfile()

  useEffect(() => {
    const repair = () => {
      if (focus.repair()) {
        log.info('focus', 'restored Do Not Disturb left on by an earlier session')
        alert(translate('focusRestoredTitle', language), translate('focusRestored', language))
      } else if (focus.couldNotRestore()) {
        // Access was taken away mid-session, so the phone is still silent and only the member can fix it.
        log.info('focus', 'Do Not Disturb left on and access is gone; asking the member to turn it off')
        alert(translate('focusStuckTitle', language), translate('focusStuckBody', language))
      }
    }
    repair()
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') repair()
    })
    return () => sub.remove()
  }, [language])

  return null
}
