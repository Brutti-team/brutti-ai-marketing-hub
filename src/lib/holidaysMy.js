// Malaysian + Sabah public holidays for the Calendar Planner (BD-84, Michelle 9 Dec 2026).
// Data is a static JSON bundled with the app (src/data/holidays-my.json); sources are recorded there.
// No API key and no runtime network call.
import data from '../data/holidays-my.json' with { type: 'json' }

export const HOLIDAY_SOURCES = Array.isArray(data.sources) ? data.sources : []
export const HOLIDAYS_MY = (Array.isArray(data.holidays) ? data.holidays : [])
  .filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(String(item?.date || '')))
  .slice()
  .sort((a, b) => a.date.localeCompare(b.date))

const byDate = HOLIDAYS_MY.reduce((map, item) => {
  (map[item.date] = map[item.date] || []).push(item)
  return map
}, {})

export function holidaysOn(dateKey) {
  return byDate[String(dateKey || '')] || []
}

export function holidayName(holiday, language = 'bm') {
  if (!holiday) return ''
  return (language === 'en' ? holiday.en || holiday.bm : holiday.bm || holiday.en) || ''
}

// Short label for the narrow phone cells (e.g. "Pesta Kaamatan (Hari Kedua)" -> "Kaamatan 2").
const SHORT_BM = [
  [/^Christmas Eve/, 'Malam Krismas'],
  [/^Pesta Kaamatan \(Hari Kedua\)/, 'Kaamatan 2'],
  [/^Pesta Kaamatan/, 'Kaamatan'],
  [/^Tahun Baharu Cina \(Hari Kedua\)/, 'TB Cina 2'],
  [/^Tahun Baharu Cina/, 'TB Cina'],
  [/^Tahun Baharu/, 'Tahun Baharu'],
  [/^Cuti Tambahan Hari Raya Puasa/, 'Cuti Tbh Raya'],
  [/^Hari Raya Puasa \(Hari Kedua\)/, 'Raya 2'],
  [/^Hari Raya Puasa/, 'Hari Raya'],
  [/^Hari Raya Qurban/, 'Raya Qurban'],
  [/^Hari Jadi Yang di-Pertua Negeri Sabah/, 'Hari Jadi TYT'],
  [/^Hari Keputeraan Rasmi/, 'Hari Agong'],
  [/^Awal Muharam/, 'Awal Muharam'],
]
const SHORT_EN = [
  [/^Christmas Eve/, 'Xmas Eve'],
  [/^Pesta Kaamatan \(2nd day\)/, 'Kaamatan 2'],
  [/^Pesta Kaamatan/, 'Kaamatan'],
  [/^Chinese New Year \(2nd day\)/, 'CNY 2'],
  [/^Chinese New Year/, 'CNY'],
  [/^Additional Hari Raya Puasa Holiday/, 'Raya extra'],
  [/^Hari Raya Puasa \(2nd day\)/, 'Raya 2'],
  [/^Sabah Governor's Birthday/, "TYT's B'day"],
  [/^Yang di-Pertuan Agong's Birthday/, "Agong's B'day"],
  [/^Prophet Muhammad's Birthday/, 'Maulidur Rasul'],
]
export function holidayShortName(holiday, language = 'bm') {
  const full = holidayName(holiday, language)
  const rules = language === 'en' ? SHORT_EN : SHORT_BM
  for (const [pattern, short] of rules) if (pattern.test(full)) return short
  return full
}

// User-added leave / company off days: planner notes whose Type is "Cuti" (BD-84, Michelle 9 Dec 2026).
export const CUTI_KIND = 'Cuti'
