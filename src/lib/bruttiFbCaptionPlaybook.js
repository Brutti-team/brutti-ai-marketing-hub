// Reach-first Facebook caption playbook from the 6-year Brutti audit
// (3,567 unique posts, 11 Oct 2020–14 Nov 2026). Companion to
// src/data/brutti-caption-style.json. Import this helper, not a raw post dump.
import playbook from '../data/brutti-fb-caption-reference.json' with { type: 'json' }

export const bruttiFbCaptionPlaybook = playbook

export const PLAYBOOK_PREFERRED_WORDS = ['ndak', 'mau', 'sudah', 'kamurang', 'ngam']

export const PLAYBOOK_LINE_TARGET = {
  min: 1,
  max: 4,
  defaultMin: 3,
  defaultMax: 4,
  // Local Content Studio captions stay 4 or 5 body lines so existing smoke tests keep passing.
  studioMin: 4,
  studioMax: 5,
}

const DESIGNED_CRAFTED = /designed\s*(?:&|and)\s*crafted\s+by\s+brutti/gi
const POV_OPENER = /(^|\n)\s*pov\b\s*:?\s*/gi
const HASHTAG = /(^|\s)#[\p{L}\p{N}_]+/gu

export function playbookHookOpeners() {
  return (playbook.winning_examples || []).map((item) => String(item.hook || '').trim()).filter(Boolean)
}

export function isAnnouncementTopic(text = '') {
  return /\b(?:hiring|jawatan\s+kosong|intern(?:ship)?|open\s*day|jam operasi|operating hours|walk-?in|interview|vacancy|tarikh|recruitment)\b/i.test(String(text || ''))
}

export function stripColourCodes(value = '') {
  let text = String(value ?? '')
  text = text.replace(/#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})\b/g, ' ')
  text = text.replace(/\brgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)/gi, ' ')
  text = text.replace(/\(\s*(?:RAL|Pantone|PMS|SW)\s*[-]?\s*[\w./-]+\s*\)/gi, ' ')
  text = text.replace(/\b(?:RAL|Pantone|PMS|SW)\s*[-]?\s*[\w./-]+\b/gi, ' ')
  text = text.replace(/\(\s*[A-Z]{1,5}\d{0,3}[-/\s]?\d{2,6}[A-Z]?\s*\)/g, ' ')
  text = text.replace(/\b[A-Z]{1,3}\d{0,2}[-/]\d{2,5}[A-Z]?\b/g, ' ')
  text = text.replace(/\(\s*\)/g, ' ')
  return text.replace(/[ ,;|/]{2,}/g, ' ').replace(/\s+/g, ' ').replace(/^[ ,;|/]+|[ ,;|/]+$/g, '').trim()
}

export function dropPlaybookBah(text = '') {
  return String(text || '').replace(/\bbah\b/gi, ' ').replace(/[ ]{2,}/g, ' ').replace(/[ ]+([,!.?])/g, '$1')
}

// Michelle (10 Dec 2026): no laughing emoji in captions. Covers 🤣 😂 😆 😹 😅 😁 😄 😃 😀 😸 and the
// tongue-out / zany faces, with or without a skin tone or variation selector. Every caption path runs through here.
const LAUGHING_EMOJI = /(?:\u{1F923}|\u{1F602}|\u{1F606}|\u{1F639}|\u{1F605}|\u{1F601}|\u{1F604}|\u{1F603}|\u{1F600}|\u{1F638}|\u{1F92A}|\u{1F61D}|\u{1F61C}|\u{1F61B})(?:\u{1F3FB}|\u{1F3FC}|\u{1F3FD}|\u{1F3FE}|\u{1F3FF}|\uFE0F)*/gu

export function dropLaughingEmoji(text = '') {
  return String(text || '').replace(LAUGHING_EMOJI, '')
}

export function sanitizePlaybookCaption(text = '') {
  let next = String(text || '')
  next = next.replace(DESIGNED_CRAFTED, ' ')
  next = next.replace(POV_OPENER, '$1')
  next = next.replace(HASHTAG, '$1')
  next = dropPlaybookBah(next)
  next = dropLaughingEmoji(next)
  return next.replace(/[ ]{2,}/g, ' ').replace(/[ ]+([,!.?])/g, '$1').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

export function violatesPlaybookHardRules(text = '') {
  const value = String(text || '')
  if (/#/.test(value)) return true
  if (/\bPOV\b/i.test(value)) return true
  if (/designed\s*(?:&|and)\s*crafted\s+by\s+brutti/i.test(value)) return true
  if (/\bbah\b/i.test(value)) return true
  return false
}

export function productDetailsCompleteness({ dimensions = '', materials = '', finishing = '' } = {}) {
  const core = [dimensions, materials, finishing].map((item) => String(item || '').trim()).filter(Boolean)
  const filled = core.length
  const total = 3
  const ratio = filled / total
  return {
    filled,
    total,
    ratio,
    // ~90% complete means Size, Materials, and Finishing (colour name, no code) are all present.
    ready: ratio >= 0.9,
  }
}

export function playbookSystemAddendum() {
  const rules = playbook.writing_rules || {}
  const opening = rules.opening_strategy || {}
  const details = rules.product_details_block || {}
  const forbidden = (rules.forbidden || []).map((line) => `- ${line}`).join('\n')
  const hooks = playbookHookOpeners().join(' | ')
  const preferred = PLAYBOOK_PREFERRED_WORDS.join(', ')
  return `Facebook Reach playbook (Michelle, 3 Dec 2026), learned from ${playbook.audit_coverage?.unique_posts || 3567} unique Brutti Facebook posts (${playbook.audit_coverage?.date_range_my || '2020-10-11 to 2026-11-14'}). Primary goal: high Reach and scroll-stopping visibility, not comment-bait.
Keep the 4 or 5 line shape already required above. Prefer a tight 4-line body (playbook target is 1-4 lines, default 3-4).
Language: ${rules.language || `Natural BM + light Sabah casual (${preferred}). Avoid 'bah'.`}
Tone: ${rules.tone || 'Professional, warm, grounded, human workshop voice.'}
Opening: for product posts, ${opening.product_post || 'lead with a real room problem, workshop detail, or short Sabah tease — never a bare product name or POV.'} For workshop or team posts, ${opening.workshop_or_team || 'lead with a real scene.'} For hiring, open day, hours, or date announcements, ${opening.announcement_or_hiring || 'put the key date or fact clearly on line 1.'}
Close softly. ${rules.cta_rule || 'Do not force a comment-bait question.'}
Preferred Sabah words when they fit naturally: ${preferred}.
Forbidden:
${forbidden}
Product Details: place at the bottom only, ${details.include_only_when || 'when info is ~90% complete'} (Size, Materials, and Finishing as a colour name only — never a paint or colour code). Price only if Michelle explicitly provides it for that post. Keep specs out of the caption body.
Never write "Designed & crafted by Brutti". No hashtags. Never invent facts, clients, or staff names.
When mentioning product naming origins, say "${rules.naming_origin_phrase || 'beberapa bahasa suku etnik di Sabah'}".
Winning story or scene hooks, for rhythm only: ${hooks}`
}
