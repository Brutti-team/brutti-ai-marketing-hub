// Shared workspace notes & metadata across laptop and phone (22 Dec 2026):
//   - Content Direction notes (brutti-content-direction-v1)
//   - KOL Approach template sender & selected campaign picks (brutti-kol-approach-sender-v1, brutti-kol-template-campaign-v1:*)
//   - Asset Library metadata & hidden list (brutti-asset-library-metadata-v1, brutti-asset-library-hidden-v1)
// Uses the same Worker KV per-item merge + tombstone engine as Content Studio and Idea Vault.
import { readGithubSaveSettings } from './githubAutosave.js'
import { USE_GITHUB_AUTOSAVE } from './dataSource.js'
import { createRecordListSync } from './recordListSync.js'
import { mergeSharedIntoLocal } from './recordListShared.js'

export const WORKSPACE_NOTES_SYNC_STATE_KEY = 'brutti-workspace-notes-sync-v1'
export const WORKSPACE_NOTES_SYNC_EVENT = 'brutti:workspace-notes-sync'
export const WORKSPACE_NOTES_CHANGED_EVENT = 'brutti:workspace-notes-changed'

const DIRECTION_KEY = 'brutti-content-direction-v1'
const KOL_SENDER_KEY = 'brutti-kol-approach-sender-v1'
const KOL_PICK_PREFIX = 'brutti-kol-template-campaign-v1:'
const ASSET_META_KEY = 'brutti-asset-library-metadata-v1'
const ASSET_HIDDEN_KEY = 'brutti-asset-library-hidden-v1'

function safeJson(storage, key, fallback) {
  try {
    const raw = JSON.parse(storage.getItem(key) || 'null')
    return raw == null ? fallback : raw
  } catch { return fallback }
}

export function readLocalWorkspaceNotes(storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return []
  const items = []
  const directions = safeJson(storage, DIRECTION_KEY, {})
  if (directions && typeof directions === 'object' && !Array.isArray(directions)) {
    for (const [k, v] of Object.entries(directions)) {
      if (k && typeof v === 'string' && v.trim()) items.push({ id: `dir:${k}`, kind: 'content-direction', key: k, value: v })
    }
  }
  try {
    const sender = String(storage.getItem(KOL_SENDER_KEY) || '').trim()
    if (sender) items.push({ id: 'kol-sender', kind: 'kol-sender', key: 'sender', value: sender })
  } catch { /* ignore */ }
  try {
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i)
      if (!k || !k.startsWith(KOL_PICK_PREFIX)) continue
      const val = String(storage.getItem(k) || '')
      const suffix = k.slice(KOL_PICK_PREFIX.length)
      if (suffix && val) items.push({ id: `kol-pick:${suffix}`, kind: 'kol-pick', key: suffix, value: val })
    }
  } catch { /* ignore */ }
  const assetMeta = safeJson(storage, ASSET_META_KEY, {})
  if (assetMeta && typeof assetMeta === 'object' && !Array.isArray(assetMeta)) {
    for (const [k, v] of Object.entries(assetMeta)) {
      if (k && v && typeof v === 'object') items.push({ id: `asset-meta:${k}`, kind: 'asset-meta', key: k, value: v })
    }
  }
  const assetHidden = safeJson(storage, ASSET_HIDDEN_KEY, [])
  if (Array.isArray(assetHidden)) {
    for (const k of assetHidden) {
      const clean = String(k || '').trim()
      if (clean) items.push({ id: `asset-hidden:${clean}`, kind: 'asset-hidden', key: clean, value: true })
    }
  }
  return items
}

export function writeLocalWorkspaceNotes(items, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  if (!storage) return
  const directions = {}
  let sender = ''
  const kolPicks = new Map()
  const assetMeta = {}
  const assetHidden = new Set()

  for (const row of Array.isArray(items) ? items : []) {
    if (!row || typeof row !== 'object') continue
    if (row.kind === 'content-direction' && row.key && typeof row.value === 'string') directions[row.key] = row.value
    else if (row.kind === 'kol-sender' && typeof row.value === 'string') sender = row.value
    else if (row.kind === 'kol-pick' && row.key && typeof row.value === 'string') kolPicks.set(row.key, row.value)
    else if (row.kind === 'asset-meta' && row.key && row.value && typeof row.value === 'object') assetMeta[row.key] = row.value
    else if (row.kind === 'asset-hidden' && row.key) assetHidden.add(String(row.key))
  }

  try {
    if (Object.keys(directions).length || storage.getItem(DIRECTION_KEY) !== null) {
      storage.setItem(DIRECTION_KEY, JSON.stringify(directions))
      if (typeof window !== 'undefined') window.__bruttiContentDirections = directions
    }
  } catch { /* storage full */ }
  try {
    if (sender) storage.setItem(KOL_SENDER_KEY, sender)
    else if (storage.getItem(KOL_SENDER_KEY) !== null) storage.removeItem(KOL_SENDER_KEY)
  } catch { /* ignore */ }
  try {
    const existingPickKeys = []
    for (let i = 0; i < storage.length; i += 1) {
      const k = storage.key(i)
      if (k && k.startsWith(KOL_PICK_PREFIX)) existingPickKeys.push(k)
    }
    for (const k of existingPickKeys) {
      const suffix = k.slice(KOL_PICK_PREFIX.length)
      if (!kolPicks.has(suffix)) storage.removeItem(k)
    }
    for (const [suffix, val] of kolPicks) storage.setItem(`${KOL_PICK_PREFIX}${suffix}`, val)
  } catch { /* ignore */ }
  try {
    if (Object.keys(assetMeta).length || storage.getItem(ASSET_META_KEY) !== null) {
      storage.setItem(ASSET_META_KEY, JSON.stringify(assetMeta))
    }
  } catch { /* ignore */ }
  try {
    if (assetHidden.size || storage.getItem(ASSET_HIDDEN_KEY) !== null) {
      storage.setItem(ASSET_HIDDEN_KEY, JSON.stringify([...assetHidden]))
    }
  } catch { /* ignore */ }
}

export function applyWorkspaceNotesShared(payload, storage = typeof window !== 'undefined' ? window.localStorage : null) {
  const current = readLocalWorkspaceNotes(storage)
  const next = mergeSharedIntoLocal(current, payload)
  if (JSON.stringify(next) === JSON.stringify(current)) return
  writeLocalWorkspaceNotes(next, storage)
  try { window.dispatchEvent(new CustomEvent(WORKSPACE_NOTES_CHANGED_EVENT, { detail: { source: 'sync' } })) } catch { /* no window */ }
}

export function notifyWorkspaceNotesChanged() {
  try { window.dispatchEvent(new CustomEvent(WORKSPACE_NOTES_CHANGED_EVENT, { detail: { source: 'local' } })) } catch { /* no window */ }
}

let shared = null
export function workspaceNotesSync() {
  if (!shared) {
    shared = createRecordListSync({
      storage: window.localStorage,
      fetchImpl: (...args) => window.fetch(...args),
      settings: () => (USE_GITHUB_AUTOSAVE ? readGithubSaveSettings() : {}),
      path: '/v1/data/workspace-notes',
      stateKey: WORKSPACE_NOTES_SYNC_STATE_KEY,
      eventName: WORKSPACE_NOTES_SYNC_EVENT,
      massDeleteLimit: 8,
      online: () => typeof navigator === 'undefined' || navigator.onLine !== false,
    })
  }
  return shared
}
