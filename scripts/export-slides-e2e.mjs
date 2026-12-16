// Clicks Dashboard → Export slide after the same thumbnails have already painted
// without CORS (the live phone/laptop case). The .pptx must download and the
// button must not stay on "Cuba lagi" / "Try again".
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const PORT = Number(process.env.E2E_PORT || 4751)
const ORIGIN = `http://127.0.0.1:${PORT}`
const BASE = `${ORIGIN}/brutti-ai-marketing-hub/`
const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const outDir = process.env.SHOT_DIR || '/opt/cursor/artifacts'
mkdirSync(outDir, { recursive: true })

const now = Date.now()
const posts = Array.from({ length: 12 }, (_, i) => {
  const instagram = i % 3 === 0
  return {
    sourceId: `export-${i + 1}`,
    platform: instagram ? 'instagram' : 'facebook',
    createdTime: new Date(now - i * 36 * 60 * 60 * 1000).toISOString(),
    message: instagram ? `IG post ${i + 1} — rak kayu.` : `FB post ${i + 1} — furniture BRUTTI.`,
    permalink: 'https://example.com/post',
    format: i % 4 === 0 ? 'reel' : 'photo',
    thumbnailUrl: `${BASE}icons/${instagram ? 'instagram' : 'facebook'}-logo.png`,
    views: 2200 + i * 90,
    reach: 1400 + i * 40,
    reactions: 50 + i,
    comments: 4,
    shares: 2,
    saves: 1,
    engagement: 57 + i,
  }
})
const insights = {
  sourceUpdatedAt: new Date(now).toISOString(),
  syncedPostCount: posts.length,
  facebook: { topPosts: posts.filter((p) => p.platform !== 'instagram') },
  instagram: { topPosts: posts.filter((p) => p.platform === 'instagram') },
}

const srcLink = path.join(repoRoot, 'app/src')
const madeSrcLink = !existsSync(srcLink)
if (madeSrcLink) symlinkSync(path.join(repoRoot, 'src'), srcLink)

const server = await createServer({
  configFile: fileURLToPath(new URL('../vite.config.js', import.meta.url)),
  plugins: [{
    name: 'e2e-src-under-base',
    enforce: 'post',
    transformIndexHtml: (html) => html
      .replaceAll('src="../src/', 'src="/brutti-ai-marketing-hub/src/')
      .replaceAll('src="/src/', 'src="/brutti-ai-marketing-hub/src/'),
  }],
  server: { port: PORT, strictPort: true, host: '127.0.0.1', fs: { allow: [repoRoot] } },
  logLevel: 'error',
})
await server.listen()

const browser = await chromium.launch({ channel: 'chrome', args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'] })

async function run(name, viewport, extras = {}) {
  const context = await browser.newContext({ viewport, acceptDownloads: true, ...extras })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (err) => errors.push(String(err)))
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()) })
  await page.addInitScript((data) => {
    localStorage.setItem('brutti-ui-theme', 'light')
    localStorage.setItem('brutti-ui-language-v1', 'en')
    localStorage.setItem('brutti-meta-dashboard-snapshot-v1', JSON.stringify({ savedAt: Date.now(), data }))
  }, insights)
  await page.route('**/*', async (route) => {
    const url = route.request().url()
    if (url.startsWith(ORIGIN)) return route.continue()
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
      return route.fulfill({ status: 200, contentType: 'text/css', body: '/* fonts mocked */' })
    }
    if (url.includes('posts-recent.json')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sourceUpdatedAt: insights.sourceUpdatedAt, posts }) })
    }
    if (url.includes('style-library.json')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"items":[]}' })
    if (url.includes('status.json')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ sourceUpdatedAt: insights.sourceUpdatedAt, syncedPostCount: posts.length, archiveCounts: {} }) })
    }
    if (url.includes('products.json')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"products":[]}' })
    if (url.includes('workers.dev') || url.includes('github.com') || url.includes('googleapis.com')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
    }
    return route.abort()
  })
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.waitForSelector('.mmd-export', { timeout: 20000 })
  // Paint thumbs the way the dashboard does (no CORS) so a tainted-canvas
  // export would have failed before this fix.
  await page.evaluate((src) => new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve()
    img.onerror = () => resolve()
    img.src = src
  }), posts[0].thumbnailUrl)
  const rest = path.join(outDir, `export-slide-${name}.png`)
  await page.screenshot({ path: rest, fullPage: false })
  const downloadP = page.waitForEvent('download', { timeout: 25000 })
  await page.locator('.mmd-export').click()
  const download = await downloadP
  const fileName = download.suggestedFilename()
  const dest = path.join(outDir, fileName)
  await download.saveAs(dest)
  await page.waitForTimeout(400)
  const label = (await page.locator('.mmd-export').textContent() || '').trim()
  const after = path.join(outDir, `export-slide-${name}-after.png`)
  await page.screenshot({ path: after, fullPage: false })
  await context.close()
  assert.equal(errors.filter((text) => /Export slide failed|tainted|SecurityError/i.test(text)).length, 0, errors.join('\n'))
  assert.doesNotMatch(label, /Cuba lagi|Try again/i)
  assert.match(fileName, /\.pptx$/i)
  assert.ok(fileName.startsWith('Brutti-Laporan-Pemasaran-'))
  const header = Buffer.alloc(4)
  const fd = await import('node:fs')
  const fh = fd.openSync(dest, 'r')
  fd.readSync(fh, header, 0, 4, 0)
  fd.closeSync(fh)
  assert.equal(header.toString(), 'PK\u0003\u0004')
  return { rest, after, fileName, label }
}

try {
  const laptop = await run('laptop', { width: 1440, height: 900 })
  const phone = await run('phone', { width: 390, height: 844 }, { isMobile: true, hasTouch: true, deviceScaleFactor: 2 })
  writeFileSync(path.join(outDir, 'export-slide-e2e.json'), JSON.stringify({ laptop, phone }, null, 2))
  console.log(JSON.stringify({ laptop, phone }, null, 2))
} finally {
  await browser.close()
  await server.close()
}
