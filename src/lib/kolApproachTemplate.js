// BD-82: KOL approach message template (Michelle's wording). Copy only; nothing is sent.
// The KOL's rate, phone number and internal notes never go into the message.

export const KOL_SENDER_STORAGE_KEY = 'brutti-kol-approach-sender-v1'

export const KOL_APPROACH_FIELDS = [
  { key: 'sender', label: 'Nama kamu', placeholder: '[Nama kamu]' },
  { key: 'collab', label: 'Jenis collab', placeholder: '[jenis collab]' },
  { key: 'date', label: 'Tarikh', placeholder: '[Tarikh]' },
  { key: 'time', label: 'Jam', placeholder: '[Jam]' },
  { key: 'place', label: 'Tempat', placeholder: '[Tempat]' },
]

const COLLAB_LONG = '[jenis collab: review produk / video proses buat perabot / lawatan bengkel / Event]'

const PHONE_RE = /(?:\+?6?0)[\d\s-]{8,13}\d/
const MONEY_RE = /\b(?:RM|MYR)\s?\d/i
// Internal tracking notes (status, quotes, budget, research remarks) are not "aktiviti".
const INTERNAL_RE = /\b(status|rate|bajet|budget|cost|harga|price|quoted|quote|dihubungi|approached|data semak|per brief|verified|number|nombor|no\.?\s*tel|brief)\b/i

// Checklist notes (Notes/Checklist toggle, separate PR): one item per line, with or without a
// bullet or checkbox marker ('- [ ]', '- [x]', '☐', '☑', '✓', '•', '1.').
const CHECKLIST_PREFIX_RE = /^(?:(?:[-•*+]|\d+[.)])\s*)?(?:\[[ xX✓]\]|[☐☑✅✓✔□▪◦])?\s*/

function clean(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

/** Notes -> list of activity strings, one per line / sentence / semicolon part. */
export function kolActivityItems(notes) {
  const text = String(notes ?? '').replace(/\r/g, '')
  if (!text.trim()) return []
  return text
    .split(/\n+/)
    .flatMap((line) => line.split(/\s*;\s*/))
    .flatMap((part) => part.split(/(?<=[.!?])\s+(?=[A-Z0-9])/))
    .map((part) => clean(part).replace(CHECKLIST_PREFIX_RE, '').replace(/[.;]+$/, '').trim())
    .filter(Boolean)
    .filter((part) => !PHONE_RE.test(part) && !MONEY_RE.test(part) && !INTERNAL_RE.test(part))
    .map((part) => part.replace(/^fit\s*:\s*/i, '').trim())
    .filter(Boolean)
}

function stripSensitive(message, kol) {
  // Safety net: if the KOL name or a typed field accidentally carries the rate / phone, drop it.
  let out = message
  for (const value of [kol?.rate, kol?.businessContact]) {
    const v = clean(value)
    if (v && v.length >= 3 && out.includes(v)) out = out.split(v).join('')
  }
  return out
}

/**
 * Build the approach message.
 * fields: { sender, collab, date, time, place } — empty ones keep their [placeholder].
 */
export function buildKolApproachMessage(kol = {}, fields = {}) {
  const name = clean(kol.name) || '[Nama KOL]'
  const pick = (key, placeholder) => clean(fields[key]) || placeholder
  const sender = pick('sender', '[Nama kamu]')
  const collabTyped = clean(fields.collab)
  const collabLong = collabTyped || COLLAB_LONG
  const collabShort = collabTyped || '[jenis collab]'
  const date = pick('date', '[Tarikh]')
  const time = pick('time', '[Jam]')
  const place = pick('place', '[Tempat]')
  const activities = kolActivityItems(kol.notes)

  const blocks = [
    `Hi ${name}! 😊`,
    `Saya ${sender}, Vibe Marketer dari Brutti, syarikat custom perabot dari KKIP, Kota Kinabalu.`,
    `Kami berminat mau bekerjasama dengan ${name} untuk ${collabLong}.`,
    `${collabShort} ini akan berlangsung pada ${date} dari ${time} bertempatkan di ${place}.`,
  ]
  if (activities.length) {
    blocks.push(['Antara aktiviti yang Brutti akan buat:', ...activities.map((item) => `- ${item}`)].join('\n'))
  }
  blocks.push(`Kalau ${name} berminat, boleh kami minta rate card atau pakej yang ${name} ada? Thankyou in advance! 🙏`)
  blocks.push('Untuk lebih lanjut, boleh layari website rasmi Brutti 😁 (https://brutti.my/)')
  return stripSensitive(blocks.join('\n\n'), kol)
}

export function loadKolSenderName() {
  try {
    return window.localStorage.getItem(KOL_SENDER_STORAGE_KEY) || ''
  } catch {
    return ''
  }
}

export function saveKolSenderName(value) {
  try {
    if (clean(value)) window.localStorage.setItem(KOL_SENDER_STORAGE_KEY, clean(value))
    else window.localStorage.removeItem(KOL_SENDER_STORAGE_KEY)
  } catch { /* storage unavailable */ }
}
