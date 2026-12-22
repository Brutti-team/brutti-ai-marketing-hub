import assert from 'node:assert/strict'
import { buildFilesHubExportPlan, filesHubJpgFileName, planFilesHubJpgDownloads } from '../src/lib/exportFilesHubJpg.js'
import { readFileSync } from 'node:fs'

const empty = buildFilesHubExportPlan([])
assert.equal(empty.folderCount, 0)
assert.equal(empty.fileCount, 0)
assert.equal(planFilesHubJpgDownloads([]).downloads.length, 0)

const rows = [
  { id: 'folder-a', kind: 'folder', name: 'Kiosk photos', parentId: '' },
  { id: 'folder-b', kind: 'folder', name: 'Star Awards', parentId: 'folder-a' },
  { id: 'pic-1', kind: 'file', name: 'front.webp', parentId: '', blob: { size: 12 }, createdAt: '2026-12-01' },
  { id: 'pic-2', kind: 'file', name: 'stage.webp', parentId: 'folder-b', blob: { size: 8 }, createdAt: '2026-12-02' },
  { id: 'pic-3', kind: 'file', name: 'front.webp', parentId: 'folder-a', blob: { size: 4 }, createdAt: '2026-12-03' },
]
const plan = buildFilesHubExportPlan(rows)
assert.equal(plan.folderCount, 2)
assert.equal(plan.fileCount, 3)
assert.equal(plan.sections[0].title, 'Files')
assert.equal(plan.sections[0].files[0].name, 'front.webp')
assert.equal(plan.sections[1].title, 'Kiosk photos')
assert.equal(plan.sections[2].title, 'Kiosk photos / Star Awards')
assert.equal(plan.sections[2].files[0].name, 'stage.webp')

const used = new Set()
assert.equal(filesHubJpgFileName({ name: 'front.webp' }, 'Files', used), 'front.jpg')
assert.equal(filesHubJpgFileName({ name: 'front.webp' }, 'Files', used), 'front-2.jpg')
assert.equal(
  filesHubJpgFileName({ name: 'stage.webp' }, 'Kiosk photos / Star Awards', new Set()),
  'Kiosk photos - Star Awards - stage.jpg',
)

const downloads = planFilesHubJpgDownloads(rows).downloads
assert.equal(downloads.length, 3)
assert.ok(downloads.every((item) => item.fileName.endsWith('.jpg')))
assert.equal(new Set(downloads.map((item) => item.fileName.toLowerCase())).size, 3)

const source = readFileSync(new URL('../src/lib/exportFilesHubJpg.js', import.meta.url), 'utf8')
assert.doesNotMatch(source, /%PDF|application\/pdf|\.pdf/)
assert.doesNotMatch(source, /SHEET_W|contact sheet|Files export/)
assert.match(source, /image\/jpeg/)
assert.match(source, /triggerDownload/)
assert.match(source, /application\/zip/)
assert.match(source, /Brutti-Files-JPG\.zip/)
assert.match(source, /createZipBlob/)
assert.doesNotMatch(source, /Each image exported as its own JPG/)

const hub = readFileSync(new URL('../src/FilesHub.jsx', import.meta.url), 'utf8')
assert.match(hub, /exportFilesHubJpg/)
assert.doesNotMatch(hub, /exportFilesHubPdf/)

console.log('files-hub export smoke ok')
