import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { webpFileName } from '../src/lib/imageUpload.js'
import { filesInFolderTree, folderSheetFileName, pickFolderSlides, pickRandomCover, sanitizeFolderName } from '../src/lib/hubFilesStore.js'

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
const cssLaptop = readFileSync(new URL('../src/laptop-bottom-nav.css', import.meta.url), 'utf8')
const cssPhone = readFileSync(new URL('../src/pwa-mobile.css', import.meta.url), 'utf8')
const filesHub = readFileSync(new URL('../src/FilesHub.jsx', import.meta.url), 'utf8')
const store = readFileSync(new URL('../src/lib/hubFilesStore.js', import.meta.url), 'utf8')

const mobileBlock = app.slice(app.indexOf('const mobileNavigation'), app.indexOf('function MobileBottomNavigation'))
assert.match(mobileBlock, /id: 'products'[\s\S]*id: 'files'[\s\S]*id: 'marketing-tools'/)
assert.match(app, /files: <FilesHub/)
assert.match(filesHub, /shrinkImageToWebp/)
assert.match(filesHub, /saveHubFile/)
assert.match(filesHub, /createHubFolder/)
assert.match(filesHub, /New folder/)
assert.doesNotMatch(filesHub, />Add images</)
assert.match(filesHub, /inputRef\.current\?\.click\(\)/)
assert.match(store, /brutti-hub-files-v1/)
assert.match(store, /kind: 'folder'/)
assert.equal(sanitizeFolderName('  Kiosk  photos  '), 'Kiosk photos')
assert.equal(sanitizeFolderName('   '), '')
const tree = [
  { id: 'folder-a', kind: 'folder', parentId: '' },
  { id: 'folder-b', kind: 'folder', parentId: 'folder-a' },
  { id: 'pic-1', kind: 'file', parentId: 'folder-a', blob: { size: 1 } },
  { id: 'pic-2', kind: 'file', parentId: 'folder-b', blob: { size: 2 } },
]
assert.equal(filesInFolderTree(tree, 'folder-a').length, 2)
assert.equal(filesInFolderTree(tree, 'folder-b').length, 1)
assert.equal(pickRandomCover([]), null)
assert.ok(pickRandomCover(filesInFolderTree(tree, 'folder-a'))?.id)
assert.equal(pickFolderSlides([]).length, 0)
assert.equal(pickFolderSlides(filesInFolderTree(tree, 'folder-a')).length, 2)
assert.match(filesHub, /FolderCoverSlideshow/)
assert.match(filesHub, /previewUrls/)
assert.match(store, /coverBlobs/)
assert.match(filesHub, /Save Folder/)
assert.doesNotMatch(filesHub, />Open folder</)
assert.match(filesHub, /composeFolderSheet/)
assert.match(filesHub, /listHubFolderImages/)
assert.equal(folderSheetFileName('Star Awards'), 'Star Awards.webp')
assert.match(store, /export async function composeFolderSheet/)
assert.match(filesHub, /CardEditButton/)
assert.match(filesHub, /renameHubFolder/)
assert.match(store, /coverBlob/)
assert.match(store, /export async function renameHubFolder/)
assert.match(cssLaptop, /repeat\(7, minmax\(0, 1fr\)\)/)
assert.match(cssPhone, /repeat\(7, minmax\(0, 1fr\)\)/)
const filesCss = readFileSync(new URL('../src/files-hub.css', import.meta.url), 'utf8')
assert.match(filesCss, /repeat\(8, minmax\(0, 1fr\)\)/)
assert.match(filesCss, /\.files-hub-slides/)
assert.match(filesHub, /className="files-hub-card is-image"/)
assert.match(filesHub, /FilesIconButton/)
assert.match(filesHub, /aria-label="Full view"/)
assert.doesNotMatch(filesHub, />Download</)
assert.match(filesHub, /files-hub-lightbox/)
assert.doesNotMatch(filesHub, /title=\{item\.name\}/)
assert.match(filesCss, /text-align: center/)
assert.match(store, /This device is full/)
assert.equal(webpFileName('chair.jpg'), 'chair.webp')
assert.equal(webpFileName('AHTAM XL.png'), 'AHTAM XL.webp')
assert.equal(webpFileName('already.webp'), 'already.webp')

console.log('files-hub smoke ok')
