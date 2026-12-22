// Phone push for Calendar Planner reminders (Michelle, 4 Dec 2026).
// Uses the same on-device Worker URL + workspace key as GitHub save. The public
// VAPID key comes from the Worker (or VITE_VAPID_PUBLIC_KEY); no secret lives here.
// Only a small snapshot (id, title, date, time, kind, timezone) is sent to the
// Worker's private storage; note text and checklists never leave the device.
import { isGithubAutosaveActive, readGithubSaveSettings } from './githubAutosave.js'
import { buildPlannerSnapshot, REMINDER_TZ, REMINDER_TZ_OFFSET_MINUTES } from './reminderSchedule.js'
import { readNotificationPrefs } from './notificationPrefs.js'
import { b64urlToBytes } from '../../worker/github-save/src/webpush.js'
import { sharedPlannerActive } from './plannerSync.js'

export const PUSH_ACTIVE_KEY = 'brutti-push-active-v1'
export const PUSH_STATUS_EVENT = 'brutti:push-status'
const PLANS_KEY = 'brutti-plans-v2'
const LAST_SYNC_KEY = 'brutti-push-planner-hash-v1'
const MUTED_KEY = 'brutti-push-muted-v1'
const SYNC_DELAY_MS = 1500

let syncTimer = 0
let syncedThisLoad = false

const read = (key) => { try { return window.localStorage.getItem(key) } catch { return null } }
const write = (key, value) => { try { if (value == null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value) } catch { /* storage blocked */ } }
const announce = () => { try { window.dispatchEvent(new CustomEvent(PUSH_STATUS_EVENT)) } catch { /* no window */ } }

export const pushSupported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
export const isPushActive = () => read(PUSH_ACTIVE_KEY) === '1'
export const pushSyncConfigured = () => isGithubAutosaveActive()

// 'unsupported' | 'needs-setup' | 'off' | 'on'
export function pushStatus() {
  if (!pushSupported()) return 'unsupported'
  if (!pushSyncConfigured()) return 'needs-setup'
  return isPushActive() ? 'on' : 'off'
}

async function workerPost(path, body = {}) {
  const { url, key } = readGithubSaveSettings()
  if (!/^https:\/\//i.test(url) || !key) throw new Error('Set up GitHub save in Settings first.')
  const response = await fetch(`${url.replace(/\/+$/, '')}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Brutti-Workspace-Key': key },
    body: JSON.stringify(body),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `Worker error ${response.status}.`)
  return data
}

async function publicKey() {
  const fromBuild = import.meta.env?.VITE_VAPID_PUBLIC_KEY
  if (fromBuild) return fromBuild
  return (await workerPost('/v1/push/config')).publicKey
}

async function registration() {
  const base = import.meta.env?.BASE_URL || '/brutti-ai-marketing-hub/'
  return (await navigator.serviceWorker.getRegistration(base)) || navigator.serviceWorker.ready
}

const sameKey = (sub, key) => {
  try {
    const current = new Uint8Array(sub.options.applicationServerKey)
    return current.length === key.length && current.every((byte, index) => byte === key[index])
  } catch { return false }
}

export async function enablePush() {
  if (!pushSupported()) throw new Error('Push is not supported here. On iPhone, open the app from the Home Screen icon.')
  if (Notification.permission !== 'granted') throw new Error('Allow notifications first.')
  const key = b64urlToBytes(await publicKey())
  const reg = await registration()
  let sub = await reg.pushManager.getSubscription()
  if (sub && !sameKey(sub, key)) { await sub.unsubscribe().catch(() => {}); sub = null }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  const muted = !deviceRemindersOn()
  await workerPost('/v1/push/subscribe', { subscription: sub.toJSON(), ...(muted ? { muted: true } : {}) })
  write(PUSH_ACTIVE_KEY, '1')
  write(LAST_SYNC_KEY, null)
  write(MUTED_KEY, String(muted))
  announce()
  await syncPlannerNow({ force: true })
  return true
}

export async function disablePush() {
  write(PUSH_ACTIVE_KEY, null)
  announce()
  if (!pushSupported()) return
  try {
    const sub = await (await registration()).pushManager.getSubscription()
    if (sub) {
      await workerPost('/v1/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {})
      await sub.unsubscribe().catch(() => {})
    }
  } catch { /* already gone */ }
}

export async function sendTestPush() {
  return workerPost('/v1/push/test')
}

function readPlans() {
  try { const list = JSON.parse(read(PLANS_KEY) || '[]'); return Array.isArray(list) ? list : [] } catch { return [] }
}

function deviceZone() {
  try {
    return { tz: Intl.DateTimeFormat().resolvedOptions().timeZone || REMINDER_TZ, tzOffsetMinutes: -new Date().getTimezoneOffset() }
  } catch {
    return { tz: REMINDER_TZ, tzOffsetMinutes: REMINDER_TZ_OFFSET_MINUTES }
  }
}

// Reminders follow the same Settings switches as the in-app pop-ups.
export const deviceRemindersOn = (prefs = readNotificationPrefs()) => Boolean(prefs.enabled && prefs.calendar && !prefs.dnd && !prefs.systemOptOut)

export function plannerSnapshotForSync(plans = readPlans(), prefs = readNotificationPrefs()) {
  return buildPlannerSnapshot(deviceRemindersOn(prefs) ? plans : [], deviceZone())
}

// Shared planner on: the Worker already has every task. This device only says whether it
// wants reminders (mute), so its switches never change the task list for other devices.
async function syncMuteNow({ force = false } = {}) {
  const muted = !deviceRemindersOn()
  if (!force && read(MUTED_KEY) === String(muted)) return { skipped: true }
  if (!pushSupported()) return { skipped: true }
  const sub = await (await registration()).pushManager.getSubscription()
  if (!sub) return { skipped: true }
  await workerPost('/v1/push/mute', { endpoint: sub.endpoint, muted })
  write(MUTED_KEY, String(muted))
  return { ok: true, muted }
}

export async function syncPlannerNow({ force = false } = {}) {
  if (!isPushActive() || !pushSyncConfigured()) return { skipped: true }
  if (sharedPlannerActive()) return syncMuteNow({ force })
  // Older Worker without the shared planner: send this device's small snapshot as before.
  const snapshot = plannerSnapshotForSync()
  const hash = JSON.stringify(snapshot)
  if (!force && syncedThisLoad && read(LAST_SYNC_KEY) === hash) return { skipped: true }
  await workerPost('/v1/planner/sync', snapshot)
  syncedThisLoad = true
  write(LAST_SYNC_KEY, hash)
  return { ok: true, plans: snapshot.plans.length }
}

// Called after every planner save/delete and on app open. Debounced; never throws.
export function schedulePlannerSync() {
  if (typeof window === 'undefined' || !isPushActive()) return
  window.clearTimeout(syncTimer)
  syncTimer = window.setTimeout(() => { syncPlannerNow().catch(() => {}) }, SYNC_DELAY_MS)
}
