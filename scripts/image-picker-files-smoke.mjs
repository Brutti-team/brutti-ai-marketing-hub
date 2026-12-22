import assert from 'node:assert/strict'
import {
  fileSignature,
  filesFromDataTransfer,
  uniqueAcceptedFiles,
} from '../src/lib/imagePickerFiles.js'

const chair = new File([Uint8Array.from([1, 2, 3, 4])], 'chair.jpg', { type: 'image/jpeg', lastModified: 100 })
const chairCopy = new File([Uint8Array.from([1, 2, 3, 4])], 'chair.jpg', { type: 'image/jpeg', lastModified: 100 })
const table = new File([Uint8Array.from([9, 8, 7])], 'table.jpg', { type: 'image/jpeg', lastModified: 200 })

function fakeTransfer(files) {
  return {
    types: ['Files'],
    items: files.map((file) => ({ kind: 'file', type: file.type, getAsFile: () => file })),
    files,
  }
}

const fromBothLists = filesFromDataTransfer(fakeTransfer([chair]), 'image/*')
assert.equal(fromBothLists.length, 1, 'a drop must not add the same file twice from items + files')
assert.equal(fromBothLists[0].name, 'chair.jpg')

const fromFilesOnly = filesFromDataTransfer({ types: ['Files'], items: [], files: [chair] }, 'image/*')
assert.equal(fromFilesOnly.length, 1)

const batch = uniqueAcceptedFiles([chair, chairCopy, table, chair], 'image/*')
assert.equal(batch.files.length, 2)
assert.equal(batch.skipped, 2)

const already = uniqueAcceptedFiles([chair], 'image/*', [fileSignature(chair)])
assert.equal(already.files.length, 0)
assert.equal(already.skipped, 1)

const fromSet = uniqueAcceptedFiles([chair], 'image/*', new Set([fileSignature(chair)]))
assert.equal(fromSet.files.length, 0)
assert.equal(fromSet.skipped, 1)

console.log('image-picker-files-smoke: ok')
