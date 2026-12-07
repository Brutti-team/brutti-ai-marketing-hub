// BD-79: the Worker rejects a whole photo save with "Invalid gallery URL." when
// the gallery carries a data:/blob:/javascript: entry. This drives the real hub
// in Chrome against a mock Worker that applies the same validation, re-opens a
// product whose photo was kept on this device, reorders photos, saves, and
// checks that the save is accepted and no unsafe URL reaches the Worker.
import assert from 'node:assert/strict'
import { existsSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const JPEG_A = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64')
const photoA = '/tmp/bd79-photo-a.jpg'
const photoB = '/tmp/bd79-photo-b.jpg'
writeFileSync(photoA, JPEG_A)
writeFileSync(photoB, Buffer.concat([JPEG_A, Buffer.from('bd79-second-photo-padding-to-differ')]))

const PORT = Number(process.env.E2E_PORT || 4179)
const ORIGIN = `http://127.0.0.1:${PORT}`
const BASE = `${ORIGIN}/brutti-ai-marketing-hub/`
const SHOT = process.env.BD79_SHOT_PREFIX || ''
const UNSAFE = /^(data:|blob:|javascript:)/i

const catalog = () => ({
  exportedAt: '2026-12-07T01:27:50.467Z',
  count: 1,
  products: [
    { id: 'BR-901', name: 'Gallery Probe Rack', category: 'Racks & Shelves', status: 'Active', imageUrl: '', extraImageUrls: [], photoConfirmed: false },
  ],
})

let workerCalls = []
const rejected = []
const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const srcLink = path.join(repoRoot, 'app/src')
const madeSrcLink = !existsSync(srcLink)
if (madeSrcLink) symlinkSync(path.join(repoRoot, 'src'), srcLink)
const server = await createServer({
  configFile: fileURLToPath(new URL('../vite.config.js', import.meta.url)),
  plugins: [{ name: 'e2e-src-under-base', enforce: 'post', transformIndexHtml: (html) => html.replaceAll('src="../src/', 'src="/brutti-ai-marketing-hub/src/').replaceAll('src="/src/', 'src="/brutti-ai-marketing-hub/src/') }],
  server: { port: PORT, strictPort: true, host: '127.0.0.1', fs: { allow: [repoRoot] } },
  logLevel: 'error',
})
await server.listen()
// E2E_USERDATA keeps this browser profile between runs, so a stuck queued save
// made by one build can be healed by the next. PHASE: full (default) | stuck | heal.
const PHASE = process.env.BD79_PHASE || 'full'
const viewport = { width: Number(process.env.E2E_W || 1280), height: Number(process.env.E2E_H || 900) }
const launchArgs = ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu']
const context = process.env.E2E_USERDATA
  ? await chromium.launchPersistentContext(process.env.E2E_USERDATA, { channel: 'chrome', args: launchArgs, viewport })
  : await (await chromium.launch({ channel: 'chrome', args: launchArgs })).newContext({ viewport })
const browser = { close: () => context.browser()?.close() ?? context.close() }
const page = context.pages()[0] || await context.newPage()
const consoleErrors = []
page.on('pageerror', (error) => consoleErrors.push(String(error)))

let savedSeq = 0
await page.route('**/*', async (route) => {
  const url = route.request().url()
  if (url.startsWith(ORIGIN)) return route.continue()
  if (url.includes('products.json')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(catalog()) })
  if (url.includes('brutti-ai.workers.dev')) {
    const p = new URL(url).pathname
    let body = {}
    try { body = route.request().postDataJSON() || {} } catch { /* empty */ }
    workerCalls.push({ path: p, body })
    if (p === '/v1/product/update' || p === '/v1/product/gallery') {
      const lists = [body.gallery?.cover, ...(body.gallery?.extras || []), body.baseGallery?.cover, ...(body.baseGallery?.extras || [])].filter((u) => typeof u === 'string')
      if (lists.some((u) => UNSAFE.test(u.trim()))) {
        rejected.push(body)
        return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: 'Invalid gallery URL.' }) })
      }
      savedSeq += 1
      const n = (body.photos || []).length
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, id: body.product?.id || 'BR-901', protectedUpdate: true, galleryReplaced: true, imageUrl: `images/products/BR-901-${savedSeq}.jpg`, extraImageUrls: Array.from({ length: Math.max(0, n - 1) }, (_, i) => `images/products/BR-901-${savedSeq}-${i + 2}.jpg`) }) })
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true }) })
  }
  if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.fulfill({ status: 200, contentType: 'text/css', body: '/* mocked */' })
  if (url.includes('github.com') || url.includes('githubusercontent.com') || url.includes('workers.dev')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ products: catalog().products, ok: true, items: [], posts: [] }) })
  if (route.request().method() === 'GET' && (url.endsWith('.json') || url.includes('/meta/'))) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ posts: [], items: [], tools: [], kols: [] }) })
  return route.continue()
})
await page.addInitScript(() => {
  localStorage.setItem('brutti-ui-language-v1', 'en')
  localStorage.setItem('brutti-github-workspace-key-v1', 'test-key')
  localStorage.setItem('brutti-github-worker-url-v1', 'https://brutti-github-save.brutti-ai.workers.dev')
})

const productCalls = () => workerCalls.filter((c) => c.path === '/v1/product/update' || c.path === '/v1/product/gallery')
async function until(fn, ms, label) {
  const t = Date.now()
  while (Date.now() - t < ms) { if (await fn()) return; await page.waitForTimeout(150) }
  throw new Error(`${label} timed out. rejected=${rejected.length} calls=${JSON.stringify(productCalls().map((c) => ({ p: c.path, g: c.body.gallery, n: (c.body.photos || []).length })))}`)
}
const card = () => page.locator('article.product-card').filter({ has: page.getByRole('heading', { name: 'Gallery Probe Rack', exact: true }) }).first()
const edit = async () => { await card().getByRole('button', { name: /Edit Gallery Probe Rack/i }).click(); await page.getByLabel('Product name').waitFor() }
const save = async () => page.getByRole('button', { name: /^Save$/ }).click()
const shot = async (name) => { if (SHOT) await page.screenshot({ path: `${SHOT}-${name}.png`, fullPage: false }) }

async function finish() {
  await context.close().catch(() => {})
  await server.close().catch(() => {})
  if (madeSrcLink) { try { rmSync(srcLink) } catch { /* best-effort */ } }
  process.exit(process.exitCode || 0)
}
let failed = false
try {
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForFunction('document.querySelector("#root")?.childElementCount > 0', null, { timeout: 30000 })
  await page.getByRole('button', { name: /Product Library|Pustaka Produk/i }).first().click({ timeout: 30000 })
  await page.getByRole('heading', { name: /Product Library|Pustaka Produk/ }).waitFor({ timeout: 15000 })

  if (PHASE === 'heal') {
    // Open the hub with the stuck edit still queued, press Retry sync, expect it to clear on its own.
    await page.waitForTimeout(1500)
    await shot('heal-before-retry')
    const sync = page.getByRole('button', { name: /GitHub sync|Retry sync|Pending/i }).first()
    const stuckLabel = await sync.innerText().catch(() => '')
    console.log('sync button before retry:', JSON.stringify(stuckLabel))
    if (await sync.count()) await sync.click().catch(() => {})
    await page.waitForTimeout(3500)
    await shot('heal-after-retry')
    const after = await page.getByRole('button', { name: /GitHub sync|Retry sync|Pending/i }).first().innerText().catch(() => '')
    console.log('sync button after retry:', JSON.stringify(after))
    assert.equal(rejected.length, 0, 'healed save was rejected again')
    assert.ok(productCalls().length >= 1, 'the stuck edit must be sent again')
    assert.doesNotMatch(after, /Retry sync|Pending/i, `still stuck: ${after}`)
    console.log('PASS: stuck queued save healed by Retry sync with no re-work.')
    await finish()
  }

  // 1. First photo on an empty product: the photo stays on this device as the cover preview.
  await edit()
  await page.locator('input[type="file"][accept*="image"]').first().setInputFiles(photoA)
  await page.locator('.photo-strip-item').first().waitFor()
  await save()
  await until(() => productCalls().length >= 1, 15000, 'first save')
  await page.waitForTimeout(800)

  // 2. Re-open the same product, add a second photo, then move the first photo to the end.
  await edit()
  await page.locator('input[type="file"][accept*="image"]').first().setInputFiles(photoB)
  await until(async () => (await page.locator('.photo-strip-item').count()) === 2, 8000, 'two photos in strip')
  const items = page.locator('.photo-strip-item')
  await items.nth(0).scrollIntoViewIfNeeded()
  await page.evaluate(() => globalThis.scrollBy(0, -120))
  const a = await items.nth(0).boundingBox()
  const b = await items.nth(1).boundingBox()
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2)
  await page.mouse.down()
  await page.mouse.move(a.x + a.width / 2 + 12, a.y + a.height / 2, { steps: 3 })
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 })
  await page.mouse.up()
  await page.waitForTimeout(600)
  await shot('edit-reordered')
  const before = productCalls().length
  await save()
  await until(() => productCalls().length > before, 15000, 'reorder save')
  await page.waitForTimeout(1200)
  await shot('after-save-toast')
  await page.waitForTimeout(1300)
  if (PHASE === 'stuck') {
    console.log(`STUCK phase: Worker rejected ${rejected.length} save(s); sync button: ${JSON.stringify(await page.getByRole('button', { name: /GitHub sync|Retry sync|Pending/i }).first().innerText().catch(() => ''))}`)
    await shot('stuck')
    await finish()
  }

  assert.equal(rejected.length, 0, `Worker rejected ${rejected.length} save(s) with Invalid gallery URL: ${JSON.stringify(rejected.map((r) => r.gallery))}`)
  for (const call of productCalls()) {
    for (const url of [call.body.gallery?.cover, ...(call.body.gallery?.extras || []), call.body.baseGallery?.cover, ...(call.body.baseGallery?.extras || [])]) {
      assert.ok(!UNSAFE.test(String(url || '').trim()), `unsafe gallery URL reached the Worker: ${String(url).slice(0, 40)}`)
    }
  }
  const label = await page.getByRole('button', { name: /GitHub sync/i }).first().innerText().catch(() => '')
  await shot('after-save')
  assert.doesNotMatch(label, /Retry sync|Pending/i, `sync button still stuck: ${label}`)
  const toastText = await page.locator('body').innerText()
  assert.ok(!/Invalid gallery URL/i.test(toastText), 'Invalid gallery URL toast is showing')
  console.log('PASS: product re-edit + reorder saves without Invalid gallery URL; Worker calls =', productCalls().length)
} catch (error) {
  failed = true
  await shot('fail').catch(() => {})
  console.error('FAIL:', error.message)
  console.error('rejected gallery payloads:', JSON.stringify(rejected.map((r) => ({ gallery: r.gallery && { cover: String(r.gallery.cover).slice(0, 30), extras: r.gallery.extras.map((u) => String(u).slice(0, 30)) }, base: r.baseGallery })), null, 1))
  process.exitCode = 1
} finally {
  await browser.close().catch(() => {})
  await server.close().catch(() => {})
  if (madeSrcLink) { try { rmSync(srcLink) } catch { /* best-effort */ } }
}
if (failed) process.exitCode = 1
