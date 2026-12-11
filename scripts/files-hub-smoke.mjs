import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { webpFileName } from '../src/lib/imageUpload.js'
import { sanitizeFolderName } from '../src/lib/hubFilesStore.js'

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
assert.match(store, /brutti-hub-files-v1/)
assert.match(store, /kind: 'folder'/)
assert.equal(sanitizeFolderName('  Kiosk  photos  '), 'Kiosk photos')
assert.equal(sanitizeFolderName('   '), '')
assert.match(cssLaptop, /repeat\(7, minmax\(0, 1fr\)\)/)
assert.match(cssPhone, /repeat\(7, minmax\(0, 1fr\)\)/)
assert.equal(webpFileName('chair.jpg'), 'chair.webp')
assert.equal(webpFileName('AHTAM XL.png'), 'AHTAM XL.webp')
assert.equal(webpFileName('already.webp'), 'already.webp')

console.log('files-hub smoke ok')
