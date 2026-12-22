// Shared Content Studio records and Idea Vault ideas in the Worker's private KV
// (REMINDERS_KV). Never in the public brutti-hub-data repo. Item-by-item merge;
// deletes are tombstones, so an empty or out-of-date device can never wipe records
// another device saved.
import { mergeRecordChanges, normalizeRecordDoc, publicRecordDoc } from '../../../src/lib/recordListShared.js'

export const SHARED_CONTENT_KEY = 'content:shared'
export const SHARED_IDEAS_KEY = 'ideavault:shared'
export const SHARED_WORKSPACE_NOTES_KEY = 'workspace-notes:shared'
const MAX_DOC_BYTES = 8 * 1024 * 1024

function fail(message, status) {
  const error = new Error(message)
  error.status = status
  return error
}

function store(env) {
  if (!env.REMINDERS_KV) throw fail('Shared storage is not configured.', 503)
  return env.REMINDERS_KV
}

async function readDoc(kv, key) {
  // A failed read must be an error, not "empty" (see filesStore.js).
  const raw = await kv.get(key, 'json')
  return raw ? normalizeRecordDoc(raw) : null
}

export async function handleRecordListGet(env, key) {
  const doc = await readDoc(store(env), key)
  return publicRecordDoc(doc || normalizeRecordDoc(null), Boolean(doc))
}

// Body: { changes: [{ id, updatedAt, deleted?, item? }] }
export async function handleRecordListMerge(env, key, body, now = Date.now()) {
  const kv = store(env)
  const changes = Array.isArray(body?.changes) ? body.changes : []
  const current = await readDoc(kv, key)
  const result = mergeRecordChanges(current, changes, now)
  if (result.changed) {
    const text = JSON.stringify(result.doc)
    if (text.length > MAX_DOC_BYTES) throw fail('List is too large to save.', 413)
    await kv.put(key, text)
  }
  return { ...publicRecordDoc(result.doc, Boolean(current) || result.changed), accepted: result.accepted, rejected: result.rejected }
}
