// Calendar Planner phone push: private KV storage + 5-minute cron sender.
// Planner data stays in the Worker's KV (never in the public brutti-hub-data repo).
import { dueReminders, reminderBody, sanitizeSnapshot } from '../../../src/lib/reminderSchedule.js'
import { sendWebPush, validSubscription } from './webpush.js'

const SUBS_KEY = 'push:subscriptions'
const PLANNER_KEY = 'planner:snapshot'
const SENT_PREFIX = 'push:sent:'
const SENT_TTL_SECONDS = 3 * 24 * 3600
const MAX_SUBSCRIPTIONS = 10
const DEFAULT_SUBJECT = 'https://brutti-team.github.io/brutti-ai-marketing-hub/'
const APP_URL = '/brutti-ai-marketing-hub/?page=planner'

function fail(message, status) {
  const error = new Error(message)
  error.status = status
  return error
}

function store(env) {
  if (!env.REMINDERS_KV) throw fail('Reminder storage is not configured.', 503)
  return env.REMINDERS_KV
}

function vapid(env) {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) throw fail('Push keys are not configured.', 503)
  return { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT || DEFAULT_SUBJECT }
}

async function readJson(kv, key, fallback) {
  try { return (await kv.get(key, 'json')) ?? fallback } catch { return fallback }
}

export async function handlePushConfig(env) {
  if (!env.VAPID_PUBLIC_KEY) throw fail('Push keys are not configured.', 503)
  return { ok: true, publicKey: env.VAPID_PUBLIC_KEY }
}

export async function handlePushSubscribe(env, body) {
  const kv = store(env)
  const sub = body?.subscription
  if (!validSubscription(sub)) throw fail('Invalid push subscription.', 400)
  const clean = { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, addedAt: new Date().toISOString() }
  const list = (await readJson(kv, SUBS_KEY, [])).filter((item) => item.endpoint !== clean.endpoint)
  list.push(clean)
  await kv.put(SUBS_KEY, JSON.stringify(list.slice(-MAX_SUBSCRIPTIONS)))
  return { ok: true, subscriptions: Math.min(list.length, MAX_SUBSCRIPTIONS) }
}

export async function handlePushUnsubscribe(env, body) {
  const kv = store(env)
  const endpoint = String(body?.endpoint || '')
  const list = await readJson(kv, SUBS_KEY, [])
  const next = list.filter((item) => item.endpoint !== endpoint)
  if (next.length !== list.length) await kv.put(SUBS_KEY, JSON.stringify(next))
  return { ok: true, removed: list.length - next.length }
}

export async function handlePlannerSync(env, body) {
  const kv = store(env)
  const snapshot = { ...sanitizeSnapshot(body), syncedAt: new Date().toISOString() }
  await kv.put(PLANNER_KEY, JSON.stringify(snapshot))
  return { ok: true, plans: snapshot.plans.length }
}

async function sendToAll(env, kv, payload, fetchImpl) {
  const keys = vapid(env)
  const subs = await readJson(kv, SUBS_KEY, [])
  let sent = 0
  const gone = new Set()
  for (const sub of subs) {
    try {
      const status = await sendWebPush(sub, payload, keys, { fetchImpl })
      if (status === 404 || status === 410) gone.add(sub.endpoint)
      else if (status >= 200 && status < 300) sent += 1
    } catch { /* one bad subscription must not stop the rest */ }
  }
  if (gone.size) await kv.put(SUBS_KEY, JSON.stringify(subs.filter((sub) => !gone.has(sub.endpoint))))
  return { sent, removed: gone.size, subscriptions: subs.length - gone.size }
}

export async function handlePushTest(env, fetchImpl = fetch) {
  const kv = store(env)
  const result = await sendToAll(env, kv, { title: 'BRUTTI AI', body: 'Test reminder · Calendar Planner', tag: 'brutti-push-test', url: APP_URL }, fetchImpl)
  return { ok: true, ...result }
}

// Cron: every 5 minutes. Sends each due reminder once (KV dedupe), within a 60-minute window.
export async function runReminderCron(env, now = Date.now(), fetchImpl = fetch) {
  if (!env.REMINDERS_KV || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return { skipped: 'not-configured' }
  const kv = env.REMINDERS_KV
  const snapshot = await readJson(kv, PLANNER_KEY, null)
  if (!snapshot?.plans?.length) return { due: 0, sent: 0 }
  const subs = await readJson(kv, SUBS_KEY, [])
  if (!subs.length) return { due: 0, sent: 0 }
  const due = dueReminders(snapshot.plans, now, { tzOffsetMinutes: snapshot.tzOffsetMinutes })
  let sent = 0
  for (const item of due) {
    const sentKey = SENT_PREFIX + item.key
    if (await kv.get(sentKey)) continue
    const result = await sendToAll(env, kv, { title: item.title, body: reminderBody(item), tag: `brutti-cal-${item.key}`, url: APP_URL }, fetchImpl)
    if (result.sent > 0) {
      sent += 1
      await kv.put(sentKey, '1', { expirationTtl: SENT_TTL_SECONDS })
    }
    if (!result.subscriptions) break
  }
  return { due: due.length, sent }
}
