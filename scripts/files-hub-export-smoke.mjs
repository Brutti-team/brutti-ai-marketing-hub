import assert from 'node:assert/strict'
import { buildFilesHubExportPlan, filesHubJpgFileName, layoutFilesHubJpg } from '../src/lib/exportFilesHubJpg.js'
import { readFileSync } from 'node:fs'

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
assert.equal(filesHubJpgFileName(now), 'brutti-files-2026-12-16.jpg')

const layout = layoutFilesHubJpg(plan.sections)
assert.equal(layout.width, 1600)
assert.ok(layout.height > 200)
assert.ok(layout.blocks.some((block) => block.kind === 'section' && block.title === 'Kiosk photos / Star Awards'))
assert.ok(layout.blocks.some((block) => block.kind === 'empty'))
assert.ok(layout.blocks.some((block) => block.kind === 'image'))

const source = readFileSync(new URL('../src/lib/exportFilesHubJpg.js', import.meta.url), 'utf8')
assert.doesNotMatch(source, /%PDF|application\/pdf|\.pdf/)
assert.match(source, /image\/jpeg/)
assert.match(source, /\.jpg/)

const hub = readFileSync(new URL('../src/FilesHub.jsx', import.meta.url), 'utf8')
assert.match(hub, /exportFilesHubJpg/)
assert.doesNotMatch(hub, /exportFilesHubPdf/)

console.log('files-hub export smoke ok')
