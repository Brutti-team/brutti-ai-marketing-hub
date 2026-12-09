// Planner note text format, stored in the plan's existing Objective field (no new column):
//   @HH:MM #Event <free note text>
//   [ ] open item
//   [x] done item
// The optional "@HH:MM " time prefix comes first, then an optional kind mark
// (Michelle, 26 Nov 2026). Checklist lines are always the trailing lines.
// Kinds (Michelle, 7 Dec 2026): Task, Content, Event, Reminder; Cuti added 9 Dec 2026. Older marks
// (#Posting and former Status values) are still recognised and mapped, so
// existing shared-planner rows are not lost.
const TIME_PREFIX = /^@(\d{2}:\d{2})\s?/
const KIND_MARK = /^#(Event|Posting|Task|Content|Reminder|Cuti)\s?/
const ITEM_LINE = /^\[( |x|X)\]\s?(.*)$/

// 'Cuti' (Leave) added for Michelle's own leave / company off days (BD-84, 9 Dec 2026). Shown with holiday styling.
export const PLAN_ITEM_TYPES = ['Task', 'Content', 'Event', 'Reminder', 'Cuti']
export const DEFAULT_PLAN_ITEM_TYPE = 'Task'
export const NOTE_KINDS = PLAN_ITEM_TYPES

const LEGACY_TYPE_MAP = {
  Posting: 'Content',
  Idea: 'Content',
  Draft: 'Content',
  Review: 'Content',
  Approved: 'Content',
  Scheduled: 'Content',
  Published: 'Content',
}

export function normalizePlanItemType(value) {
  const raw = String(value || '').trim()
  if (PLAN_ITEM_TYPES.includes(raw)) return raw
  return LEGACY_TYPE_MAP[raw] || ''
}

// Prefer the calendar kind, then the #Kind mark in notes, then the old Status field.
export function planItemType(plan) {
  return normalizePlanItemType(plan?.noteKind)
    || normalizePlanItemType(parsePlanObjective(plan?.objective).kind)
    || normalizePlanItemType(plan?.status)
    || ''
}

export function planItemTypeLabel(plan) {
  return planItemType(plan) || String(plan?.noteKind || plan?.status || '').trim()
}

export function planTypeSelectOptions(current) {
  const raw = String(current || '').trim()
  const normalized = normalizePlanItemType(raw) || raw
  if (!normalized || PLAN_ITEM_TYPES.includes(normalized)) return [...PLAN_ITEM_TYPES]
  return [normalized, ...PLAN_ITEM_TYPES]
}

export function parsePlanObjective(raw) {
  let text = String(raw || '')
  const match = text.match(TIME_PREFIX)
  const time = match ? match[1] : ''
  if (match) text = text.slice(match[0].length)
  const kindMatch = text.match(KIND_MARK)
  const kind = kindMatch ? kindMatch[1] : ''
  if (kindMatch) text = text.slice(kindMatch[0].length)
  const lines = text.split('\n')
  const items = []
  while (lines.length && ITEM_LINE.test(lines[lines.length - 1])) {
    const [, mark, label] = lines.pop().match(ITEM_LINE)
    items.unshift({ text: label, done: mark !== ' ' })
  }
  return { time, kind, note: lines.join('\n'), items }
}

export function buildPlanObjective({ time = '', kind = '', note = '', items = [] }) {
  const lines = items.filter((item) => String(item.text || '').trim()).map((item) => `[${item.done ? 'x' : ' '}] ${String(item.text).trim()}`)
  const body = lines.length ? `${note.trim() ? note.trim() : ''}${note.trim() ? '\n' : ''}${lines.join('\n')}` : note.trim()
  const mark = normalizePlanItemType(kind) || (PLAN_ITEM_TYPES.includes(kind) ? kind : '')
  const prefix = `${time ? `@${time} ` : ''}${mark ? `#${mark} ` : ''}`
  return `${prefix}${body}`.trim()
}

export const checklistProgress = (items) => ({ done: items.filter((item) => item.done).length, total: items.length })

// Keep status, noteKind and the #Kind mark in the note in step. Does not rewrite
// existing shared copies on load — only the next save applies the mapping.
export function withPlanItemType(plan, type = planItemType(plan) || DEFAULT_PLAN_ITEM_TYPE) {
  if (!plan || typeof plan !== 'object') return plan
  const next = normalizePlanItemType(type) || String(type || '').trim() || DEFAULT_PLAN_ITEM_TYPE
  const parts = parsePlanObjective(plan.objective)
  const kind = PLAN_ITEM_TYPES.includes(next) ? next : parts.kind
  return { ...plan, status: next, noteKind: next, objective: buildPlanObjective({ ...parts, kind }) }
}
