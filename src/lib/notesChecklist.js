// Notes | Checklist for any free-text "Notes" field (BD-83).
//
// Nothing new is stored: the mode lives inside the existing notes string, so every
// save path (products.json, Google Sheet, localStorage) keeps working and older
// readers (for example the KOL template) still get plain readable text.
//   Notes mode      free text, one idea per line
//   Checklist mode  every line is "[ ] item" or "[x] done item"  (same marks as the planner)
// A notes string is treated as a checklist only when it has at least one line and
// every non-empty line starts with [ ] or [x].
const MARK = /^\[( |x|X)\] ?(.*)$/

const lines = (value) => String(value ?? '').split(/\r?\n/)

export function parseChecklist(value) {
  const items = []
  for (const line of lines(value)) {
    const match = line.trimStart().match(MARK)
    if (match) items.push({ text: match[2], done: match[1] !== ' ' })
    else if (line.trim()) items.push({ text: line.trim(), done: false })
  }
  return items
}

export function serializeChecklist(items) {
  return (items || []).map((item) => `[${item.done ? 'x' : ' '}] ${String(item.text ?? '').replace(/\r?\n/g, ' ')}`).join('\n')
}

export function isChecklistNotes(value) {
  const rows = lines(value).filter((line) => line.trim())
  return rows.length > 0 && rows.every((line) => MARK.test(line.trimStart()))
}

// Notes -> Checklist: one item per non-empty line. A line that already carries a mark keeps its done state.
export function notesToChecklist(value) {
  return serializeChecklist(parseChecklist(value))
}

// Checklist -> Notes: one line per item. Done items keep "[x] " so switching back restores the ticks.
export function checklistToNotes(value) {
  return parseChecklist(value)
    .filter((item) => item.text.trim())
    .map((item) => (item.done ? `[x] ${item.text}` : item.text))
    .join('\n')
}

// For readers that want the words only (captions, search, previews): drop the marks.
export function notesToPlainText(value) {
  return lines(value).map((line) => line.trimStart().replace(MARK, '$2')).join('\n')
}

// For showing saved notes read-only: marks become ☐ / ☑.
export function notesToDisplayText(value) {
  return lines(value).map((line) => {
    const match = line.trimStart().match(MARK)
    return match ? `${match[1] === ' ' ? '☐' : '☑'} ${match[2]}` : line
  }).join('\n')
}
