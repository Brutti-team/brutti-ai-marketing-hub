import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { webpFileName } from '../src/lib/imageUpload.js'
import { filesInFolderTree, pickFolderSlides, pickRandomCover, sanitizeFolderName } from '../src/lib/hubFilesStore.js'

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
assert.match(filesHub, /filesSync/)
assert.doesNotMatch(filesHub, /Folders sync between this phone and laptop/)
assert.doesNotMatch(filesHub, /Save any image here as WebP/)
assert.match(app, /filesSync\(\)\.start/)
assert.match(filesHub, /Open Files on the laptop first/)
assert.doesNotMatch(filesHub, /sync\.start/)
assert.match(store, /applyHubShared/)
assert.match(filesHub, /New folder/)
assert.match(filesHub, />Export files</)
assert.doesNotMatch(filesHub, /files-hub-back/)
assert.doesNotMatch(filesHub, />Back</)
assert.match(filesHub, /files-hub-crumb/)
assert.match(filesHub, /exportFilesHubJpg/)
assert.match(store, /listHubExportRows/)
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
assert.doesNotMatch(filesHub, /Save Folder/)
assert.doesNotMatch(filesHub, />Open folder</)
assert.doesNotMatch(filesHub, /composeFolderSheet/)
assert.doesNotMatch(filesHub, /listHubFolderImages/)
assert.doesNotMatch(store, /folderSheetFileName|listHubFolderImages|composeFolderSheet|loadBlobImage/)
assert.match(filesHub, /CardEditButton/)
assert.match(filesHub, /renameHubFolder/)
assert.match(store, /coverBlob/)
assert.match(store, /export async function renameHubFolder/)
assert.match(cssLaptop, /repeat\(7, minmax\(0, 1fr\)\)/)
assert.match(cssPhone, /repeat\(7, minmax\(0, 1fr\)\)/)
const filesCss = readFileSync(new URL('../src/files-hub.css', import.meta.url), 'utf8')
assert.doesNotMatch(filesCss, /\.files-hub-back/)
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

// Creating a folder opens it straight away, and an upload batch keeps its starting folder.
assert.match(filesHub, /const created = await createHubFolder\(/)
assert.match(filesHub, /setFolderId\(created\.id\)\s*folderIdRef\.current = created\.id\s*await refresh\(created\.id\)/)
assert.match(filesHub, /const targetFolderId = explicitFolderId === undefined[\s\S]*?setBusy\(true\)[\s\S]*?try \{\s*for \(const file of files\)/)
assert.match(filesHub, /saveHubFile\(\{ \.\.\.prepared, parentId: targetFolderId \}\)/)
assert.doesNotMatch(filesHub, /saveHubFile\(\{ \.\.\.prepared, parentId: folderIdRef\.current \}\)/)


// Browser checks: folder-card drops, new-folder uploads and moving loose photos.
async function runBrowserChecks() {
  const { existsSync, symlinkSync, readdirSync } = await import('node:fs')
  const { fileURLToPath } = await import('node:url')
  const { createServer } = await import('vite')
  const { chromium } = await import('playwright-core')
  const repoRoot = fileURLToPath(new URL('..', import.meta.url))
  const srcLink = `${repoRoot}/app/src`
  if (!existsSync(srcLink)) symlinkSync(`${repoRoot}/src`, srcLink)
  const img = `${repoRoot}/public/catalog-products/${readdirSync(`${repoRoot}/public/catalog-products`).find((f) => f.endsWith('.jpg'))}`
  const PORT = Number(process.env.FILES_HUB_SMOKE_PORT || 4794)
  const BASE = `http://127.0.0.1:${PORT}/brutti-ai-marketing-hub/`
  const server = await createServer({ root: `${repoRoot}/app`, configFile: `${repoRoot}/vite.config.js`, plugins: [{ name: 'smoke-src-under-base', enforce: 'post', transformIndexHtml: (html) => html.replaceAll('src="../src/', 'src="/brutti-ai-marketing-hub/src/').replaceAll('src="/src/', 'src="/brutti-ai-marketing-hub/src/') }], server: { port: PORT, strictPort: true, host: '127.0.0.1', fs: { allow: [repoRoot] } }, logLevel: 'error' })
  await server.listen()
  const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] })
  const meta = (page) => page.evaluate(() => new Promise((resolve, reject) => {
    const request = globalThis.indexedDB.open('brutti-hub-files-v1')
    request.onsuccess = () => {
      const db = request.result
      const all = db.transaction('files', 'readonly').objectStore('files').getAll()
      all.onsuccess = () => { resolve(all.result.map((row) => ({ id: row.id, kind: row.kind, name: row.name, parentId: row.parentId || '' }))); db.close() }
      all.onerror = () => reject(all.error)
    }
    request.onerror = () => reject(request.error)
  }))
  const dropOn = async (page, selector) => {
    const handle = await page.evaluateHandle(async (url) => {
      const blob = await (await fetch(url)).blob()
      const dt = new globalThis.DataTransfer()
      dt.items.add(new File([blob], 'dropped.jpg', { type: blob.type || 'image/jpeg' }))
      return dt
    }, `${BASE}catalog-products/${img.split('/').pop()}`)
    const target = page.locator(selector).first()
    await target.dispatchEvent('dragenter', { dataTransfer: handle })
    await target.dispatchEvent('dragover', { dataTransfer: handle })
    await target.dispatchEvent('drop', { dataTransfer: handle })
  }
  try {
    for (const [label, viewport] of [['laptop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
      const context = await browser.newContext({ viewport })
      const page = await context.newPage()
      const errors = []
      page.on('pageerror', (err) => errors.push(String(err)))
      await page.goto(`${BASE}?page=files`, { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: 'New folder' }).first().waitFor({ timeout: 20000 })

      // 1. Creating a folder auto-opens it, and uploading saves inside it.
      await page.getByRole('button', { name: 'New folder' }).first().click()
      await page.getByPlaceholder('e.g. Kiosk photos').fill('Kiosk photos')
      await page.getByRole('button', { name: 'Create folder' }).click()
      await page.locator('.files-hub-crumb').waitFor({ timeout: 10000 })
      await page.locator('.files-hub-target-hint').waitFor({ timeout: 5000 })
      await page.locator('input[type=file]').first().setInputFiles(img)
      await page.locator('.files-hub-card.is-image').first().waitFor({ timeout: 15000 })
      await page.waitForTimeout(500)
      let rows = await meta(page)
      const kiosk = rows.find((row) => row.kind === 'folder' && row.name === 'Kiosk photos')
      assert.ok(kiosk, `${label}: folder created`)
      let files = rows.filter((row) => row.kind !== 'folder')
      assert.equal(files.length, 1, `${label}: one upload`)
      assert.equal(files[0].parentId, kiosk.id, `${label}: upload after creating a folder saves inside it`)

      // Back to root, upload a loose photo there.
      await page.locator('.files-hub-crumb').getByRole('button', { name: 'Files' }).click()
      await page.locator('.files-hub-card.is-folder').first().waitFor({ timeout: 10000 })
      await page.locator('input[type=file]').first().setInputFiles(img)
      await page.locator('.files-hub-card.is-image').first().waitFor({ timeout: 15000 })
      await page.waitForTimeout(500)
      rows = await meta(page)
      const loose = rows.filter((row) => row.kind !== 'folder' && !row.parentId)
      assert.equal(loose.length, 1, `${label}: one loose photo at root`)

      // 2. Dropping an image onto a folder card saves it inside that folder, not at root.
      await dropOn(page, '.files-hub-card.is-folder')
      await page.waitForTimeout(2500)
      rows = await meta(page)
      files = rows.filter((row) => row.kind !== 'folder')
      assert.equal(files.length, 3, `${label}: drop added exactly one photo`)
      assert.equal(files.filter((row) => !row.parentId).length, 1, `${label}: folder-card drop does not land at root`)
      assert.equal(files.filter((row) => row.parentId === kiosk.id).length, 2, `${label}: folder-card drop saves inside the folder`)
      assert.equal(await page.locator('.files-hub-card.is-image').count(), 1, `${label}: root still shows only the loose photo`)

      // 3. Moving the loose photo into the folder.
      await page.getByRole('button', { name: 'Move to folder' }).first().click()
      await page.locator('.files-hub-move').getByRole('button', { name: 'Kiosk photos' }).click()
      await page.waitForTimeout(800)
      rows = await meta(page)
      const moved = rows.find((row) => row.id === loose[0].id)
      assert.equal(moved.parentId, kiosk.id, `${label}: moved photo keeps the folder parentId in listHubMeta`)
      assert.equal(rows.filter((row) => row.kind !== 'folder' && !row.parentId).length, 0, `${label}: moved photo left root`)
      assert.equal(await page.locator('.files-hub-card.is-image').count(), 0, `${label}: root no longer shows the moved photo`)
      await page.locator('.files-hub-card.is-folder .files-hub-thumb').first().click()
      await page.locator('.files-hub-card.is-image').first().waitFor({ timeout: 10000 })
      assert.equal(await page.locator('.files-hub-card.is-image').count(), 3, `${label}: folder shows all three photos`)
      assert.equal(errors.length, 0, `${label}: no page errors ${errors.join(' | ')}`)
      console.log(`files-hub browser checks ok (${label})`)
      await context.close()
    }
  } finally {
    await browser.close()
    await server.close()
  }
}

// Folder cards accept drops and save straight into that folder.
assert.match(filesHub, /\{\.\.\.folderDropHandlers\(folder\)\}/)
for (const handler of ['onDragEnter', 'onDragOver', 'onDragLeave', 'onDrop']) assert.match(filesHub, new RegExp(`${handler}: \\(event\\) =>`))
assert.match(filesHub, /addFiles\(files, folder\.id, folder\.name\)/)
assert.match(filesHub, /is-drop-target/)
assert.match(filesCss, /\.files-hub-card\.is-folder\.is-drop-target/)
assert.match(filesHub, /files-hub-target-hint/)
assert.match(store, /export async function moveHubFile\(id, parentId\)/)
assert.match(store, /export async function listHubFolders\(\)/)
assert.match(filesHub, /moveHubFile\(item\.id, destination\.id\)/)

await runBrowserChecks()

console.log('files-hub smoke ok')
