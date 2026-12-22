// BD-84: Malaysian + Sabah holidays load from the static JSON, and the planner Type "Cuti" round-trips.
import assert from 'node:assert/strict'
import { HOLIDAYS_MY, HOLIDAY_SOURCES, holidaysOn, holidayName, holidayShortName } from '../src/lib/holidaysMy.js'
import { PLAN_ITEM_TYPES, buildPlanObjective, parsePlanObjective, planItemType, planTypeSelectOptions, withPlanItemType } from '../src/lib/plannerNote.js'

const sourceIds = new Set(HOLIDAY_SOURCES.map((source) => source.id))
assert.ok(HOLIDAY_SOURCES.length >= 3 && HOLIDAY_SOURCES.every((source) => /^https:\/\//.test(source.url)), 'sources recorded with URLs')
for (const item of HOLIDAYS_MY) {
  assert.match(item.date, /^20(26|27)-\d{2}-\d{2}$/, `date in 2026/2027: ${item.date}`)
  const parsed = new Date(`${item.date}T00:00:00Z`)
  assert.equal(parsed.toISOString().slice(0, 10), item.date, `real calendar date: ${item.date}`)
  assert.ok(item.bm && item.en, `names present: ${item.date}`)
  assert.ok(['national', 'sabah'].includes(item.scope), `scope: ${item.date}`)
  assert.equal(typeof item.estimated, 'boolean')
  assert.ok(item.sources.length && item.sources.every((id) => sourceIds.has(id)), `known sources: ${item.date}`)
}
for (const year of ['2026', '2027']) {
  assert.ok(HOLIDAYS_MY.filter((item) => item.date.startsWith(year)).length >= 18, `${year} has the full list`)
}
const names = (date) => holidaysOn(date).map((item) => item.bm)
assert.deepEqual(names('2026-12-24'), ['Christmas Eve'])
assert.deepEqual(names('2026-12-25'), ['Hari Krismas'])
assert.deepEqual(names('2027-05-30'), ['Pesta Kaamatan'])
assert.deepEqual(names('2027-05-31'), ['Pesta Kaamatan (Hari Kedua)'])
assert.deepEqual(names('2026-05-31'), ['Pesta Kaamatan (Hari Kedua)', 'Hari Wesak'])
assert.deepEqual(names('2026-03-30'), ['Hari Jadi Yang di-Pertua Negeri Sabah'])
assert.deepEqual(names('2027-06-07'), ['Hari Keputeraan Rasmi SPB Yang di-Pertuan Agong'], 'Agong birthday 2027 per Sabah gazette amendment')
assert.deepEqual(names('2027-06-01'), [])
assert.deepEqual(names('2026-12-10'), [])
assert.equal(holidaysOn('2027-03-10')[0].estimated, true, 'Hari Raya Puasa 2027 is marked subject to change')
assert.equal(holidaysOn('2027-10-28')[0].estimated, true, 'Deepavali 2027 is marked subject to change')
assert.equal(holidaysOn('2026-12-25')[0].estimated, false)
assert.equal(holidayName(holidaysOn('2026-12-25')[0], 'en'), 'Christmas Day')
assert.equal(holidayShortName(holidaysOn('2027-05-31')[0], 'bm'), 'Kaamatan 2')

// Type "Cuti" (Leave)
assert.deepEqual(PLAN_ITEM_TYPES, ['Task', 'Content', 'Event', 'Reminder', 'Cuti'])
assert.deepEqual(planTypeSelectOptions('Task'), PLAN_ITEM_TYPES)
const objective = buildPlanObjective({ time: '09:00', kind: 'Cuti', note: 'Cuti syarikat', items: [] })
assert.equal(objective, '@09:00 #Cuti Cuti syarikat')
assert.equal(parsePlanObjective(objective).kind, 'Cuti')
const saved = withPlanItemType({ id: 5, title: 'Cuti Michelle', date: '2026-12-28', noteKind: 'Task', status: 'Task', objective: '' }, 'Cuti')
assert.equal(saved.noteKind, 'Cuti')
assert.equal(planItemType(saved), 'Cuti')
// Existing kinds unchanged
assert.equal(planItemType({ objective: '#Reminder call' }), 'Reminder')
assert.equal(planItemType({ objective: '#Posting x' }), 'Content')

console.log(`planner-holidays-smoke: ok (${HOLIDAYS_MY.length} holidays)`)
