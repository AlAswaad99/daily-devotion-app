/**
 * Deliver the alerts that tell leaders something needs them: a new member joined, or the schedule is
 * about to run out.
 *
 * The database decides what to say and to whom (`due_leader_alerts` returns each waiting alert with the
 * Telegram chats of the ministry's leaders, and `queue_schedule_alerts` / the new-member trigger put
 * the alerts there). This function is only the hop that reaches Telegram, because the bot token cannot
 * live in the database.
 *
 * It is invoked by pg_cron every ten minutes (see the leader alerts migration) and is safe to call at
 * any time: an alert is retired the moment it has been tried, so overlapping runs cannot send one twice.
 *
 * Needs the bot token the other Telegram functions already use:
 *   supabase secrets set TELEGRAM_BOT_TOKEN="..."
 */
// @ts-nocheck -- Deno runtime; the repo's tsconfig targets the Node/React workspaces.

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
const SERVICE_ROLE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const BOT_TOKEN = Deno.env.get('TELEGRAM_BOT_TOKEN')

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const rpc = async (fn: string, body: Record<string, unknown> = {}) => {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_ROLE!,
      authorization: `Bearer ${SERVICE_ROLE}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify(body),
  })
  const text = await response.text()
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

Deno.serve(async () => {
  if (!BOT_TOKEN) return json({ error: 'TELEGRAM_BOT_TOKEN is not set' }, 500)

  const due = await rpc('due_leader_alerts')
  if (!Array.isArray(due)) return json({ error: 'could not read the alerts', detail: due }, 500)

  const tally = { alerts: due.length, delivered: 0, failed: 0, unreachable: 0 }

  for (const alert of due) {
    const chats: number[] = alert.chat_ids ?? []
    if (chats.length === 0) {
      // No leader has Telegram linked. Retire it with a reason rather than retry for three days.
      await rpc('finish_leader_alert', { p_id: alert.id, p_error: 'no leader has Telegram linked' })
      tally.unreachable++
      continue
    }

    const problems: string[] = []
    for (const chat of chats) {
      const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: chat, text: alert.body }),
      }).catch((e) => ({ ok: false, json: async () => ({ description: String(e) }) }))
      const body = await res.json().catch(() => ({}))
      if (body.ok) tally.delivered++
      else {
        tally.failed++
        problems.push(body.description ?? 'Telegram send failed')
      }
    }

    // Retired once tried: a leader who blocked the bot must not make everyone else get this again.
    await rpc('finish_leader_alert', {
      p_id: alert.id,
      p_error: problems.length ? problems.join('; ').slice(0, 500) : null,
    })
  }

  return json(tally)
})
