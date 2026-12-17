// BD-79b: Michelle adds photos to many products back to back. This drives the real hub in
// Chrome against the REAL Worker code (in-memory GitHub, small latency) and checks that
// every photo save lands by itself: no "Photo save is still queued" toast, no stuck Retry sync.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, rmSync, symlinkSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import worker from '../worker/github-save/src/index.js'

const JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wCEAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==', 'base64')
const photo = (n) => { const p = `/tmp/bd79b-photo-${n}.jpg`; writeFileSync(p, Buffer.concat([JPEG, Buffer.from(`bd79b-${n}-padding-xxxxxxxxxxxxxxxxxxxx`)])); return p }
const LAT = Number(process.env.GH_LATENCY_MS || 300)
const PORT = Number(process.env.E2E_PORT || 4181)
const ORIGIN = `http://127.0.0.1:${PORT}`
const SHOT = process.env.BD79B_SHOT_PREFIX || ''

const files = new Map()
const setFile = (p, bytes) => files.set(p, { sha: createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'), content: bytes.toString('base64') })
const row = (id, name, imageUrl = '', extras = []) => ({ id, name, category: 'Racks & Shelves', status: 'Active', imageUrl, extraImageUrls: extras, photoConfirmed: Boolean(imageUrl), imageSource: imageUrl ? 'GitHub Pages' : '' })
setFile('products.json', Buffer.from(JSON.stringify({ exportedAt: '2026-12-07T00:00:00Z', count: 8, products: [
  row('BR-911', 'Rack Alpha', 'images/products/BR-911-aaaa.jpg', ['images/products/BR-911-2-bbbb.jpg']),
  row('BR-912', 'Rack Beta', 'images/products/BR-912-aaaa.jpg'),
  row('BR-913', 'Rack Gamma'),
  row('BR-914', 'Rack Delta', 'images/products/BR-914-aaaa.jpg'),
  // Older catalog rows keep their cover on the app host, a relative app path, or only in the bundled override list.
  row('BR-048', 'King Bed Frame', 'https://brutti-team.github.io/brutti-ai-marketing-hub/product-photos/BR-048-photo.jpg'),
  row('BR-229', 'Nook Cafe Table', 'https://brutti-team.github.io/brutti-ai-marketing-hub/product-photos/BR-229-photo.jpg', ['images/products/BR-229-2-5157159d61d9f53019a7.jpg']),
  row('BR-008', 'Woody Picnic Table', '/brutti-ai-marketing-hub/product-photos/BR-008-photo.jpg', ['images/products/BR-008-2-70ca63f4503b2896ad0e.jpg']),
  row('BR-006', 'Dangsanak Dining Table'),
], }, null, 2) + '\n'))
const catalog = () => Buffer.from(files.get('products.json').content, 'base64').toString('utf8')
const ghCalls = []
globalThis.fetch = async (url, options = {}) => {
  await new Promise((r) => setTimeout(r, LAT))
  const target = new URL(url)
  assert.equal(target.origin, 'https://api.github.com')
  const p = decodeURIComponent(target.pathname.replace('/repos/test/data/contents/', ''))
  const current = files.get(p)
  if (options.method !== 'PUT') {
    if (!current) return Response.json({ message: 'Not found' }, { status: 404 })
    return Response.json({ sha: current.sha, encoding: 'base64', content: current.content })
  }
  const put = JSON.parse(options.body)
  if ((put.sha || null) !== (current?.sha || null)) return Response.json({ message: 'sha mismatch' }, { status: 409 })
  ghCalls.push(p)
  setFile(p, Buffer.from(put.content, 'base64'))
  return Response.json({ content: { path: p } })
}
const env = { GITHUB_OWNER: 'test', GITHUB_REPO: 'data', GITHUB_TOKEN: 'fixture', WORKSPACE_KEY: 'test-key' }

const workerCalls = []
// Scenario 'parked': the Worker answers 409 GALLERY_CONFLICT for Rack Beta this many times in a row.
let conflictsLeft = Number(process.env.BD79B_CONFLICTS || 0)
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
const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] })
const context = await browser.newContext({ viewport: { width: Number(process.env.E2E_W || 1280), height: Number(process.env.E2E_H || 900) } })
const page = await context.newPage()
// Prepare valid, distinct browser-generated PNG files for every upload scenario.
for (const [index, name] of ['h-0','i-0','j-0','k-0','a-0','b-0','b-1','c-0','d-0','e-0','e-1','f-0','g-0','p-0','q-0'].entries()) {
  await page.setContent(`<div style="width:320px;height:240px;background:hsl(${index * 29},55%,42%)"></div>`)
  await page.screenshot({ path: photo(name) })
}
const pageErrors = []
page.on('pageerror', (e) => pageErrors.push(String(e)))
const toasts = new Set()

await page.route('**/*', async (route) => {
  const url = route.request().url()
  if (url.startsWith(ORIGIN)) return route.continue()
  if (url.includes('products.json')) return route.fulfill({ status: 200, contentType: 'application/json', body: catalog() })
  if (url.includes('brutti-ai.workers.dev')) {
    const u = new URL(url)
    const raw = route.request().postData() || ''
    let forced = null
    try { if (conflictsLeft > 0 && JSON.parse(raw).product?.name === 'Rack Beta') { conflictsLeft -= 1; forced = { error: 'Gallery changed since this edit.', code: 'GALLERY_CONFLICT' } } } catch { /* not JSON */ }
    if (forced) { workerCalls.push({ path: u.pathname, status: 409, name: 'Rack Beta', photos: 0, resp: 'forced conflict', at: Date.now() }); return route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify(forced) }) }
    const headers = { 'Content-Type': 'application/json', 'X-Brutti-Workspace-Key': 'test-key' }
    const res = await worker.fetch(new Request(`https://worker.example${u.pathname}`, { method: route.request().method(), headers, body: route.request().method() === 'POST' ? raw : undefined }), env)
    const text = await res.text()
    let body = {}
    try { body = JSON.parse(raw) } catch { /* empty */ }
    workerCalls.push({ path: u.pathname, status: res.status, name: body.product?.name, photos: (body.photos || []).length, gallery: body.gallery, base: body.baseGallery, resp: text.slice(0, 160), at: Date.now() })
    return route.fulfill({ status: res.status, contentType: 'application/json', body: text })
  }
  if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) return route.fulfill({ status: 200, contentType: 'text/css', body: '/* mocked */' })
  if (url.includes('github.com') || url.includes('githubusercontent.com') || url.includes('workers.dev')) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ products: [], ok: true, items: [], posts: [] }) })
  if (route.request().method() === 'GET' && (url.endsWith('.json') || url.includes('/meta/'))) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ posts: [], items: [], tools: [], kols: [] }) })
  return route.continue()
})
await page.addInitScript(() => {
  globalThis.__bruttiParkedRetryMs = 4000
  localStorage.setItem('brutti-ui-language-v1', 'en')
  localStorage.setItem('brutti-github-workspace-key-v1', 'test-key')
  localStorage.setItem('brutti-github-worker-url-v1', 'https://brutti-github-save.brutti-ai.workers.dev')
})
const shot = async (n) => { if (SHOT) await page.screenshot({ path: `${SHOT}-${n}.png` }) }
const syncLabel = () => page.getByRole('button', { name: /GitHub sync|Retry sync|Pending|Synced|Sync/i }).first().innerText().catch(() => '')
const watchToasts = async () => { const t = await page.locator('[role="status"], .toast, [class*="toast"]').allInnerTexts().catch(() => []); t.filter(Boolean).forEach((x) => toasts.add(x.trim())) }

const card = (name) => page.locator('article.product-card').filter({ has: page.getByRole('heading', { name, exact: true }) }).first()
async function addPhotos(name, count, tag, { isNew = false } = {}) {
  if (isNew) { await page.getByRole('button', { name: /Add product/i }).click(); await page.getByLabel('Product name').fill(name) }
  else { await card(name).getByRole('button', { name: new RegExp(`Edit ${name}`, 'i') }).click(); await page.getByLabel('Product name').waitFor() }
  const input = page.locator('input[type="file"][accept*="image"]').first()
  for (let i = 0; i < count; i += 1) {
    const before = await page.locator('.photo-strip-item').count()
    await input.setInputFiles(photo(`${tag}-${i}`))
    await page.waitForFunction((n) => globalThis.document.querySelectorAll(".photo-strip-item").length > n, before, { timeout: 8000 })
  }
  await page.getByRole('button', { name: /^Save$/ }).click()
  await page.getByRole('heading', { name, exact: true }).first().waitFor({ timeout: 10000 })
  await watchToasts()
}

let failed = false
try {
  await page.goto(`${ORIGIN}/brutti-ai-marketing-hub/`, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.waitForFunction('document.querySelector("#root")?.childElementCount > 0', null, { timeout: 30000 })
  await page.getByRole('button', { name: /Product Library|Pustaka Produk/i }).first().click({ timeout: 30000 })
  await page.getByRole('heading', { name: /Product Library|Pustaka Produk/ }).waitFor({ timeout: 15000 })
  await page.waitForTimeout(1500)

  const scenario = process.env.BD79B_SCENARIO || 'rapid'
  if (scenario === 'parked') {
    await addPhotos('Rack Beta', 1, 'p')          // Worker says "gallery changed" 3 times in a row
    await page.waitForTimeout(2500)
    await addPhotos('Rack Gamma', 1, 'q')         // a normal save made while the old one is parked
    await page.waitForTimeout(2500)
    await shot('parked-toast')
    for (let i = 0; i < 12; i += 1) { await page.waitForTimeout(5000); await page.evaluate(() => globalThis.dispatchEvent(new Event("focus"))); await watchToasts(); if (/Synced/i.test(await syncLabel())) break }
  }
  if (scenario === 'rapid') {
    await addPhotos('King Bed Frame', 1, 'h')
    await addPhotos('Nook Cafe Table', 1, 'i')
    await addPhotos('Woody Picnic Table', 1, 'j')
    await addPhotos('Dangsanak Dining Table', 1, 'k')
    await addPhotos('Rack Beta', 1, 'a')          // A
    await addPhotos('Rack Gamma', 2, 'b')         // B: right away, A still uploading
    await addPhotos('Rack Beta', 1, 'c')          // C: same product again while A/B in flight
    await addPhotos('Rack Alpha', 1, 'd')         // D: product that already has 2 photos
    await addPhotos('Rack New', 2, 'e', { isNew: true }) // E: brand new product with photos
    await addPhotos('Rack Delta', 1, 'f')
    await addPhotos('Rack New', 1, 'g')           // F: edit the new product again
  }
  for (let i = 0; i < 40; i += 1) { await page.waitForTimeout(1000); await watchToasts(); if (/Synced/i.test(await syncLabel())) break }
  await page.waitForTimeout(1500)
  await watchToasts()
  await shot('final')
  const label = await syncLabel()
  const products = JSON.parse(catalog()).products
  console.log('sync label:', JSON.stringify(label))
  console.log('toasts seen:', JSON.stringify([...toasts]))
  console.log('worker calls:', JSON.stringify(workerCalls.map((c) => ({ p: c.path, s: c.status, n: c.name, ph: c.photos, r: c.status !== 200 ? c.resp : undefined })), null, 0))
  console.log('catalog:', JSON.stringify(products.map((p) => ({ n: p.name, c: p.imageUrl && p.imageUrl.slice(0, 30), e: (p.extraImageUrls || []).length }))))
  const byBeta = () => products.find((p) => p.name === 'Rack Beta')
  const bad = workerCalls.filter((c) => c.status >= 400)
  if (scenario === 'parked') {
    assert.ok(workerCalls.some((c) => c.name === 'Rack Beta' && c.status === 200), 'the parked Rack Beta photo must land by itself')
    assert.equal([byBeta().imageUrl, ...byBeta().extraImageUrls].filter(Boolean).length, 2, 'Beta: 1 old + 1 new photo')
    assert.doesNotMatch(label, /Retry sync|Pending/i, `sync button stuck: ${label}`)
    console.log('PASS: parked photo edit retried and landed by itself; toasts:', [...toasts].join(' | '))
    { await browser.close().catch(() => {}); await server.close().catch(() => {}); if (madeSrcLink) { try { rmSync(srcLink) } catch { /* best-effort */ } } process.exit(0) }
  }
  assert.doesNotMatch(label, /Retry sync|Pending/i, `sync button stuck: ${label}`)
  assert.ok(![...toasts].some((t) => /still queued|Invalid gallery|Retry/i.test(t)), `error toast shown: ${[...toasts].join(' | ')}`)
  assert.equal(pageErrors.length, 0, pageErrors.join('\n'))
  const byName = (n) => products.find((p) => p.name === n)
  assert.equal([byName('King Bed Frame').imageUrl, ...byName('King Bed Frame').extraImageUrls].filter(Boolean).length, 2, 'King Bed: 1 old + 1 new')
  assert.equal([byName('Nook Cafe Table').imageUrl, ...byName('Nook Cafe Table').extraImageUrls].filter(Boolean).length, 3, 'Nook: 2 old + 1 new')
  assert.equal([byName('Woody Picnic Table').imageUrl, ...byName('Woody Picnic Table').extraImageUrls].filter(Boolean).length, 3, 'Woody: 2 old + 1 new')
  assert.equal([byName('Dangsanak Dining Table').imageUrl, ...byName('Dangsanak Dining Table').extraImageUrls].filter(Boolean).length, 2, 'Dangsanak: bundled photo kept + 1 new')
  assert.equal([byName('Rack Beta').imageUrl, ...byName('Rack Beta').extraImageUrls].filter(Boolean).length, 3, 'Beta: 1 old + 2 new photos')
  assert.equal([byName('Rack Gamma').imageUrl, ...byName('Rack Gamma').extraImageUrls].filter(Boolean).length, 2, 'Gamma: 2 new photos')
  assert.equal([byName('Rack Alpha').imageUrl, ...byName('Rack Alpha').extraImageUrls].filter(Boolean).length, 3, 'Alpha: 2 old + 1 new')
  assert.equal([byName('Rack New').imageUrl, ...byName('Rack New').extraImageUrls].filter(Boolean).length, 3, 'New: 2 + 1 photos')
  console.log(`PASS: every photo save landed by itself (${bad.length} Worker rejections along the way).`)
} catch (error) {
  failed = true
  await shot('fail').catch(() => {})
  console.error('FAIL:', error.message)
  console.error('worker calls:', JSON.stringify(workerCalls.map((c) => ({ p: c.path, s: c.status, n: c.name, ph: c.photos, r: c.status !== 200 ? c.resp : undefined, g: c.status !== 200 ? c.gallery : undefined, b: c.status !== 200 ? c.base : undefined }))))
  console.error('toasts:', JSON.stringify([...toasts]))
  process.exitCode = 1
} finally {
  await browser.close().catch(() => {})
  await server.close().catch(() => {})
  if (madeSrcLink) { try { rmSync(srcLink) } catch { /* best-effort */ } }
}
if (failed) process.exitCode = 1
