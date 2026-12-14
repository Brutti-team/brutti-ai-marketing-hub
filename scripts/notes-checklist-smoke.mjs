import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  checklistToNotes, isChecklistNotes, notesToChecklist, notesToDisplayText, notesToPlainText, parseChecklist, serializeChecklist,
} from '../src/lib/notesChecklist.js'

// Notes -> Checklist: one item per line, blank lines skipped, every word kept.
const notes = 'Beli kayu\nCat dinding\n\nHantar quotation'
const asList = notesToChecklist(notes)
assert.equal(asList, '[ ] Beli kayu\n[ ] Cat dinding\n[ ] Hantar quotation')
assert.deepEqual(parseChecklist(asList).map((item) => item.text), ['Beli kayu', 'Cat dinding', 'Hantar quotation'])
assert.ok(isChecklistNotes(asList))

// Checklist -> Notes: joined back into lines, nothing dropped.
assert.equal(checklistToNotes(asList), 'Beli kayu\nCat dinding\nHantar quotation')

// Ticks survive both directions.
const ticked = '[x] Beli kayu\n[ ] Cat dinding'
assert.equal(checklistToNotes(ticked), '[x] Beli kayu\nCat dinding')
assert.equal(notesToChecklist(checklistToNotes(ticked)), ticked)
assert.deepEqual(parseChecklist(ticked), [{ text: 'Beli kayu', done: true }, { text: 'Cat dinding', done: false }])

// Full round trip from a note is lossless (apart from blank lines).
assert.equal(checklistToNotes(notesToChecklist('a\nb\nc')), 'a\nb\nc')
assert.equal(notesToChecklist(notesToChecklist('a\nb')), '[ ] a\n[ ] b')

// Mode is derived from the stored string, so old data without any mode field stays Notes.
assert.equal(isChecklistNotes(''), false)
assert.equal(isChecklistNotes(undefined), false)
assert.equal(isChecklistNotes('What was made, useful facts.\nStory angle.'), false)
assert.equal(isChecklistNotes('[ ] one\nsome plain line'), false)
assert.equal(isChecklistNotes('[x] one\n[ ] two'), true)
assert.equal(isChecklistNotes('  [ ] indented'), true)

// An item the user is still typing (empty) is kept in the string, so the row does not vanish.
assert.deepEqual(parseChecklist(serializeChecklist([{ text: '', done: false }, { text: 'x', done: true }])), [{ text: '', done: false }, { text: 'x', done: true }])
assert.equal(checklistToNotes('[ ] \n[ ] real'), 'real')

// Readers that only want words (captions, KOL template) get plain text; display shows boxes.
assert.equal(notesToPlainText('[x] Beli kayu\n[ ] Cat\nplain'), 'Beli kayu\nCat\nplain')
assert.equal(notesToDisplayText('[x] Beli kayu\n[ ] Cat'), '☑ Beli kayu\n☐ Cat')
assert.equal(notesToPlainText('Normal notes [x] in the middle'), 'Normal notes [x] in the middle')
assert.equal(notesToPlainText(null), '')

// Every Notes field in the hub uses the shared field and the existing PlannerChecklist.
const read = (file) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
const app = read('App.jsx')
assert.equal((app.match(/<NotesChecklistField/g) || []).length, 3, 'Product Library, campaign, KOL campaign')
assert.ok(read('KolSabahDirectory.jsx').includes('<NotesChecklistField'))
assert.ok(read('KolSabahDirectory.jsx').includes("label: 'Picture'"), 'KOL form Picture tab is missing.')
assert.ok(read('KolSabahDirectory.jsx').includes('onReorder={reorderPhotos}'), 'KOL pictures must be reorderable.')
assert.ok(read('KolSabahDirectory.jsx').includes('noteExtraImageIds'), 'Note pictures must stay off the KOL profile photo.')
assert.ok(read('KolSabahDirectory.jsx').includes('primarySrc=""'), 'Picture tab must not load the KOL profile photo.')
assert.ok(read('KolSabahDirectory.jsx').includes('Pictures for notes only. Not the KOL profile photo.'), 'Picture helper must say notes, not profile.')
assert.ok(read('KolSabahDirectory.jsx').includes('placeholder="https://"'), 'Platform URLs must stay editable.')
assert.ok(read('KolSabahDirectory.jsx').includes('aria-label={`${label} URL`}'), 'Each platform field must stay a typed URL.')
assert.ok(read('KolSabahDirectory.jsx').includes("className=\"button secondary kol-profile-open\""), 'Open profile must be a button, not a text link.')
assert.ok(read('KolSabahDirectory.jsx').includes('Edit ${label} URL'), 'A pencil must edit the platform URL.')
assert.ok(read('KolSabahDirectory.jsx').includes('kol-platform-fields'), 'Platform URLs need their own grid so the phone can stack them.')
assert.ok(!read('KolSabahDirectory.jsx').includes('label="Niche"'), 'Add KOL form must not show a Niche field.')
assert.ok(read('KolSabahDirectory.jsx').includes('label="Handle"'), 'Handle stays after Niche is removed.')
assert.ok(read('KolSabahDirectory.jsx').includes('kol-platform-logo'), 'Each platform name must show its logo.')
assert.ok(read('KolSabahDirectory.jsx').includes('icons/youtube-logo.png'), 'YouTube needs the same logo treatment as the other platforms.')
assert.ok(/\.kol-platform-name \{[\s\S]*?flex-direction: row;/.test(read('core7-marketing-tools.css')), 'Platform logo must sit to the left of the name, not above it.')
assert.ok(/\.kol-add-modal \.kol-platform-fields \{[\s\S]*?grid-template-columns: 1fr 1fr;/.test(read('core7-marketing-tools.css')), 'TikTok sits with Instagram, Facebook with YouTube.')
assert.ok(/\.kol-add-modal \.kol-notes-image \.photo-strip-add \{[\s\S]*?width: 96px;/.test(read('core7-marketing-tools.css')), 'KOL Picture add tile is a bit bigger than the shared 72px strip.')
assert.ok(/\.kol-modal \.kol-details dt \{[\s\S]*?text-align: center/.test(read('core7-marketing-tools.css')), 'KOL details labels (PLATFORM, PHONE NO., RATE) must be centred.')
assert.ok(/\.kol-modal \.kol-details dd \{[\s\S]*?text-align: center/.test(read('core7-marketing-tools.css')), 'KOL details values must be centred.')
assert.ok(read('KolSabahDirectory.jsx').includes('<ProductPhotoStrip'), 'KOL Picture tab must use the shared photo strip.')
assert.ok(!read('NotesChecklistField.jsx').includes("label = 'Notes'"), 'Notes label beside the Notes chip would look duplicated.')
assert.ok(read('App.jsx').includes("label: 'Picture'"), 'Campaign KOL Picture tab is missing.')
assert.ok(read('NotesChecklistField.jsx').includes("import PlannerChecklist from './PlannerChecklist'"))
assert.equal((app.match(/<label[^>]*>Notes<textarea/g) || []).length, 1, 'only the planner Notes box (which already has its own checklist) stays plain')

console.log('notes-checklist smoke passed')
