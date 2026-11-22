/**
 * Whether anything may be sent to the server as the member.
 *
 * Closed while the sign-in is lapsed (see `lapsed-session.ts`): there is no one to send as, and a
 * request made anyway is answered with a refusal, which the sync would count against the queued
 * changes until it gave up on them. While it is closed every change just waits, on the phone, and
 * goes when the member has signed in again.
 */
let blocked = false

export function setSendingBlocked(next: boolean): void {
  blocked = next
}

export const sendingBlocked = (): boolean => blocked
