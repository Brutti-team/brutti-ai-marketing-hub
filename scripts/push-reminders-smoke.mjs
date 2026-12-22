// Calendar Planner phone push: due-time rules, Web Push crypto, Worker routes and cron.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { webcrypto } from 'node:crypto'
import { buildPlannerSnapshot, dueReminders, reminderDueAt, reminderBody, snapshotPlan } from '../src/lib/reminderSchedule.js'
import { parsePlanObjective, buildPlanObjective, normalizePlanItemType, withPlanItemType, DEFAULT_PLAN_ITEM_TYPE } from '../src/lib/plannerNote.js'
import { b64urlToBytes, bytesToB64url, deriveContentKeys, encryptPayload, vapidAuthorization, validSubscription } from '../worker/github-save/src/webpush.js'
import { runReminderCron, handlePushTest, itemUrl } from '../worker/github-save/src/reminders.js'
import worker from '../worker/github-save/src/index.js'

const subtle = webcrypto.subtle
const MIN = 60000
const at = (iso) => Date.parse(iso)

// 1. Due-time rules (Asia/Kuching, UTC+8).
const timed = { id: 'a', title: 'Shoot reel', date: '2026-12-05', time: '14:30' }
const untimed = { id: 'b', title: 'Open Day', date: '2026-12-05', time: '' }
assert.equal(reminderDueAt(timed, 480), at('2026-12-05T06:30:00Z'), '14:30 Kuching = 06:30 UTC')
assert.equal(reminderDueAt(untimed, 480), at('2026-12-05T00:00:00Z'), 'no time = 08:00 Kuching')
assert.deepEqual(dueReminders([timed], at('2026-12-05T06:29:00Z')).length, 0, 'not before its time')
assert.equal(dueReminders([timed], at('2026-12-05T06:30:00Z'))[0].key, 'a@2026-12-05T14:30')
assert.equal(dueReminders([timed], at('2026-12-05T06:34:59Z')).length, 1, 'cron up to 5 min late still sends')
assert.equal(dueReminders([timed], at('2026-12-05T07:31:00Z')).length, 0, 'older than the 60-minute window is skipped')
assert.equal(dueReminders([untimed], at('2026-12-05T00:02:00Z'))[0].key, 'b@2026-12-05T08:00')
// No evening-before (18:00 the day before) reminder for either task.
for (let t = at('2026-12-04T09:00:00Z'); t <= at('2026-12-04T12:00:00Z'); t += 5 * MIN) {
  assert.equal(dueReminders([timed, untimed], t).length, 0, 'no Esok reminder the evening before')
}
assert.equal(reminderBody(timed), '2:30 PM · Calendar Planner')
assert.equal(reminderBody(untimed), 'Hari ini · Calendar Planner')

// Snapshot: time from "@HH:MM" objective, no note text leaves the device.
const snap = snapshotPlan({ id: 7, title: 'Posting  KAANAGAN', date: '2026-12-06', objective: '@09:15 #Posting secret note\n[ ] item', noteKind: 'Posting', price: 100 })
assert.deepEqual(snap, { id: '7', title: 'Posting  KAANAGAN', date: '2026-12-06', time: '09:15', kind: 'Content' }, 'legacy Posting maps to Content')
assert.equal(snapshotPlan({ id: 1, title: 'x', date: 'bad' }), null)
assert.equal(snapshotPlan({ id: 8, title: 'Brief', date: '2026-12-06', status: 'Idea' }).kind, 'Content', 'legacy Status Idea maps to Content')
assert.equal(snapshotPlan({ id: 9, title: 'Call', date: '2026-12-06', noteKind: 'Reminder', objective: '@08:00 #Reminder ring vendor' }).kind, 'Reminder')
const built = buildPlannerSnapshot([{ id: 1, title: 'a', date: '2026-12-06' }], { tz: 'Asia/Kuching', tzOffsetMinutes: 480 })
assert.equal(built.plans[0].time, '')
assert.ok(!JSON.stringify(built).includes('secret'))

assert.equal(normalizePlanItemType('Idea'), 'Content')
assert.equal(normalizePlanItemType('Posting'), 'Content')
assert.equal(normalizePlanItemType('Task'), 'Task')
assert.equal(parsePlanObjective('@09:15 #Posting secret note\n[ ] item').kind, 'Posting')
assert.equal(parsePlanObjective('@09:15 #Posting secret note\n[ ] item').note, 'secret note')
assert.equal(buildPlanObjective({ time: '09:15', kind: 'Posting', note: 'secret note', items: [{ text: 'item', done: false }] }), '@09:15 #Content secret note\n[ ] item')
assert.equal(buildPlanObjective({ time: '08:00', kind: 'Reminder', note: 'ring vendor' }), '@08:00 #Reminder ring vendor')
const migrated = withPlanItemType({ id: 'z', title: 'Old', status: 'Draft', objective: 'just a note' })
assert.equal(migrated.status, 'Content')
assert.equal(migrated.noteKind, 'Content')
assert.equal(migrated.objective, '#Content just a note')
assert.equal(DEFAULT_PLAN_ITEM_TYPE, 'Task')


// 2. Web Push crypto: decrypt what the Worker encrypts, as a browser would.
const ua = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits'])
const uaPublic = new Uint8Array(await subtle.exportKey('raw', ua.publicKey))
const auth = webcrypto.getRandomValues(new Uint8Array(16))
const subscription = { endpoint: 'https://web.push.apple.com/QAbc', keys: { p256dh: bytesToB64url(uaPublic), auth: bytesToB64url(auth) } }
assert.ok(validSubscription(subscription))
assert.ok(!validSubscription({ ...subscription, endpoint: 'https://evil.example/x' }), 'unknown push host rejected')
const record = await encryptPayload(subscription, JSON.stringify({ title: 'Hi' }))
const salt = record.slice(0, 16)
assert.equal(new DataView(record.buffer).getUint32(16), 4096)
const asPublic = record.slice(21, 21 + record[20])
const asKey = await subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
const ecdh = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256))
const { cek, nonce } = await deriveContentKeys(ecdh, auth, uaPublic, asPublic, salt)
const aes = await subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt'])
const plain = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aes, record.slice(21 + record[20])))
assert.equal(plain.at(-1), 2, 'last-record padding delimiter')
assert.equal(new TextDecoder().decode(plain.slice(0, -1)), '{"title":"Hi"}')

// VAPID JWT signs with the private key and verifies with the public key (test keys made here, never stored).
const vk = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])
const vapidPublic = bytesToB64url(new Uint8Array(await subtle.exportKey('raw', vk.publicKey)))
const vapidPrivate = (await subtle.exportKey('jwk', vk.privateKey)).d
const header = await vapidAuthorization(subscription.endpoint, { publicKey: vapidPublic, privateKey: vapidPrivate, subject: 'https://brutti-team.github.io/brutti-ai-marketing-hub/' })
const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header)
assert.equal(k, vapidPublic)
const [h, c, s] = jwt.split('.')
assert.equal(JSON.parse(new TextDecoder().decode(b64urlToBytes(c))).aud, 'https://web.push.apple.com')
assert.ok(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vk.publicKey, b64urlToBytes(s), new TextEncoder().encode(`${h}.${c}`)))

// 3. Worker routes + cron with an in-memory KV.
const kvData = new Map()
const kv = { async get(key, type) { const v = kvData.get(key); return v == null ? null : type === 'json' ? JSON.parse(v) : v }, async put(key, value) { kvData.set(key, value) } }
const env = { WORKSPACE_KEY: 'test-key', REMINDERS_KV: kv, VAPID_PUBLIC_KEY: vapidPublic, VAPID_PRIVATE_KEY: vapidPrivate }
const call = (path, body, key = 'test-key', origin = 'https://brutti-team.github.io') => worker.fetch(new Request(`https://w.example${path}`, { method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json', 'X-Brutti-Workspace-Key': key }, body: JSON.stringify(body) }), env)
assert.equal((await call('/v1/push/subscribe', { subscription }, 'wrong')).status, 401)
assert.equal((await call('/v1/push/subscribe', { subscription }, 'test-key', 'https://evil.example')).status, 403)
assert.equal((await call('/v1/push/subscribe', { subscription: { endpoint: 'https://evil.example/x', keys: subscription.keys } })).status, 400)
assert.equal((await call('/v1/push/subscribe', { subscription })).status, 200)
assert.equal((await (await call('/v1/push/config', {})).json()).publicKey, vapidPublic)
const synced = await (await call('/v1/planner/sync', { tz: 'Asia/Kuching', tzOffsetMinutes: 480, plans: [timed, untimed, { id: 'z', title: 'bad', date: 'x' }] })).json()
assert.equal(synced.plans, 2)

const pushed = []
let pushStatus = 201
const fakePush = async (url, init) => { pushed.push({ url, init }); return new Response(null, { status: pushStatus }) }
let result = await runReminderCron(env, at('2026-12-05T06:31:00Z'), fakePush)
assert.deepEqual(result, { due: 1, sent: 1, source: 'legacy' }, 'no shared planner yet: old snapshot still works')
assert.equal(pushed[0].init.headers['Content-Encoding'], 'aes128gcm')
assert.match(pushed[0].init.headers.Authorization, /^vapid t=/)
result = await runReminderCron(env, at('2026-12-05T06:36:00Z'), fakePush)
assert.deepEqual(result, { due: 1, sent: 0, source: 'legacy' }, 'KV dedupe: sent once only')
assert.equal(pushed.length, 1)
// BD-86: every reminder carries the item id and a URL that opens that item (cron and test push).
const decryptPush = async (init) => {
  const rec = new Uint8Array(init.body)
  const aPub = rec.slice(21, 21 + rec[20])
  const aKey = await subtle.importKey('raw', aPub, { name: 'ECDH', namedCurve: 'P-256' }, false, [])
  const shared = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: aKey }, ua.privateKey, 256))
  const keys = await deriveContentKeys(shared, auth, uaPublic, aPub, rec.slice(0, 16))
  const aesKey = await subtle.importKey('raw', keys.cek, 'AES-GCM', false, ['decrypt'])
  const clear = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: keys.nonce, tagLength: 128 }, aesKey, rec.slice(21 + rec[20])))
  return JSON.parse(new TextDecoder().decode(clear.slice(0, -1)))
}
const cronPayload = await decryptPush(pushed[0].init)
assert.equal(cronPayload.id, 'a')
assert.equal(cronPayload.url, '/brutti-ai-marketing-hub/?page=planner&item=a')
assert.equal(cronPayload.title, 'Shoot reel')
assert.equal(itemUrl('x y/1'), '/brutti-ai-marketing-hub/?page=planner&item=x%20y%2F1', 'id is URL-encoded')
assert.equal(itemUrl(''), '/brutti-ai-marketing-hub/?page=planner', 'no id: plain planner link')
await handlePushTest(env, fakePush)
const testPayload = await decryptPush(pushed.at(-1).init)
assert.equal(testPayload.tag, 'brutti-push-test')
assert.match(testPayload.url, /^\/brutti-ai-marketing-hub\/\?page=planner&item=(a|b)$/, 'test push opens a real planner item')
assert.equal(testPayload.id, testPayload.url.split('item=')[1])
pushed.pop()

pushStatus = 410
result = await runReminderCron(env, at('2026-12-05T00:05:00Z'), fakePush)
assert.equal(result.sent, 0)
assert.equal(JSON.parse(kvData.get('push:subscriptions')).length, 0, '410 Gone removes the subscription')
assert.deepEqual(await runReminderCron({ ...env, VAPID_PRIVATE_KEY: '' }, Date.now(), fakePush), { skipped: 'not-configured' })
assert.ok(![...kvData.values()].some((v) => v.includes(vapidPrivate)), 'private key never stored in KV')

// 4. In-app pop-ups follow the same rules (no Esok) and stay quiet when phone push is on.
const storage = new Map()
globalThis.window = { localStorage: { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: (k) => storage.delete(k) }, dispatchEvent() {} }
const shown = []
globalThis.Notification = class { static permission = 'granted'; constructor(title, options) { shown.push({ title, ...options }) } }
globalThis.window.Notification = globalThis.Notification
const { fireDueSystemNotifications, calendarAlerts } = await import('../src/lib/calendarReminders.js')
const prefs = { enabled: true, calendar: true, dnd: false, systemOptOut: false }
storage.set('brutti-plans-v2', JSON.stringify([{ id: 1, title: 'Task A', date: '2026-12-05', objective: '' }, { id: 2, title: 'Task B', date: '2026-12-05', objective: '@14:30 note' }]))
const localWall = (iso) => { const d = new Date(iso); return new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes()) }
fireDueSystemNotifications(prefs, localWall('2026-12-04T18:30:00'))
await new Promise((r) => setTimeout(r, 10))
assert.equal(shown.length, 0, 'no evening-before pop-up')
fireDueSystemNotifications(prefs, new Date(2026, 11, 5, 8, 1))
await new Promise((r) => setTimeout(r, 10))
assert.deepEqual(shown.map((n) => n.title), ['Task A'], 'untimed task at 08:00')
assert.equal(shown[0].data.id, '1', 'in-app pop-up carries the item id too')
assert.match(shown[0].data.url, /\?page=planner&item=1$/)
storage.set('brutti-push-active-v1', '1')
fireDueSystemNotifications(prefs, new Date(2026, 11, 5, 14, 31))
await new Promise((r) => setTimeout(r, 10))
assert.equal(shown.length, 1, 'phone push on: no duplicate in-app pop-up')

storage.set('brutti-plans-v2', JSON.stringify([
  { id: 'photo', title: 'Photoshoot pieces', date: '2026-12-14', objective: '@08:30 #Reminder ', noteKind: 'Reminder' },
]))
const upcoming = calendarAlerts(new Date(2026, 11, 14, 8, 0))
assert.equal(upcoming[0]?.title, 'Photoshoot pieces')
assert.equal(upcoming[0]?.level, 'reminder')
const overdue = calendarAlerts(new Date(2026, 11, 14, 8, 31))
assert.equal(overdue[0]?.title, 'Reminder: Photoshoot pieces')
assert.equal(overdue[0]?.level, 'overdue')
const enhancer = readFileSync(new URL('../src/NotificationCenterEnhancer.jsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/responsive-clarity.css', import.meta.url), 'utf8')
assert.match(enhancer, /level === 'overdue'/)
assert.match(enhancer, /is-overdue/)
assert.match(css, /\.brutti-notification-item\.is-overdue \.brutti-notification-dot/)
assert.match(css, /--ui-overdue: #e05b52/)

await import('./sw-notification-click-smoke.mjs')

console.log('PASS: push reminders (task time, 08:00 default, no Esok), Web Push crypto, Worker routes, cron dedupe, 410 cleanup, per-device retry.')

// 5. BD-90: per-device delivery. Laptop (Chrome) succeeds, iPhone fails -> only the iPhone is retried.
{
  const data = new Map()
  const dkv = { async get(key, type) { const v = data.get(key); return v == null ? null : type === 'json' ? JSON.parse(v) : v }, async put(key, value) { data.set(key, value) } }
  const denv = { WORKSPACE_KEY: 'test-key', REMINDERS_KV: dkv, VAPID_PUBLIC_KEY: vapidPublic, VAPID_PRIVATE_KEY: vapidPrivate }
  const chrome = { endpoint: 'https://fcm.googleapis.com/laptop', keys: subscription.keys }
  const iphone = { endpoint: 'https://web.push.apple.com/iphone', keys: subscription.keys }
  data.set('push:subscriptions', JSON.stringify([chrome, iphone]))
  data.set('planner:snapshot', JSON.stringify({ tz: 'Asia/Kuching', tzOffsetMinutes: 480, plans: [timed] }))
  const calls = []
  let iphoneStatus = 500
  const perDevice = async (url) => { calls.push(url); return new Response(null, { status: url === iphone.endpoint ? iphoneStatus : 201 }) }
  let res = await runReminderCron(denv, at('2026-12-05T06:31:00Z'), perDevice)
  assert.equal(res.sent, 1)
  assert.deepEqual(calls, [chrome.endpoint, iphone.endpoint], 'first cron tries both devices')
  assert.ok(![...data.keys()].some((k) => k === 'push:sent:a@2026-12-05T14:30'), 'no whole-reminder sent mark')
  calls.length = 0
  iphoneStatus = 201
  res = await runReminderCron(denv, at('2026-12-05T06:36:00Z'), perDevice)
  assert.deepEqual(calls, [iphone.endpoint], 'retry goes to the failed iPhone only, Chrome is not sent twice')
  calls.length = 0
  await runReminderCron(denv, at('2026-12-05T06:41:00Z'), perDevice)
  assert.deepEqual(calls, [], 'both devices delivered: nothing sent again')

  // Old whole-reminder marks from before this change still block a re-send.
  for (const k of [...data.keys()]) if (k.startsWith('push:sent:')) data.delete(k)
  data.set('push:sent:a@2026-12-05T14:30', '1')
  await runReminderCron(denv, at('2026-12-05T06:46:00Z'), perDevice)
  assert.deepEqual(calls, [], 'legacy sent mark: already-sent reminder is not re-sent')

  // 410 on one device removes only that device.
  data.delete('push:sent:a@2026-12-05T14:30')
  iphoneStatus = 410
  await runReminderCron(denv, at('2026-12-05T06:51:00Z'), perDevice)
  assert.deepEqual(JSON.parse(data.get('push:subscriptions')).map((s) => s.endpoint), [chrome.endpoint], '410 removes only the gone device')
}
