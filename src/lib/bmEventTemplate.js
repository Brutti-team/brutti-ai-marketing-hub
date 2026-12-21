// Event caption template (Michelle, 21 Dec 2026), copied from Brutti's Clearance Sales Open Day post.
//
//   Clearance Sales Brutti Open Day! ✨      <- Topic
//
//   Harga clearance bermula dari RM50🤩      <- other Key points
//
//   Stok adalah terhad!                      <- fixed
//
//   First come, first served ❤️              <- fixed
//
//   📅 Tarikh: Sabtu, 28 November 2026       <- Key points "Tarikh:" / "Date:"
//   ⏰ Masa: 9:00 AM – 2:00 PM               <- Key points "Masa:" / "Time:"
//   📍 Tempat: Kilang 5, ...                 <- Key points "Tempat:" / "Lokasi:" / "Location:" / "Venue:"
//
// Only what was typed is written. A missing Tarikh, Masa or Tempat drops its line; nothing is invented.
// No laughing emoji, no hashtags.

import { notesToPlainText } from './notesChecklist.js'

const LABELS = {
  tarikh: 'date', date: 'date',
  masa: 'time', time: 'time',
  tempat: 'place', lokasi: 'place', location: 'place', venue: 'place',
}
const LABEL_WORDS = Object.keys(LABELS).sort((a, b) => b.length - a.length).join('|')
// Within one line, ". " / "; " before a known label starts the next field.
const NEXT_LABEL = new RegExp('(?<=[.;])\\s+(?=(?:' + LABEL_WORDS + ')\\s*[:\\-–]\\s)', 'iu')

// An unlabelled line that gives a day, date or time ("Sabtu 13 Dis, 10am-4pm") goes in the date block as typed.
const DAY_OR_MONTH = /\b(?:isnin|selasa|rabu|khamis|jumaat|sabtu|ahad|monday|tuesday|wednesday|thursday|friday|saturday|sunday|jan(?:uari|uary)?|feb(?:ruari|ruary)?|mac|march|apr(?:il)?|mei|may|jun[ei]?|jul[yi]?|ogos|aug(?:ust)?|sep(?:tember)?|okt(?:ober)?|oct(?:ober)?|nov(?:ember)?|dis(?:ember)?|dec(?:ember)?)\b/iu
const CLOCK = /\b\d{1,2}(?::\d{2})?\s*(?:am|pm|pagi|tengah\s*hari|petang|malam)\b|\b\d{1,2}:\d{2}\b/iu
const looksLikeWhen = (line) => DAY_OR_MONTH.test(line) || CLOCK.test(line)

const clean = (value = '') => String(value ?? '').replace(/\s+/g, ' ').trim()
const stripBullet = (value = '') => clean(value).replace(/^\s*(?:(?:[-•*–—])+\s*|\d{1,2}[.)]\s+)/u, '')
const hasEmoji = (value = '') => /\p{Extended_Pictographic}/u.test(value)

export const EVENT_FIXED_LINES = ['Stok adalah terhad!', 'First come, first served ❤️']

function readLabel(body) {
  const match = body.match(/^([^:\-–]{2,24}?)\s*[:\-–]\s*(.+)$/u)
  if (!match) return null
  const key = LABELS[clean(match[1]).toLowerCase()]
  return key ? { key, value: clean(match[2]).replace(/[.;]+$/u, '').trim() } : null
}

// Reads Key points. Labelled Tarikh / Masa / Tempat fill their lines; every other line is a highlight.
export function parseEventNotes(note = '') {
  const fields = {}
  const highlights = []
  String(notesToPlainText(String(note ?? '')) || '')
    .split(/\n+/)
    .flatMap((line) => clean(line).split(NEXT_LABEL))
    .map((piece) => stripBullet(piece))
    .filter(Boolean)
    .forEach((piece) => {
      const found = readLabel(piece)
      if (found && found.value) {
        if (!fields[found.key]) fields[found.key] = found.value
        return
      }
      highlights.push(piece)
    })
  return { fields, highlights }
}

function topicLine(topic) {
  const text = clean(topic).replace(/[\s!✨.]+$/u, '')
  return text ? text + '! ✨' : ''
}

function highlightBlock(lines) {
  if (!lines.length) return ''
  const out = lines.map((line) => clean(line))
  // Michelle's template ends the highlight line with 🤩; add it only when the line has no emoji and no end mark.
  if (!hasEmoji(out[0]) && !/[!?…]$/u.test(out[0])) out[0] = out[0].replace(/[.;,]+$/u, '') + '🤩'
  return out.join('\n')
}

// Returns the Facebook & Instagram text and the short TikTok text (Topic, plus Tarikh when given).
export function buildEventTemplate({ topic = '', note = '' }) {
  const { fields, highlights } = parseEventNotes(note)
  const head = topicLine(topic)
  let mainHighlights = highlights
  const info = []
  if (!fields.date && !fields.time && !fields.place) {
    mainHighlights = highlights.filter((line) => !looksLikeWhen(line))
    info.push(...highlights.filter((line) => looksLikeWhen(line)))
  }
  if (fields.date) info.push('📅 Tarikh: ' + fields.date)
  if (fields.time) info.push('⏰ Masa: ' + fields.time)
  if (fields.place) info.push('📍 Tempat: ' + fields.place)
  const blocks = [head, highlightBlock(mainHighlights), EVENT_FIXED_LINES[0], EVENT_FIXED_LINES[1], info.join('\n')].filter(Boolean)
  const facebook = blocks.join('\n\n')
  const when = fields.date ? '📅 Tarikh: ' + fields.date : (info.find((line) => looksLikeWhen(line) && !/^📅|^⏰|^📍/u.test(line)) || '')
  const tiktok = [head, when].filter(Boolean).join('\n') || EVENT_FIXED_LINES[1]
  return { facebook, instagram: facebook, tiktok, fields }
}
