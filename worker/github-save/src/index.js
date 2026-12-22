// Cloudflare Worker: trusted write path from the Brutti hub to brutti-hub-data.
// GitHub token and workspace key stay in Worker secrets, never in the frontend.

import { handleReadGet, handleReadMerge } from './readStore.js'
import { handlePlannerSync, handlePushConfig, handlePushMute, handlePushSubscribe, handlePushTest, handlePushUnsubscribe, runReminderCron } from './reminders.js'
import { handlePlannerGet, handlePlannerMerge } from './plannerStore.js'
import { handleFilesBlobGet, handleFilesBlobPut, handleFilesGet, handleFilesMerge } from './filesStore.js'
import { handleCampaignsBlobGet, handleCampaignsBlobPut, handleCampaignsGet, handleCampaignsMerge } from './campaignsStore.js'
import { handleRecordListGet, handleRecordListMerge, SHARED_CONTENT_KEY, SHARED_IDEAS_KEY, SHARED_WORKSPACE_NOTES_KEY } from './recordListStore.js'

const ALLOWED_ORIGIN = 'https://brutti-team.github.io'
const MAX_PHOTO_BYTES = 2 * 1024 * 1024
const MAX_RETRIES = 4

const SENSITIVE_KEY = /^(price|prices|unitprice|unitprices|cost|costs|unitcost|costnote|rate|rates|fee|salary|kos)(_|$)/i
const DROP_LOCAL_KEYS = new Set([
  'imageDataUrl', 'imageName', 'extraImageIds', 'baseProduct',
  'isEdited', 'isReference', 'isRemoteReference', 'removeImage', 'existingImageUrl',
])

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Brutti-Workspace-Key, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  }
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...corsHeaders() },
  })
}

function originAllowed(request) {
  const origin = request.headers.get('Origin') || ''
  // Same-origin or no Origin (non-browser) is not used by the live hub.
  // Browser calls must come from the GitHub Pages app.
  if (!origin) return request.method === 'OPTIONS' ? false : true
  return origin === ALLOWED_ORIGIN
}

function timingSafeEqual(a, b) {
  const enc = new TextEncoder()
  const left = enc.encode(String(a || ''))
  const right = enc.encode(String(b || ''))
  const len = Math.max(left.length, right.length, 1)
  let diff = left.length ^ right.length
  for (let i = 0; i < len; i += 1) {
    const x = i < left.length ? left[i] : 0
    const y = i < right.length ? right[i] : 0
    diff |= x ^ y
  }
  return diff === 0
}

function readWorkspaceKey(request) {
  const header = request.headers.get('X-Brutti-Workspace-Key') || ''
  if (header) return header
  const auth = request.headers.get('Authorization') || ''
  const match = /^Bearer\s+(.+)$/i.exec(auth)
  return match ? match[1].trim() : ''
}

function isSensitiveKey(key) {
  const name = String(key || '').trim()
  if (!name) return false
  if (DROP_LOCAL_KEYS.has(name)) return true
  if (SENSITIVE_KEY.test(name.replace(/[\s-]+/g, ''))) return true
  if (/price/i.test(name) || /internal.*cost|cost.*internal/i.test(name)) return true
  return false
}

export function stripSensitiveFields(value) {
  if (Array.isArray(value)) return value.map((item) => stripSensitiveFields(item))
  if (!value || typeof value !== 'object') return value
  const out = {}
  for (const [key, item] of Object.entries(value)) {
    if (isSensitiveKey(key)) continue
    out[key] = stripSensitiveFields(item)
  }
  return out
}

function nextProductId(rows) {
  let max = 0
  for (const row of rows) {
    const match = /^BR-(\d+)$/i.exec(String(row?.id || ''))
    if (match) max = Math.max(max, Number(match[1]))
  }
  const next = max + 1
  return `BR-${String(next).padStart(next >= 1000 ? 4 : 3, '0')}`
}

function decodeDataUrl(dataUrl) {
  const match = /^data:([^;,]+)?(;base64)?,([\s\S]+)$/i.exec(String(dataUrl || '').trim())
  if (!match) throw new Error('Photo must be sent as a data URL.')
  const mime = (match[1] || 'application/octet-stream').toLowerCase()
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
  if (bytes.length > MAX_PHOTO_BYTES) throw new Error('Photo is larger than 2 MB.')
  return { mime, bytes }
}

function bytesToBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

function textToBase64(text) {
  return bytesToBase64(new TextEncoder().encode(text))
}

function extensionFor(mime) {
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg'
  if (mime === 'image/png') return 'png'
  if (mime === 'image/webp') return 'webp'
  if (mime === 'image/gif') return 'gif'
  return 'jpg'
}

function imagePath(kind, id, slot, ext = 'jpg') {
  const safeId = String(id || '').replace(/[^A-Za-z0-9._-]/g, '-')
  const suffix = slot && Number(slot) > 1 ? `-${Number(slot)}` : ''
  if (kind === 'kol' || kind === 'marketing') return `images/marketing/${safeId}${suffix}.${ext}`
  return `images/products/${safeId}${suffix}.${ext}`
}

async function github(env, path, init = {}) {
  const token = env.GITHUB_TOKEN
  if (!token) {
    const error = new Error('GitHub token is not configured.')
    error.status = 503
    throw error
  }
  const response = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'brutti-github-save',
      ...(init.headers || {}),
    },
  })
  if (response.status === 204) return { status: 204, json: null }
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) {
    const error = new Error(payload?.message || `GitHub request failed (${response.status}).`)
    error.status = response.status
    error.retryable = response.status === 409 || response.status === 422 || response.status >= 500
    throw error
  }
  return { status: response.status, json: payload }
}

async function getRepoFile(env, filePath, { metadataOnly = false } = {}) {
  const owner = env.GITHUB_OWNER
  const repo = env.GITHUB_REPO
  const branch = env.GITHUB_BRANCH || 'main'
  let file
  try {
    const response = await github(env, `/repos/${owner}/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}`)
    file = response.json
  } catch (error) {
    if (error.status === 404) return { sha: null, text: '', exists: false }
    throw error
  }
  if (metadataOnly) return { sha: file.sha, exists: true }
  const blob = file.encoding === 'base64' ? file : (await github(env, `/repos/${owner}/${repo}/git/blobs/${file.sha}`)).json
  if (blob.encoding !== 'base64' || typeof blob.content !== 'string') throw new Error('Could not read the GitHub data file.')
  const bytes = Uint8Array.from(atob(blob.content), (char) => char.charCodeAt(0))
  return { sha: file.sha, text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), exists: true }
}

async function putRepoFile(env, filePath, contentBase64, message, sha) {
  const owner = env.GITHUB_OWNER
  const repo = env.GITHUB_REPO
  const branch = env.GITHUB_BRANCH || 'main'
  const body = { message, content: contentBase64, branch }
  if (sha) body.sha = sha
  return github(env, `/repos/${owner}/${repo}/contents/${filePath}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function withShaRetry(task) {
  let last
  for (let attempt = 0; attempt < MAX_RETRIES; attempt += 1) {
    try {
      return await task()
    } catch (error) {
      last = error
      if (!error.retryable || attempt === MAX_RETRIES - 1) throw error
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)))
    }
  }
  throw last
}

function parseProducts(text) {
  if (!text) return { exportedAt: null, count: 0, driveHostedImages: 0, products: [] }
  const data = JSON.parse(text)
  if (Array.isArray(data)) return { exportedAt: null, count: data.length, products: data }
  return {
    ...data,
    products: Array.isArray(data.products) ? data.products : [],
  }
}

function publicProductRow(input, existing = {}) {
  const clean = stripSensitiveFields({ ...existing, ...input })
  const id = String(clean.id || existing.id || '').trim()
  const row = {
    id,
    name: String(clean.name || existing.name || '').trim(),
    category: String(clean.category || existing.category || '').trim(),
    material: String(clean.material ?? '').trim(),
    dimensions: String(clean.dimensions ?? '').trim(),
    colour: String(clean.colour ?? '').trim(),
    status: clean.hidden ? 'Hidden' : String(clean.status || existing.status || 'Active'),
    sourceStatus: String(clean.sourceStatus || existing.sourceStatus || 'Hub edit'),
    imageUrl: String(clean.imageUrl || existing.imageUrl || '').replace(/^https:\/\/brutti-team\.github\.io\/brutti-hub-data\//, ''),
    imageSource: clean.imageUrl || existing.imageUrl ? (clean.imageSource || existing.imageSource || 'GitHub Pages') : (existing.imageSource || ''),
    photoConfirmed: Boolean(clean.photoConfirmed || existing.photoConfirmed || clean.imageUrl || existing.imageUrl),
  }
  if (Object.hasOwn(clean, 'notes')) row.notes = String(clean.notes ?? '').trim()
  if (Array.isArray(clean.extraImageUrls) && clean.extraImageUrls.length) {
    row.extraImageUrls = clean.extraImageUrls.map((item) => String(item || '').replace(/^https:\/\/brutti-team\.github\.io\/brutti-hub-data\//, '')).filter(Boolean)
  } else if (Array.isArray(existing.extraImageUrls) && existing.extraImageUrls.length) {
    row.extraImageUrls = existing.extraImageUrls
  }
  if (typeof clean.galleryCleared === 'boolean') row.galleryCleared = clean.galleryCleared
  if (existing.driveFileId && !row.driveFileId) row.driveFileId = existing.driveFileId
  if (clean.hidden || existing.hidden) row.hidden = true
  if (clean.hidden === false) delete row.hidden
  return stripSensitiveFields(row)
}

async function writeProductsFile(env, mutator, message) {
  const filePath = env.PRODUCTS_PATH || 'products.json'
  return withShaRetry(async () => {
    const file = await getRepoFile(env, filePath)
    const data = parseProducts(file.text)
    const previous = JSON.stringify(data)
    const result = mutator(data)
    data.products = result.products
    data.count = data.products.length
    if (file.exists && JSON.stringify(data) === previous) return result
    data.exportedAt = new Date().toISOString()
    const text = `${JSON.stringify(data, null, 2)}\n`
    await putRepoFile(env, filePath, textToBase64(text), message, file.sha)
    return result
  })
}

async function writeImage(env, path, bytes, message) {
  // Git hashes the blob header together with the original bytes, including for
  // images above the Contents API's inline-content limit.
  const header = new TextEncoder().encode(`blob ${bytes.length}\0`)
  const blob = new Uint8Array(header.length + bytes.length)
  blob.set(header)
  blob.set(bytes, header.length)
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-1', blob))
  const sha = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return withShaRetry(async () => {
    const current = await getRepoFile(env, path, { metadataOnly: true })
    if (current.sha !== sha) await putRepoFile(env, path, bytesToBase64(bytes), message, current.sha)
  })
}

async function savePhotos(env, kind, id, photos = [], versioned = false) {
  // Upload a small batch concurrently: every photo has its own repository path,
  // and writeImage retries branch-SHA conflicts. Keep batches bounded so mobile
  // uploads do not overwhelm the Worker or GitHub API.
  const results = []
  const batchSize = 3
  for (let start = 0; start < photos.length; start += batchSize) {
    const batch = photos.slice(start, start + batchSize)
    const uploaded = await Promise.all(batch.map(async (photo, index) => {
      const slot = Number(photo.slot) || (start + index + 1)
      const { mime, bytes } = decodeDataUrl(photo.dataUrl || photo.dataURL || '')
      const ext = extensionFor(mime)
      const digest = versioned ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), b => b.toString(16).padStart(2, '0')).join('').slice(0, 20) : ''
      const path = versioned ? imagePath(kind, id, slot, ext).replace(/\.[^.]+$/, `-${digest}.${ext}`) : (photo.path || imagePath(kind, id, slot, ext))
      await writeImage(env, path, bytes, `hub: photo ${path}`)
      return { slot, path }
    }))
    results.push(...uploaded)
  }
  return results.sort((a, b) => a.slot - b.slot)
}

const UNSAFE_GALLERY_URL = /^(data:|blob:|javascript:)/i

function normalizeGalleryUrl(url) {
  const value = String(url || '').trim()
  if (UNSAFE_GALLERY_URL.test(value)) return value
  // Pages and raw links point at the same repo file; store the plain path without ?rev=/?v=.
  return value.replace(/^https:\/\/(?:brutti-team\.github\.io\/brutti-hub-data|raw\.githubusercontent\.com\/Brutti-team\/brutti-hub-data\/main)\//i, '').replace(/^(images\/[^?#]*)[?#].*$/, '$1')
}

function galleryState(row = {}) {
  return { cover: normalizeGalleryUrl(row.imageUrl), extras: (row.extraImageUrls || []).map(normalizeGalleryUrl).filter(Boolean) }
}

function sameGallery(a, b) { return JSON.stringify(a) === JSON.stringify(b) }

function assertGalleryBase(row, base, desired, editId) {
  if (editId && row.lastGalleryEdit === editId) return
  const current = galleryState(row)
  if (base && sameGallery(current, base)) return
  if (desired && sameGallery(current, desired)) return
  throw Object.assign(new Error('Gallery changed since this edit. Open the latest product and save your intended photos again. Your old edit remains on this device.'), { status: 409, code: 'GALLERY_CONFLICT' })
}

function exactGallery(body) {
  const gallery = body.gallery
  if (!gallery || typeof gallery.cover !== 'string' || !Array.isArray(gallery.extras) || gallery.extras.length > 5 || gallery.extras.some(url => typeof url !== 'string')) {
    throw Object.assign(new Error('A complete product gallery is required.'), { status: 400 })
  }
  // Keep existing public links only. Binary uploads are carried in photos, so a
  // leftover data:/blob:/javascript: entry is dropped instead of failing the save.
  const safe = (url) => !UNSAFE_GALLERY_URL.test(url)
  const cover = normalizeGalleryUrl(gallery.cover)
  const extras = gallery.extras.map(normalizeGalleryUrl).filter(Boolean).filter(safe)
  return { cover: safe(cover) ? cover : '', extras }
}

function applyExactGallery(row, gallery, uploads = []) {
  const slots = [gallery.cover, ...gallery.extras]
  for (const photo of uploads) slots[photo.slot - 1] = photo.path
  const urls = slots.filter(Boolean)
  return { ...row, imageUrl: urls[0] || '', extraImageUrls: urls.slice(1), photoConfirmed: urls.length > 0, imageSource: urls.length ? 'GitHub Pages' : '', galleryCleared: urls.length === 0 }
}

async function handleSaveProduct(env, body, replaceGallery = false, protectedUpdate = false) {
  const incoming = stripSensitiveFields(body.product || body)
  const editId = protectedUpdate ? String(body.editId || '') : ''
  const base = protectedUpdate && body.baseGallery ? exactGallery({ gallery: body.baseGallery }) : null
  if (protectedUpdate && !editId) throw Object.assign(new Error('Edit ID is required.'), { status: 400 })
  // Metadata-only saves cannot overwrite any existing photo links.
  if (protectedUpdate) for (const key of ['imageUrl', 'extraImageUrls', 'galleryCleared', 'photoConfirmed', 'imageSource', 'driveFileId', 'lastGalleryEdit']) delete incoming[key]
  if (!incoming || !String(incoming.name || '').trim()) {
    const error = new Error('Product name is required.')
    error.status = 400
    throw error
  }
  const photos = Array.isArray(body.photos) ? body.photos : []
  const gallery = replaceGallery ? exactGallery(body) : null
  if (protectedUpdate && !gallery && photos.length) throw Object.assign(new Error('Photo uploads require a complete gallery.'), { status: 400 })
  if (gallery && (photos.length > 6 || photos.some(photo => !Number.isInteger(photo.slot) || photo.slot < 1 || photo.slot > 6))) throw Object.assign(new Error('Invalid gallery photo slot.'), { status: 400 })
  const saved = await writeProductsFile(env, (data) => {
    const rows = data.products
    let id = String(incoming.id || '').trim()
    let index = id ? rows.findIndex((row) => String(row.id) === id) : -1
    if (index < 0 && incoming.name) {
      const named = rows.findIndex((row) => String(row.name || '').trim().toLowerCase() === String(incoming.name).trim().toLowerCase())
      if (named >= 0) index = named
    }
    if (index < 0) {
      if (!/^BR-\d+$/i.test(id)) id = nextProductId(rows)
      let row = publicProductRow({ ...incoming, id, hidden: false })
      if (gallery && !photos.length) row = applyExactGallery(row, gallery)
      if (protectedUpdate && gallery) row.lastGalleryEdit = editId
      delete row.hidden
      rows.push(row)
      return { products: rows, id, row, created: true }
    }
    id = String(rows[index].id)
    if (protectedUpdate && gallery) assertGalleryBase(rows[index], base, photos.length ? null : gallery, editId)
    if (!protectedUpdate && (rows[index].galleryCleared || rows[index].lastGalleryEdit) && (photos.length || gallery)) throw Object.assign(new Error('This gallery has a newer protected edit. Reopen the product in the latest AI Hub.'), { status: 409, code: 'GALLERY_CONFLICT' })
    if (!protectedUpdate && !gallery && !photos.length) for (const key of ['imageUrl', 'extraImageUrls', 'galleryCleared', 'photoConfirmed', 'imageSource']) delete incoming[key]
    // New products need an ID reservation. Existing products can publish their
    // fields and photo links together once all the uploads have succeeded.
    if (photos.length) return { products: rows, id, row: rows[index], created: false }
    const wasHidden = Boolean(rows[index].hidden || rows[index].status === 'Hidden')
    let row = publicProductRow({ ...incoming, id, hidden: wasHidden }, rows[index])
    if (gallery) row = applyExactGallery(row, gallery)
    if (protectedUpdate && gallery) row.lastGalleryEdit = editId
    if (wasHidden) {
      row.hidden = true
      row.status = 'Hidden'
    } else {
      delete row.hidden
    }
    rows[index] = { ...rows[index], ...row }
    rows[index] = stripSensitiveFields(rows[index])
    if (wasHidden) {
      rows[index].hidden = true
      rows[index].status = 'Hidden'
    }
    return { products: rows, id, row: rows[index], created: false }
  }, `hub: save product ${incoming.name}`)

  let row = saved.row
  if (photos.length) {
    const uploaded = await savePhotos(env, 'product', saved.id, photos, Boolean(gallery))
    const attached = await writeProductsFile(env, (data) => {
      const rows = data.products
      const index = rows.findIndex((item) => String(item.id) === saved.id)
      if (index < 0) throw new Error('Product no longer exists. Its photos could not be attached.')
      if (protectedUpdate && gallery) assertGalleryBase(rows[index], base, null, editId)
      if (!protectedUpdate && (rows[index].galleryCleared || rows[index].lastGalleryEdit)) throw Object.assign(new Error('This gallery has changed. Reopen the product.'), { status: 409, code: 'GALLERY_CONFLICT' })
      const wasHidden = Boolean(rows[index].hidden || rows[index].status === 'Hidden')
      let updated = publicProductRow({ ...incoming, id: saved.id, hidden: wasHidden }, rows[index])
      const extras = [...(updated.extraImageUrls || [])]
      for (const item of uploaded) {
        if (item.slot <= 1) updated.imageUrl = item.path
        else extras[item.slot - 2] = item.path
      }
      updated.extraImageUrls = extras.filter(Boolean)
      updated.imageSource = 'GitHub Pages'
      updated.photoConfirmed = Boolean(updated.imageUrl || updated.extraImageUrls.length)
      updated.galleryCleared = false
      if (gallery) updated = applyExactGallery(updated, gallery, uploaded)
      if (protectedUpdate && gallery) updated.lastGalleryEdit = editId
      rows[index] = stripSensitiveFields({ ...rows[index], ...updated })
      if (wasHidden) {
        rows[index].hidden = true
        rows[index].status = 'Hidden'
      } else {
        delete rows[index].hidden
      }
      return { products: rows, row: rows[index] }
    }, `hub: attach photos ${saved.id}`)
    row = attached.row
  }
  return { ok: true, id: saved.id, created: saved.created, imageUrl: row.imageUrl || '', extraImageUrls: row.extraImageUrls || [], ...(gallery ? { galleryReplaced: true, galleryCleared: row.galleryCleared === true } : {}), ...(protectedUpdate ? { protectedUpdate: true } : {}) }
}

async function handleDeleteProduct(env, body) {
  const id = String(body.id || body.productId || '').trim()
  if (!id) {
    const error = new Error('Product id is required.')
    error.status = 400
    throw error
  }
  await writeProductsFile(env, (data) => {
    const rows = data.products
    const index = rows.findIndex((row) => String(row.id) === id)
    if (index >= 0) {
      rows[index] = stripSensitiveFields({ ...rows[index], hidden: true, status: 'Hidden' })
    } else {
      rows.push(stripSensitiveFields({ id, name: body.name || id, hidden: true, status: 'Hidden', category: '', sourceStatus: 'Hub edit' }))
    }
    return { products: rows, id }
  }, `hub: hide product ${id}`)
  return { ok: true, id, hidden: true }
}

async function handleImage(env, body) {
  const kind = body.kind === 'kol' || body.kind === 'marketing' ? 'marketing' : 'product'
  const id = String(body.id || body.productId || body.campaignId || '').trim()
  if (!id) {
    const error = new Error('Photo id is required.')
    error.status = 400
    throw error
  }
  const photos = Array.isArray(body.photos) ? body.photos : [body]
  const uploaded = await savePhotos(env, kind, id, photos)
  if (kind === 'marketing' && uploaded[0]) {
    const filePath = env.TOOLS_PATH || 'marketing-tools.json'
    await withShaRetry(async () => {
      const file = await getRepoFile(env, filePath)
      const data = file.exists ? JSON.parse(file.text) : { count: 0, tools: [] }
      const tools = Array.isArray(data.tools) ? data.tools : []
      const index = tools.findIndex((tool) => String(tool.id) === id)
      const imageUrl = uploaded.find((item) => item.slot <= 1)?.path || uploaded[0].path
      const extraImageUrls = uploaded.filter((item) => item.slot > 1).map((item) => item.path)
      if (index >= 0) {
        tools[index] = stripSensitiveFields({ ...tools[index], imageUrl, extraImageUrls: extraImageUrls.length ? extraImageUrls : tools[index].extraImageUrls })
      } else if (body.campaign) {
        const campaign = stripSensitiveFields({ ...body.campaign, id, imageUrl, extraImageUrls })
        tools.push(campaign)
      }
      data.tools = tools
      data.count = tools.length
      data.exportedAt = new Date().toISOString()
      await putRepoFile(env, filePath, textToBase64(`${JSON.stringify(data, null, 2)}\n`), `hub: campaign photo ${id}`, file.sha)
    })
  }
  return { ok: true, id, files: uploaded }
}

// Upsert a KOL Sabah directory record into kol.json. Rate is part of the
// existing public directory schema (not an internal product price), so it is
// kept. Only the known KOL fields are written; any other key is ignored.
const KOL_DIRECTORY_FIELDS = ['name', 'handle', 'niche', 'location', 'tiktok', 'instagram', 'facebook', 'youtube', 'followers', 'businessContact', 'source', 'notes', 'image', 'rate']

async function handleSaveKol(env, body) {
  const record = body.kol || body
  const kol = {}
  for (const field of KOL_DIRECTORY_FIELDS) kol[field] = String(record?.[field] ?? '').trim()
  if (!kol.name) {
    const error = new Error('KOL name is required.')
    error.status = 400
    throw error
  }
  if (/^(data:|blob:)/i.test(kol.image)) kol.image = ''
  const filePath = env.KOLS_PATH || 'kol.json'
  await withShaRetry(async () => {
    const file = await getRepoFile(env, filePath)
    const data = file.exists ? JSON.parse(file.text) : { count: 0, kols: [] }
    const kols = Array.isArray(data.kols) ? data.kols : []
    const key = kol.name.toLowerCase()
    const index = kols.findIndex((item) => String(item?.name || '').trim().toLowerCase() === key)
    if (index >= 0) {
      const previous = kols[index]
      const next = { ...previous, name: previous.name || kol.name }
      for (const field of KOL_DIRECTORY_FIELDS) {
        if (field === 'name') continue
        if (kol[field] !== '') next[field] = kol[field]
      }
      kols[index] = next
    } else kols.push(kol)
    data.kols = kols
    data.count = kols.length
    data.exportedAt = new Date().toISOString()
    await putRepoFile(env, filePath, textToBase64(`${JSON.stringify(data, null, 2)}\n`), `hub: kol ${kol.name}`, file.sha)
  })
  return { ok: true, name: kol.name }
}

async function handleSync(env, body) {
  const results = { products: [], deleted: [], photos: [] }
  for (const product of body.products || []) {
    results.products.push(await handleSaveProduct(env, { product, photos: product.photos || [] }))
  }
  for (const id of body.deletedIds || []) {
    results.deleted.push(await handleDeleteProduct(env, { id }))
  }
  for (const photo of body.photos || []) {
    results.photos.push(await handleImage(env, photo))
  }
  return { ok: true, ...results }
}

async function authorize(request, env) {
  if (!env.WORKSPACE_KEY) {
    const error = new Error('Workspace key is not configured.')
    error.status = 503
    throw error
  }
  const provided = readWorkspaceKey(request)
  if (!provided || !timingSafeEqual(provided, env.WORKSPACE_KEY)) {
    const error = new Error('Unauthorized.')
    error.status = 401
    throw error
  }
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      if (!originAllowed(request) && request.headers.get('Origin')) {
        return new Response(null, { status: 403 })
      }
      return new Response(null, { status: 204, headers: corsHeaders() })
    }
    if (request.headers.get('Origin') && !originAllowed(request)) {
      return json({ error: 'Origin is not allowed.' }, 403)
    }
    const url = new URL(request.url)
    const path = url.pathname.replace(/\/+$/, '') || '/'
    try {
      if (path === '/v1/data/files' || path.startsWith('/v1/data/files/blob/')) {
        if (!['GET', 'PUT', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405)
        await authorize(request, env)
        if (path === '/v1/data/files') {
          if (request.method === 'GET') return json(await handleFilesGet(env))
          return json(await handleFilesMerge(env, await request.json().catch(() => ({}))))
        }
        const fileId = decodeURIComponent(path.slice('/v1/data/files/blob/'.length))
        if (request.method === 'GET') {
          const blob = await handleFilesBlobGet(env, fileId)
          return new Response(blob.bytes, {
            status: 200,
            headers: { 'Content-Type': blob.mime || 'image/webp', 'Cache-Control': 'no-store', ...corsHeaders() },
          })
        }
        return json(await handleFilesBlobPut(env, fileId, await request.json().catch(() => ({}))))
      }
      if (path === '/v1/data/campaigns' || path.startsWith('/v1/data/campaigns/blob/')) {
        if (!['GET', 'PUT', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405)
        await authorize(request, env)
        if (path === '/v1/data/campaigns') {
          if (request.method === 'GET') return json(await handleCampaignsGet(env))
          return json(await handleCampaignsMerge(env, await request.json().catch(() => ({}))))
        }
        const photoId = decodeURIComponent(path.slice('/v1/data/campaigns/blob/'.length))
        if (request.method === 'GET') {
          const blob = await handleCampaignsBlobGet(env, photoId)
          return new Response(blob.bytes, {
            status: 200,
            headers: { 'Content-Type': blob.mime || 'image/webp', 'Cache-Control': 'no-store', ...corsHeaders() },
          })
        }
        return json(await handleCampaignsBlobPut(env, photoId, await request.json().catch(() => ({}))))
      }
      // Shared Calendar Planner: GET reads it, PUT (or POST) merges changes item by item.
      if (path === '/v1/data/planner') {
        if (!['GET', 'PUT', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405)
        await authorize(request, env)
        if (request.method === 'GET') return json(await handlePlannerGet(env))
        return json(await handlePlannerMerge(env, await request.json().catch(() => ({}))))
      }
      // Shared Content Studio records and Idea Vault ideas: GET reads, PUT/POST merges item by item.
      if (path === '/v1/data/content' || path === '/v1/data/idea-vault' || path === '/v1/data/workspace-notes') {
        if (!['GET', 'PUT', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405)
        await authorize(request, env)
        const docKey = path === '/v1/data/content' ? SHARED_CONTENT_KEY : path === '/v1/data/idea-vault' ? SHARED_IDEAS_KEY : SHARED_WORKSPACE_NOTES_KEY
        if (request.method === 'GET') return json(await handleRecordListGet(env, docKey))
        return json(await handleRecordListMerge(env, docKey, await request.json().catch(() => ({}))))
      }
      // Shared notification "read" list: GET reads it, PUT (or POST) adds read marks (union).
      if (path === '/v1/data/notification-read') {
        if (!['GET', 'PUT', 'POST'].includes(request.method)) return json({ error: 'Method not allowed.' }, 405)
        await authorize(request, env)
        if (request.method === 'GET') return json(await handleReadGet(env))
        return json(await handleReadMerge(env, await request.json().catch(() => ({}))))
      }
      if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)
      await authorize(request, env)
      const body = await request.json().catch(() => ({}))
      if (path === '/v1/product/update') return json(await handleSaveProduct(env, body, Boolean(body.gallery), true))
      if (path === '/v1/product/gallery') return json(await handleSaveProduct(env, body, true))
      if (path === '/v1/product' || path === '/product') return json(await handleSaveProduct(env, body))
      if (path === '/v1/product/delete' || path === '/product/delete') return json(await handleDeleteProduct(env, body))
      if (path === '/v1/image' || path === '/image') return json(await handleImage(env, body))
      if (path === '/v1/sync' || path === '/sync') return json(await handleSync(env, body))
      if (path === '/v1/push/config') return json(await handlePushConfig(env))
      if (path === '/v1/push/subscribe') return json(await handlePushSubscribe(env, body))
      if (path === '/v1/push/unsubscribe') return json(await handlePushUnsubscribe(env, body))
      if (path === '/v1/push/mute') return json(await handlePushMute(env, body))
      if (path === '/v1/push/test') return json(await handlePushTest(env))
      if (path === '/v1/planner/sync') return json(await handlePlannerSync(env, body))
      if (path === '/v1/kol') return json(await handleSaveKol(env, body))
      return json({ error: 'Not found.' }, 404)
    } catch (error) {
      const status = error.status && error.status >= 400 ? error.status : 500
      return json({ error: error.message || 'Save failed.', ...(error.code === 'GALLERY_CONFLICT' ? { code: error.code } : {}) }, status)
    }
  },
  // Cron Trigger (wrangler.toml): Calendar Planner phone reminders every 5 minutes.
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(runReminderCron(env).catch(() => {}))
  },
}
