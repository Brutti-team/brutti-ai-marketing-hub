// Shared "notification read" list in the Worker's private KV (REMINDERS_KV). Union merge only.
import { cleanReadMap, mergeReadMaps } from '../../../src/lib/notificationReadShared.js'

export const READ_KEY = 'notif:read'

function fail(message, status) {
  const error = new Error(message)
  error.status = status
  return error
}

function store(env) {
  if (!env.REMINDERS_KV) throw fail('Notification storage is not configured.', 503)
  return env.REMINDERS_KV
}

async function readDoc(kv) {
  // A failed read must be an error, not "empty" (see filesStore.js).
  const raw = await kv.get(READ_KEY, 'json')
  return { rev: Number(raw?.rev) || 0, items: cleanReadMap(raw?.items), exists: Boolean(raw) }
}

export async function handleReadGet(env) {
  const doc = await readDoc(store(env))
  return { ok: true, exists: doc.exists, rev: doc.rev, items: doc.items }
}

// Body: { items: { "<alert key>": readAtMs } }
export async function handleReadMerge(env, body, now = Date.now()) {
  const kv = store(env)
  const doc = await readDoc(kv)
  const incoming = cleanReadMap(body?.items, now)
  const merged = mergeReadMaps(doc.items, incoming, now)
  const changed = JSON.stringify(merged) !== JSON.stringify(doc.items)
  const rev = changed ? doc.rev + 1 : doc.rev
  if (changed) await kv.put(READ_KEY, JSON.stringify({ rev, updatedAt: new Date(now).toISOString(), items: merged }))
  return { ok: true, exists: doc.exists || changed, rev, items: merged }
}
