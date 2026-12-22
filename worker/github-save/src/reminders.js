// Calendar Planner phone push: private KV storage + 5-minute cron sender.
// Planner data stays in the Worker's KV (never in the public brutti-hub-data repo).
import { dueReminders, reminderBody, sanitizeSnapshot, snapshotPlan } from '../../../src/lib/reminderSchedule.js'
import { sendWebPush, validSubscription } from './webpush.js'
import { livePlannerPlans } from '../../../src/lib/plannerShared.js'
import { readSharedPlanner } from './plannerStore.js'

const SUBS_KEY = 'push:subscriptions'
const PLANNER_KEY = 'planner:snapshot'
const SENT_PREFIX = 'push:sent:'
const SENT_TTL_SECONDS = 3 * 24 * 3600
const MAX_SUBSCRIPTIONS = 30
const DEFAULT_SUBJECT = 'https://brutti-team.github.io/brutti-ai-marketing-hub/'
const APP_URL = '/brutti-ai-marketing-hub/?page=planner'
// Tapping a notification opens that exact planner item (the hub reads ?item=ID).
export const itemUrl = (id) => (id == null || id === '' ? APP_URL : `${APP_URL}&item=${encodeURIComponent(String(id))}`)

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
  const clean = { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth }, addedAt: new Date().toISOString(), ...(body?.muted === true ? { muted: true } : {}) }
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

// Per-device mute: a device with reminders switched off keeps its subscription but gets no
// planner reminders. Its settings never change the shared task list.
export async function handlePushMute(env, body) {
  const kv = store(env)
  const endpoint = String(body?.endpoint || '')
  const muted = body?.muted === true
  const list = await readJson(kv, SUBS_KEY, [])
  let found = false
  const next = list.map((item) => {
    if (item.endpoint !== endpoint) return item
    found = true
    const copy = { ...item }
    if (muted) copy.muted = true
    else delete copy.muted
    return copy
  })
  if (found) await kv.put(SUBS_KEY, JSON.stringify(next))
  return { ok: true, found, muted }
}

// Legacy (before the shared planner): one device's small snapshot. Still accepted from
// older app copies, but the cron only uses it while the shared planner is empty.
export async function handlePlannerSync(env, body) {
  const kv = store(env)
  const snapshot = { ...sanitizeSnapshot(body), syncedAt: new Date().toISOString() }
  await kv.put(PLANNER_KEY, JSON.stringify(snapshot))
  return { ok: true, plans: snapshot.plans.length }
}

async function sendToAll(env, kv, payload, fetchImpl, { skipMuted = false } = {}) {
  const keys = vapid(env)
  const subs = await readJson(kv, SUBS_KEY, [])
  let sent = 0
  const gone = new Set()
  for (const sub of subs) {
    if (skipMuted && sub.muted) continue
    try {
      const status = await sendWebPush(sub, payload, keys, { fetchImpl })
      if (status === 404 || status === 410) gone.add(sub.endpoint)
      else if (status >= 200 && status < 300) sent += 1
    } catch { /* one bad subscription must not stop the rest */ }
  }
  if (gone.size) await kv.put(SUBS_KEY, JSON.stringify(subs.filter((sub) => !gone.has(sub.endpoint))))
  return { sent, removed: gone.size, subscriptions: subs.length - gone.size }
}

// The test push points at a real upcoming planner item (when there is one), so tapping it
// can be tried end to end. No item: it just opens the planner.
export async function handlePushTest(env, fetchImpl = fetch) {
  const kv = store(env)
  const plans = (await reminderSource(kv).catch(() => ({ plans: [] }))).plans
  const today = new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
  const sample = plans.find((plan) => plan.date >= today) || plans[plans.length - 1]
  const payload = { title: 'BRUTTI AI', body: 'Test reminder · Calendar Planner', tag: 'brutti-push-test', url: itemUrl(sample?.id), ...(sample ? { id: sample.id } : {}) }
  const result = await sendToAll(env, kv, payload, fetchImpl)
  return { ok: true, ...result }
}

// The shared planner feeds reminders for every device. The old single-device snapshot is
// only used until the first device has synced to the shared planner.
export async function reminderSource(kv) {
  const shared = await readSharedPlanner(kv)
  if (shared && Object.keys(shared.items).length) {
    const plans = livePlannerPlans(shared).map(snapshotPlan).filter(Boolean)
    return { name: 'shared', plans, tzOffsetMinutes: shared.tzOffsetMinutes ?? undefined }
  }
  const snapshot = await readJson(kv, PLANNER_KEY, null)
  return { name: 'legacy', plans: snapshot?.plans || [], tzOffsetMinutes: snapshot?.tzOffsetMinutes }
}

// Short, stable id for one push subscription (its endpoint is never stored in key names).
async function subscriptionId(endpoint) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(endpoint))))
  return Array.from(digest.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('')
}

// Cron: every 5 minutes. Sends each due reminder once per device (KV dedupe), within a 60-minute window.
// BD-90: delivery is tracked per subscription. If the laptop gets a reminder but the iPhone fails,
// only the laptop is marked sent and the next cron retries the iPhone only.
// Old entries ("push:sent:<key>" = sent to every device, written before this change) still count
// as sent everywhere, so reminders already delivered are never sent again.
export async function runReminderCron(env, now = Date.now(), fetchImpl = fetch) {
  if (!env.REMINDERS_KV || !env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return { skipped: 'not-configured' }
  const kv = env.REMINDERS_KV
  const source = await reminderSource(kv)
  if (!source.plans.length) return { due: 0, sent: 0, source: source.name }
  const subs = (await readJson(kv, SUBS_KEY, [])).filter((sub) => !sub.muted)
  if (!subs.length) return { due: 0, sent: 0, source: source.name }
  const due = dueReminders(source.plans, now, { tzOffsetMinutes: source.tzOffsetMinutes })
  let sent = 0
  const gone = new Set()
  for (const item of due) {
    const sentKey = SENT_PREFIX + item.key
    if (await kv.get(sentKey)) continue
    const keys = vapid(env)
    const payload = { title: item.title, body: reminderBody(item), tag: `brutti-cal-${item.key}`, id: item.id, url: itemUrl(item.id) }
    let delivered = 0
    for (const sub of subs) {
      if (gone.has(sub.endpoint)) continue
      const deviceKey = `${sentKey}:${await subscriptionId(sub.endpoint)}`
      if (await kv.get(deviceKey)) continue
      let status = 0
      try { status = await sendWebPush(sub, payload, keys, { fetchImpl }) } catch { status = 0 }
      if (status === 404 || status === 410) { gone.add(sub.endpoint); continue }
      if (status >= 200 && status < 300) {
        delivered += 1
        await kv.put(deviceKey, '1', { expirationTtl: SENT_TTL_SECONDS })
      }
    }
    if (delivered > 0) sent += 1
  }
  if (gone.size) {
    const all = await readJson(kv, SUBS_KEY, [])
    await kv.put(SUBS_KEY, JSON.stringify(all.filter((sub) => !gone.has(sub.endpoint))))
  }
  return { due: due.length, sent, source: source.name }
}
