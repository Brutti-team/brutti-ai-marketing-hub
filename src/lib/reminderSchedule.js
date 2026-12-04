// Calendar Planner reminder timing, shared by the app (in-app pop-ups) and the
// Cloudflare Worker (phone push). Pure functions only: no window, no storage.
// Michelle (4 Dec 2026): remind at each task's own time; a task with no time
// reminds at 08:00 that day; no evening-before reminder. Timezone Asia/Kuching.
import { parsePlanObjective } from './plannerNote.js'

export const DEFAULT_REMINDER_TIME = '08:00'
export const REMINDER_TZ = 'Asia/Kuching'
export const REMINDER_TZ_OFFSET_MINUTES = 480
export const MAX_SNAPSHOT_PLANS = 500

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/
const HM = /^([01]\d|2[0-3]):([0-5]\d)$/
const KINDS = ['Event', 'Posting', 'Task']

const cleanText = (value, max) => Array.from(String(value ?? ''), (ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? ' ' : ch)).join('').trim().slice(0, max)

// The small, private shape that leaves the device: no note text, no checklist.
export function snapshotPlan(plan) {
  if (!plan || plan.id == null || !DATE_KEY.test(String(plan.date || ''))) return null
  const title = cleanText(plan.title, 120)
  if (!title) return null
  const parsed = parsePlanObjective(plan.objective)
  const time = HM.test(String(plan.time || '')) ? plan.time : (HM.test(parsed.time) ? parsed.time : '')
  const kindRaw = KINDS.includes(plan.noteKind) ? plan.noteKind : parsed.kind
  return { id: cleanText(plan.id, 80), title, date: plan.date, time, kind: KINDS.includes(kindRaw) ? kindRaw : '' }
}

export function buildPlannerSnapshot(plans, { tz = REMINDER_TZ, tzOffsetMinutes = REMINDER_TZ_OFFSET_MINUTES } = {}) {
  const list = (Array.isArray(plans) ? plans : []).map(snapshotPlan).filter(Boolean).slice(0, MAX_SNAPSHOT_PLANS)
  return { tz: cleanText(tz, 64) || REMINDER_TZ, tzOffsetMinutes: normalizeOffset(tzOffsetMinutes), plans: list }
}

export function normalizeOffset(value) {
  const n = Number(value)
  return Number.isFinite(n) && Math.abs(n) <= 14 * 60 ? Math.round(n) : REMINDER_TZ_OFFSET_MINUTES
}

// Validate a snapshot that arrived from the network (Worker side).
export function sanitizeSnapshot(body) {
  const source = body && typeof body === 'object' ? body : {}
  return buildPlannerSnapshot(source.plans, { tz: source.tz, tzOffsetMinutes: source.tzOffsetMinutes })
}

export const reminderTime = (item) => (HM.test(String(item?.time || '')) ? item.time : DEFAULT_REMINDER_TIME)

// Epoch ms of the reminder, reading date + time as wall-clock time at the given UTC offset.
export function reminderDueAt(item, tzOffsetMinutes = REMINDER_TZ_OFFSET_MINUTES) {
  if (!item || !DATE_KEY.test(String(item.date || ''))) return NaN
  const [y, m, d] = item.date.split('-').map(Number)
  const [h, min] = reminderTime(item).split(':').map(Number)
  return Date.UTC(y, m - 1, d, h, min) - normalizeOffset(tzOffsetMinutes) * 60000
}

// One key per task per scheduled moment, so editing the date/time sends a fresh reminder.
export const reminderKey = (item) => `${item.id}@${item.date}T${reminderTime(item)}`

// Reminders whose time has come within the last `windowMs` (default 60 minutes).
export function dueReminders(items, now = Date.now(), { tzOffsetMinutes = REMINDER_TZ_OFFSET_MINUTES, windowMs = 60 * 60000 } = {}) {
  const out = []
  ;(Array.isArray(items) ? items : []).forEach((item) => {
    const at = reminderDueAt(item, tzOffsetMinutes)
    if (!Number.isFinite(at) || now < at || now - at > windowMs) return
    out.push({ ...item, dueAt: at, key: reminderKey(item), hasTime: HM.test(String(item.time || '')) })
  })
  return out.sort((a, b) => a.dueAt - b.dueAt)
}

const hour12 = (h) => ((h + 11) % 12) + 1
export function reminderBody(item) {
  if (HM.test(String(item?.time || ''))) {
    const [h, m] = item.time.split(':').map(Number)
    return `${hour12(h)}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'} · Calendar Planner`
  }
  return 'Hari ini · Calendar Planner'
}
