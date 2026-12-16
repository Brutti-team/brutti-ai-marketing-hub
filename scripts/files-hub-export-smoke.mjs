import assert from 'node:assert/strict'
import { buildFilesHubExportPlan, buildFilesHubPdfBytes, filesHubPdfFileName } from '../src/lib/exportFilesHubPdf.js'

const empty = buildFilesHubExportPlan([])
assert.equal(empty.folderCount, 0)
assert.equal(empty.fileCount, 0)

const rows = [
  { id: 'folder-a', kind: 'folder', name: 'Kiosk photos', parentId: '' },
  { id: 'folder-b', kind: 'folder', name: 'Star Awards', parentId: 'folder-a' },
  { id: 'pic-1', kind: 'file', name: 'front.webp', parentId: '', blob: { size: 12 }, createdAt: '2026-12-01' },
  { id: 'pic-2', kind: 'file', name: 'stage.webp', parentId: 'folder-b', blob: { size: 8 }, createdAt: '2026-12-02' },
]
const plan = buildFilesHubExportPlan(rows)
assert.equal(plan.folderCount, 2)
assert.equal(plan.fileCount, 2)
assert.equal(plan.sections[0].title, 'Files')
assert.equal(plan.sections[0].files[0].name, 'front.webp')
assert.equal(plan.sections[1].title, 'Kiosk photos')
assert.equal(plan.sections[1].files.length, 0)
assert.equal(plan.sections[2].title, 'Kiosk photos / Star Awards')
assert.equal(plan.sections[2].files[0].name, 'stage.webp')

const now = new Date('2026-12-16T03:00:00Z')
assert.equal(filesHubPdfFileName(now), 'brutti-files-2026-12-16.pdf')

const bytes = buildFilesHubPdfBytes({
  title: 'Brutti Files',
  dateLine: '16 December 2026',
  summary: '2 folders · 2 images',
  sections: plan.sections.map((section) => ({ title: section.title, files: [] })),
})
const text = new TextDecoder('latin1').decode(bytes)
assert.ok(text.startsWith('%PDF-1.4'))
assert.ok(text.includes('Brutti Files'))
assert.ok(text.includes('Kiosk photos / Star Awards'))
assert.ok(text.includes('%%EOF'))
assert.ok(text.includes('/Root '))

console.log('files-hub export smoke ok')
