// Shared Marketing Tools campaigns in the Worker's private KV (REMINDERS_KV).
// Notes, checklist text, and photo ids live in one JSON doc. Picture bytes live
// in per-id blob keys so an empty phone can pull the same Jay Tamjit campaign
// the laptop already saved.
import {
  liveCampaignItems,
  mergeCampaignChanges,
  normalizeCampaignsDoc,
  publicCampaignsDoc,
} from '../../../src/lib/campaignShared.js'

export const SHARED_CAMPAIGNS_KEY = 'campaigns:shared'
export const campaignBlobKey = (id) => `campaigns:blob:${String(id || '').trim()}`
const MAX_DOC_BYTES = 8 * 1024 * 1024
const MAX_BLOB_BYTES = 2 * 1024 * 1024

function fail(message, status) {
  const error = new Error(message)
  error.status = status
  return error
}

function store(env) {
  if (!env.REMINDERS_KV) throw fail('Campaign storage is not configured.', 503)
  return env.REMINDERS_KV
}

export async function readSharedCampaigns(kv) {
  // A failed read (e.g. KV daily limit) must be an error, not "empty": an empty answer
  // makes every device re-upload all its data (write storm, 22 Dec 2026).
  const raw = await kv.get(SHARED_CAMPAIGNS_KEY, 'json')
  return raw ? normalizeCampaignsDoc(raw) : null
}

function decodePhoto(dataUrl) {
  const match = /^data:([^;,]+)?(;base64)?,([\s\S]+)$/i.exec(String(dataUrl || '').trim())
  if (!match) throw fail('Photo must be sent as a data URL.', 400)
  const mime = (match[1] || 'image/webp').toLowerCase()
  const isB64 = Boolean(match[2])
  const payload = match[3]
  let bytes
  if (isB64) {
    const raw = atob(payload)
    bytes = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i)
  } else {
    bytes = new TextEncoder().encode(decodeURIComponent(payload))
  }
  if (bytes.length > MAX_BLOB_BYTES) throw fail('Photo is larger than 2 MB.', 413)
  return { mime, bytes }
}

async function writePhotos(kv, photos) {
  for (const row of photos) {
    const { mime, bytes } = decodePhoto(row.photo)
    await kv.put(campaignBlobKey(row.id), bytes.buffer, { metadata: { mime } })
  }
}

export async function handleCampaignsGet(env) {
  const kv = store(env)
  const doc = await readSharedCampaigns(kv)
  return publicCampaignsDoc(doc || normalizeCampaignsDoc(null), Boolean(doc))
}

export async function handleCampaignsMerge(env, body, now = Date.now()) {
  const kv = store(env)
  const changes = Array.isArray(body?.changes) ? body.changes : []
  const current = await readSharedCampaigns(kv)
  const result = mergeCampaignChanges(current, changes, now)
  if (result.photos.length) await writePhotos(kv, result.photos)
  if (result.changed) {
    const text = JSON.stringify(result.doc)
    if (text.length > MAX_DOC_BYTES) throw fail('Campaign list is too large to save.', 413)
    await kv.put(SHARED_CAMPAIGNS_KEY, text)
  }
  const exists = Boolean(current) || result.changed
  return { ...publicCampaignsDoc(result.doc, exists), accepted: result.accepted, rejected: result.rejected, campaigns: liveCampaignItems(result.doc).length }
}

export async function handleCampaignsBlobGet(env, id) {
  const kv = store(env)
  const key = campaignBlobKey(id)
  if (!String(id || '').trim()) throw fail('Photo id is required.', 400)
  // One KV read per photo (22 Dec 2026): getWithMetadata returns the bytes and the mime together.
  let value = null
  let mime = 'image/webp'
  if (typeof kv.getWithMetadata === 'function') {
    const got = await kv.getWithMetadata(key, 'arrayBuffer')
    value = got?.value ?? null
    if (got?.metadata?.mime) mime = String(got.metadata.mime)
  } else {
    value = await kv.get(key, 'arrayBuffer')
  }
  if (!value) throw fail('Campaign photo is not on the shared copy yet.', 404)
  return { bytes: value, mime }
}

export async function handleCampaignsBlobPut(env, id, body) {
  const kv = store(env)
  if (!String(id || '').trim()) throw fail('Photo id is required.', 400)
  const photo = typeof body?.photo === 'string' ? body.photo : ''
  if (!photo) throw fail('Photo must be sent as a data URL.', 400)
  await writePhotos(kv, [{ id, photo }])
  return { ok: true, id: String(id).trim() }
}
