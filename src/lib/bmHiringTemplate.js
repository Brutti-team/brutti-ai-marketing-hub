// Hiring caption template (Michelle, 10 Dec 2026), copied from Brutti's real IG hiring post.
// Lines 1 to 3 are filled from labelled lines in the Key points / Notes box. Lines 4 to 6 are fixed.
// A missing label drops its part; a variable line with nothing in it is left out. No laughing emoji.
//
//   Jawatan: operator mesin
//   Bilangan: 3
//   Lokasi: projek baru kami di KKIP
//   Pengalaman: No worries tiada pengalaman pun boleh, latihan kami sediakan
//   Gaji: RM2,000
//   Elaun: elaun
//   Terbuka: yang colour blind

import { notesToPlainText } from './notesChecklist.js'

const LABELS = {
  jawatan: 'role', position: 'role', role: 'role',
  bilangan: 'count', jumlah: 'count', count: 'count',
  lokasi: 'where', tempat: 'where', projek: 'where', location: 'where',
  pengalaman: 'experience', latihan: 'experience', experience: 'experience',
  gaji: 'salary', salary: 'salary',
  elaun: 'allowance', allowance: 'allowance',
  terbuka: 'open', 'terbuka untuk': 'open', open: 'open',
}

export const HIRING_NOTES_PLACEHOLDER = 'Jawatan: operator mesin\nBilangan: 3\nLokasi: projek baru kami di KKIP\nPengalaman: tiada pengalaman pun boleh, latihan kami sediakan\nGaji: RM2,000\nElaun: elaun\nTerbuka: yang colour blind'

// Split Key points into pieces: one per line, and within a line at ". " / "; " before a known label
// (so "Jawatan: x. Bilangan: 3" written on one line is still read as separate fields).
const LABEL_WORDS = Object.keys(LABELS).sort((a, b) => b.length - a.length).join('|')
const NEXT_LABEL = new RegExp(`(?<=[.;])\\s+(?=(?:${LABEL_WORDS})\\s*[:\\-–]\\s)`, 'iu')
// Inside a labelled piece, a later ". " / "; " starts a separate (possibly extra) key point.
const AFTER_LABELLED = /(?<=[.;])\s+/u
function hiringPieces(note = '') {
  return String(notesToPlainText(String(note ?? '')) || '')
    .split(/\n+/)
    .flatMap((line) => clean(line).split(NEXT_LABEL).flatMap((part) => (readLabel(clean(part).replace(/^\s*(?:(?:-|•|\*)+|\d{1,2}[.)])\s*/u, '')) ? part.split(AFTER_LABELLED) : [part])))
    .map((piece) => clean(piece))
    .filter(Boolean)
}

function readLabel(body) {
  const match = body.match(/^([^:\-–]{2,24}?)\s*[:\-–]\s*(.+)$/u)
  if (!match) return null
  const key = LABELS[clean(match[1]).toLowerCase()]
  return key ? { key, value: clean(match[2]).replace(/[.;]+$/u, '').trim() } : null
}

// Preserve additional Key Points that are not one of the recognised hiring fields.
// Numbered input stays a numbered list; ordinary lines become a clear explanatory paragraph.
function extraHiringKeyPoints(note = '') {
  const extras = hiringPieces(note).flatMap((line) => {
    const numbered = line.match(/^(\d{1,2})[.)]\s*(.+)$/u)
    const body = clean(numbered ? numbered[2] : line.replace(/^(?:[-•*–—])\s*/u, ''))
    if (!body || readLabel(body)) return []
    return [{ body, numbered: Boolean(numbered), number: numbered ? Number(numbered[1]) : null }]
  })
  if (!extras.length) return ''
  if (extras.some((item) => item.numbered)) {
    return extras.map((item, index) => `${item.numbered ? item.number : index + 1}. ${stripEnd(item.body)}`).join('\n')
  }
  return extras.map((item) => stripEnd(item.body)).join('. ') + '.'
}

export const HIRING_FIXED_LINES = [
  'Yang penting berdisiplin, teliti dan ada semangat mau belajar benda baru.',
  'Boleh hantar resume kamu ke emel hr.bruttibesi@gmail.com',
  'Kalau ada kawan sedang cari kerja, tolong share atau tag ya! ✨',
]

const clean = (value = '') => String(value ?? '').replace(/\s+/g, ' ').trim()
const stripEnd = (value = '') => clean(value).replace(/[.!…]+$/u, '')

// Reads "Label: value" lines (also "Label - value"). Lines without a known label are ignored.
export function parseHiringNotes(note = '') {
  const fields = {}
  hiringPieces(note).forEach((piece) => {
    const found = readLabel(clean(piece.replace(/^\s*(?:(?:-|•|\*)+|\d{1,2}[.)])\s*/u, '')))
    if (found && found.value && !fields[found.key]) fields[found.key] = found.value
  })
  return fields
}

function hiringLine1({ role, count, where }) {
  if (!role) return ''
  let line = 'Brutti sedang cari'
  if (count) line += /^\d+$/.test(count) ? ` ${count} orang` : ` ${count}`
  line += ` ${role}`
  if (where) line += ` untuk ${where}`
  return line
}

function hiringLine2({ experience, salary, allowance }) {
  const parts = []
  if (experience) parts.push(`${stripEnd(experience)}.`)
  if (salary || allowance) {
    const pay = clean(salary)
    const hasAllowanceInside = /\belaun\b|\ballowance\b/i.test(pay)
    let money = pay ? (/^gaji\b/i.test(pay) ? pay : `Gaji asas ${pay}`) : ''
    if (allowance && !hasAllowanceInside) money = money ? `${money} + ${allowance}` : `Tambahan ${allowance}`
    money = stripEnd(money)
    if (money) parts.push(`${money}.`)
  }
  if (!parts.length) return ''
  return `${parts.join(' ')} 😊`
}

function hiringLine3({ open }) {
  if (!open) return ''
  return `Terbuka untuk semua termasuk ${stripEnd(open)}.`
}

// Returns the Facebook & Instagram text and the short TikTok text (line 1, or the first fixed line).
export function buildHiringTemplate({ topic = '', note = '' }) {
  const fields = parseHiringNotes(note)
  // The Topic box can name the role when Notes has no "Jawatan:" line.
  if (!fields.role && clean(topic)) fields.role = clean(topic).replace(/^(?:hiring|vacancy|jawatan\s+kosong|kami\s+cari)\s*(?::|-)?\s+/i, '')
  const variable = [hiringLine1(fields), hiringLine2(fields), hiringLine3(fields)].filter(Boolean)
  const extra = extraHiringKeyPoints(note)
  // Extra key points sit in the body, before the resume and share closing lines.
  const facebook = [...variable, HIRING_FIXED_LINES[0], ...(extra ? [extra] : []), ...HIRING_FIXED_LINES.slice(1)].join('\n\n')
  const tiktok = variable[0] || HIRING_FIXED_LINES[0]
  return { facebook, instagram: facebook, tiktok, fields }
}
