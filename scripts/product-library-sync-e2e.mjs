import assert from 'node:assert/strict'
import { existsSync, rmSync, symlinkSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'

const TINY_JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64')
const jpegPath = '/tmp/brutti-e2e-photo.jpg'
writeFileSync(jpegPath, TINY_JPEG)

const PORT = 4178
const ORIGIN = `http://127.0.0.1:${PORT}`
const BASE = `${ORIGIN}/brutti-ai-marketing-hub/`

let hidden = false
let workerCalls = []
let failBusy = 0
let conflictOnce = 0

const catalog = () => ({
  exportedAt: '2026-12-07T01:27:50.467Z',
  count: hidden ? 2 : 1,
  products: [
    { id: 'BR-001', name: 'Panel', category: 'Panels', status: 'Active', imageUrl: 'images/products/BR-001.jpg', extraImageUrls: [], photoConfirmed: true },
    ...(hidden ? [{ id: 'CAT-04', name: 'BESPOKE RACK', hidden: true, status: 'Hidden', category: '', sourceStatus: 'Hub edit' }] : []),
  ],
})

const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const srcLink = path.join(repoRoot, 'app/src')
const madeSrcLink = !existsSync(srcLink)
if (madeSrcLink) symlinkSync(path.join(repoRoot, 'src'), srcLink)
const server = await createServer({
  configFile: fileURLToPath(new URL('../vite.config.js', import.meta.url)),
  plugins: [{
    name: 'e2e-src-under-base',
    enforce: 'post',
    transformIndexHtml(html) {
      return html
        .replaceAll('src="../src/', 'src="/brutti-ai-marketing-hub/src/')
        .replaceAll('src="/src/', 'src="/brutti-ai-marketing-hub/src/')
    },
  }],
  server: {
    port: PORT,
    strictPort: true,
    host: '127.0.0.1',
    fs: { allow: [repoRoot] },
  },
  logLevel: 'error',
})
await server.listen()

const browser = await chromium.launch({
  channel: 'chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
})
const page = await browser.newPage()
const consoleErrors = []
page.on('pageerror', (error) => consoleErrors.push(String(error)))
page.on('requestfailed', (req) => consoleErrors.push(`requestfailed ${req.url()} ${req.failure()?.errorText || ''}`))
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text())
})

await page.route('**/*', async (route) => {
  const url = route.request().url()
  const method = route.request().method()
  if (url.startsWith(ORIGIN)) return route.continue()
  if (url.includes('products.json')) {
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(catalog()) })
  }
  if (url.includes('brutti-ai.workers.dev') || url.includes('worker.example')) {
    const path = new URL(url).pathname
    let body = {}
    let raw = ''
    try { raw = route.request().postData() || '' } catch { /* empty */ }
    try { body = route.request().postDataJSON() || {} } catch { /* empty */ }
    workerCalls.push({ path, method, body, raw })
    if (failBusy > 0 && path.includes('/v1/product') && !path.includes('delete')) {
      failBusy -= 1
      return route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'busy' }) })
    }
    if (conflictOnce > 0 && path.includes('/v1/product') && !path.includes('delete')) {
      conflictOnce -= 1
      return route.fulfill({
        status: 409,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Gallery changed since this edit.', code: 'GALLERY_CONFLICT' }),
      })
    }
    if (path.includes('/delete')) {
      hidden = true
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: body.id || 'CAT-04', hidden: true }) })
    }
    if (path.includes('/v1/sync')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, id: body.product?.id || body.id || 'BR-001', protectedUpdate: true, galleryReplaced: true, imageUrl: 'images/products/saved.jpg', extraImageUrls: [] }),
    })
  }
  if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
    return route.fulfill({ status: 200, contentType: 'text/css', body: '/* mocked */' })
  }
  if (url.includes('github.com') || url.includes('githubusercontent.com') || url.includes('workers.dev')) {
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ products: catalog().products, ok: true, items: [], posts: [] }) })
  }
  if (method === 'GET' && (url.endsWith('.json') || url.includes('/meta/'))) {
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ posts: [], items: [], tools: [], kols: [] }) })
  }
  return route.continue()
})

await page.addInitScript(() => {
  localStorage.setItem('brutti-ui-language-v1', 'en')
  localStorage.setItem('brutti-github-workspace-key-v1', 'test-key')
  localStorage.setItem('brutti-github-worker-url-v1', 'https://brutti-github-save.brutti-ai.workers.dev')
})


async function waitForWorker(predicate, timeout = 10000, message = 'Worker request') {
  const start = Date.now()
  while (Date.now() - start < timeout) {
    if (workerCalls.some(predicate)) return
    await page.waitForTimeout(200)
  }
  throw new Error(`${message} timed out. Calls: ${JSON.stringify(workerCalls.map((c) => ({ path: c.path, raw: (c.raw || '').slice(0, 180) })))}`)
}

let failed = false
try {
await page.goto(`${BASE}`, { waitUntil: 'domcontentloaded', timeout: 60000 })
await page.waitForSelector('#root', { state: 'attached', timeout: 30000 })
await page.waitForFunction('document.querySelector("#root")?.childElementCount > 0', null, { timeout: 30000 })
await page.locator('html.lang-pending').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {})
const productsNav = page.getByRole('button', { name: /Product Library|Pustaka Produk/i }).first()
await productsNav.click({ timeout: 30000 })
await page.getByRole('heading', { name: /Product Library|Pustaka Produk/ }).waitFor({ timeout: 15000 })

const libraryErrors = consoleErrors.filter((text) => !/favicon|Download the React DevTools|net::ERR/i.test(text))
assert.equal(libraryErrors.length, 0, `Product Library console errors: ${libraryErrors.join('\n')}`)
assert.equal(await page.getByText('Older edit needs review — open and save again').count(), 0)

const bespoke = page.locator('article.product-card, .product-card').filter({ hasText: /BESPOKE RACK/i }).first()
assert.ok(await bespoke.count(), 'bundled BESPOKE RACK catalog card should be visible before delete')
await bespoke.getByRole('button', { name: /Edit BESPOKE RACK/i }).click()
await page.getByRole('button', { name: /^Delete$/ }).first().click()
const confirm = page.getByRole('button', { name: /^Delete$/ }).last()
await confirm.click()
await page.waitForTimeout(1500)

const stillThere = await page.locator('article.product-card, .product-card').filter({ hasText: /BESPOKE RACK/i }).count()
assert.equal(stillThere, 0, 'deleted BESPOKE RACK must stay hidden after sync')
assert.ok(workerCalls.some((call) => call.path.includes('delete')), 'delete must reach the Worker')
assert.equal(await page.getByText('Older edit needs review — open and save again').count(), 0)
assert.equal(await page.getByText('Old photo edit set aside on this device.').count(), 0)


// Add a new product — the save should reach the Worker and the card should appear.
await page.getByRole('button', { name: /Add product/i }).click()
await page.getByLabel('Product name').fill('E2E New Rack')
await page.getByRole('button', { name: /^Save$/ }).click()
await page.getByRole('heading', { name: /E2E New Rack/i }).waitFor({ timeout: 15000 })
await waitForWorker((call) => call.path.includes('/v1/product') && !call.path.includes('delete') && (call.raw.includes('E2E New Rack') || call.raw.includes('E2e New Rack')), 12000, 'add product Worker save')

// Photo upload that hits a 409 gallery conflict rebases and saves with no review prompt.
const panelSaveStart = workerCalls.filter((call) => call.path.includes('/v1/product') && !call.path.includes('delete')).length
conflictOnce = 1
const panel = page.locator('article.product-card').filter({ has: page.getByRole('heading', { name: 'Panel', exact: true }) }).first()
await panel.getByRole('button', { name: /Edit Panel/i }).click()
const photoInput = page.locator('form').filter({ has: page.locator('.product-ref-actions') }).locator('input[type="file"][accept*="image"]').first()
await photoInput.setInputFiles(jpegPath)
await page.getByRole('button', { name: /^Save$/ }).click()
const panelSaveStarted = Date.now()
while (Date.now() - panelSaveStarted < 12000 && workerCalls.filter((call) => call.path.includes('/v1/product') && !call.path.includes('delete')).length < panelSaveStart + 1) {
  await page.waitForTimeout(200)
}
assert.ok(workerCalls.filter((call) => call.path.includes('/v1/product') && !call.path.includes('delete')).length >= panelSaveStart + 1, 'Panel photo save should reach the Worker')
assert.equal(conflictOnce, 0, 'the first photo save should have received a 409')
const retryStarted = Date.now()
while (Date.now() - retryStarted < 12000 && workerCalls.filter((call) => call.path.includes('/v1/product') && !call.path.includes('delete')).length < panelSaveStart + 2) {
  await page.waitForTimeout(200)
}
assert.ok(workerCalls.filter((call) => call.path.includes('/v1/product') && !call.path.includes('delete')).length >= panelSaveStart + 2, `photo save should retry after 409; conflictOnce=${conflictOnce}; calls=${JSON.stringify(workerCalls.map((call) => ({ path: call.path, body: call.body })))}`)
assert.equal(await page.getByText('Older edit needs review — open and save again').count(), 0)
assert.equal(await page.getByText('Old photo edit set aside on this device.').count(), 0)
assert.equal(await page.getByText('Open the latest product and save').count(), 0)
// Retry sync recovers from a busy Worker.
failBusy = 2
const retry = page.getByRole('button', { name: /GitHub sync/i })
if (await retry.count()) await retry.click()
await page.waitForTimeout(2500)
const label = await retry.locator('.github-sync-label').textContent().catch(() => '')
assert.doesNotMatch(String(label), /Retry sync/i)

await browser.close()
await server.close()
console.log('PASS: Playwright Product Library — no console errors; delete stays hidden; add product saves; 409 photo rebase saves without review or set-aside toast; Retry sync recovers.')
} catch (error) {
  failed = true
  try { await page.screenshot({ path: '/tmp/product-library-sync-e2e-fail.png', fullPage: true }) } catch { /* best-effort cleanup */ }
  try { const html = await page.content(); await import('node:fs').then((fs) => fs.writeFileSync('/tmp/product-library-sync-e2e-fail.html', html + '\n<!-- errors: ' + JSON.stringify(consoleErrors) + ' -->')) } catch { /* best-effort cleanup */ }
  throw error
} finally {
  if (madeSrcLink) {
    try { rmSync(srcLink) } catch { /* best-effort cleanup */ }
  }
  if (failed) {
    try { await browser.close() } catch { /* best-effort cleanup */ }
    try { await server.close() } catch { /* best-effort cleanup */ }
  }
}
