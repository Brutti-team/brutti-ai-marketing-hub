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
assert.match(filesHub, /Create a folder with “New folder”, then upload images inside it\./)
assert.doesNotMatch(filesHub, /Files \(outside folders\)/)
assert.match(filesHub, /if \(!targetFolderId\) \{\s*setError\(ROOT_UPLOAD_NOTICE\)/)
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
assert.match(filesCss, /\.files-hub-drop\.is-inside-folder \{\s*cursor: pointer/)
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
      // Default UI language is BM, which renames 'New folder' / 'Create folder' and the placeholder once the language lock runs; pin English so the selectors stay stable.
      await context.addInitScript(() => { try { globalThis.localStorage.setItem('brutti-ui-language-v1', 'en') } catch { /* ignore */ } })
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

      // Back to root: clicking empty space or dropping on the root background must not create a loose photo.
      await page.locator('.files-hub-crumb').getByRole('button', { name: 'Files' }).click()
      await page.locator('.files-hub-card.is-folder').first().waitFor({ timeout: 10000 })
      assert.equal(await page.locator('.files-hub-drop.is-root').count(), 1, `${label}: root drop area marked is-root`)
      let chooserOpened = false
      const onChooser = () => { chooserOpened = true }
      page.on('filechooser', onChooser)
      const emptyPoint = await page.evaluate(() => {
        const box = globalThis.document.querySelector('.files-hub-drop').getBoundingClientRect()
        for (let y = box.bottom - 12; y > box.top + 12; y -= 12) {
          for (let x = box.right - 12; x > box.left + 12; x -= 24) {
            const el = globalThis.document.elementFromPoint(x, y)
            if (el && el.closest('.files-hub-drop') && !el.closest('.files-hub-card, button, input, a, label')) return { x, y }
          }
        }
        return null
      })
      assert.ok(emptyPoint, `${label}: found empty root space`)
      await page.mouse.click(emptyPoint.x, emptyPoint.y)
      await page.waitForTimeout(600)
      page.off('filechooser', onChooser)
      assert.equal(chooserOpened, false, `${label}: clicking empty root space does not open the file picker`)
      await page.locator('.files-hub-error').filter({ hasText: /before uploading images|sebelum upload gambar/ }).waitFor({ timeout: 5000 })
      // A file chosen while at root (for example via a stale picker) is still refused by addFiles.
      await page.locator('input[type=file]').first().setInputFiles(img)
      await page.waitForTimeout(1200)
      // Drop on the root background, in the empty area below the cards.
      const dropHandle = await page.evaluateHandle(async (url) => {
        const blob = await (await fetch(url)).blob()
        const dt = new globalThis.DataTransfer()
        dt.items.add(new File([blob], 'loose-drop.jpg', { type: blob.type || 'image/jpeg' }))
        return dt
      }, `${BASE}catalog-products/${img.split('/').pop()}`)
      const rootTarget = page.locator('.files-hub-drop')
      await rootTarget.dispatchEvent('dragenter', { dataTransfer: dropHandle })
      await rootTarget.dispatchEvent('dragover', { dataTransfer: dropHandle })
      assert.equal(await page.locator('.files-hub-drop.is-dragging').count(), 0, `${label}: root background shows no drop highlight`)
      await rootTarget.dispatchEvent('drop', { dataTransfer: dropHandle })
      await page.waitForTimeout(1200)
      await page.locator('.files-hub-error').filter({ hasText: /drop images onto a folder first|atas folder dulu/ }).waitFor({ timeout: 5000 })
      rows = await meta(page)
      assert.equal(rows.filter((row) => row.kind !== 'folder' && !row.parentId).length, 0, `${label}: no loose photo created at root`)
      assert.equal(rows.filter((row) => row.kind !== 'folder').length, 1, `${label}: root attempts added no photos`)
      assert.equal(await page.locator('.files-hub-card.is-image').count(), 0, `${label}: root shows no loose photo`)

      // Seed one legacy loose photo at root so the move-into-folder path can be checked.
      await page.evaluate(async (url) => {
        const blob = await (await fetch(url)).blob()
        const db = await new Promise((resolve, reject) => {
          const request = globalThis.indexedDB.open('brutti-hub-files-v1')
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        await new Promise((resolve, reject) => {
          const tx = db.transaction('files', 'readwrite')
          tx.objectStore('files').put({ id: 'legacy-loose', kind: 'file', name: 'legacy.webp', mimeType: blob.type || 'image/jpeg', bytes: blob.size, blob, parentId: '', createdAt: new Date().toISOString(), updatedAt: Date.now() })
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        })
        db.close()
      }, `${BASE}catalog-products/${img.split('/').pop()}`)
      await page.reload({ waitUntil: 'domcontentloaded' })
      await page.locator('.files-hub-card.is-image').first().waitFor({ timeout: 15000 })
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

      // Lightbox keyboard navigation follows the current folder list and wraps both directions.
      await page.locator('.files-hub-card.is-image .files-hub-thumb').first().click()
      const lightbox = page.locator('.files-hub-lightbox')
      await lightbox.waitFor({ timeout: 5000 })
      const expectActivePhoto = async (photo) => {
        await lightbox.locator('.files-hub-lightbox-dots button').nth(photo - 1).and(lightbox.locator('button[aria-current="true"]')).waitFor({ timeout: 5000 })
      }
      await expectActivePhoto(1)
      await page.keyboard.press('ArrowLeft')
      await expectActivePhoto(3)
      await page.keyboard.press('ArrowRight')
      await expectActivePhoto(1)
      await lightbox.locator('.files-hub-lightbox-arrow.is-next').click()
      await expectActivePhoto(2)
      await page.keyboard.press('Escape')
      await lightbox.waitFor({ state: 'hidden', timeout: 5000 })

      // 4. Inside a folder, the move menu never offers moving back out to loose root (needs a second folder).
      await page.locator('.files-hub-crumb').getByRole('button', { name: 'Files' }).click()
      await page.locator('.page-actions .button.primary').first().click()
      await page.getByPlaceholder('e.g. Kiosk photos').fill('Showroom photos')
      await page.locator('.files-hub-new-folder button[type=submit]').click()
      await page.locator('.files-hub-crumb').waitFor({ timeout: 10000 })
      await page.locator('.files-hub-crumb').getByRole('button', { name: 'Files' }).click()
      await page.locator('.files-hub-card.is-folder').filter({ hasText: 'Kiosk photos' }).locator('.files-hub-thumb').click()
      await page.locator('.files-hub-card.is-image').first().waitFor({ timeout: 10000 })
      await page.getByRole('button', { name: 'Move to folder' }).first().click()
      await page.locator('.files-hub-move').waitFor({ timeout: 5000 })
      assert.equal(await page.locator('.files-hub-move').getByRole('button', { name: 'Showroom photos' }).count(), 1, `${label}: move menu offers the other folder`)
      await page.waitForTimeout(300)
      assert.equal(await page.getByRole('button', { name: 'Files (outside folders)' }).count(), 0, `${label}: no move-out-to-root option`)
      if (await page.locator('.files-hub-move').count()) await page.locator('.files-hub-move-cancel').click()

      // 5. Opening a folder and uploading (picker) saves inside that folder.
      assert.equal(await page.locator('.files-hub-drop.is-inside-folder').count(), 1, `${label}: inside folder drop area is clickable`)
      await page.locator('input[type=file]').first().setInputFiles(img)
      await page.waitForTimeout(2000)
      rows = await meta(page)
      assert.equal(rows.filter((row) => row.kind !== 'folder' && row.parentId === kiosk.id).length, 4, `${label}: upload inside an opened folder saves in it`)
      assert.equal(rows.filter((row) => row.kind !== 'folder' && !row.parentId).length, 0, `${label}: still no loose photos at root`)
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
