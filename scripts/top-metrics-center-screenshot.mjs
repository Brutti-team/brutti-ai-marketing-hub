import assert from 'node:assert/strict'
import { existsSync, mkdirSync, symlinkSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const PORT = Number(process.env.E2E_PORT || 4776)
const ORIGIN = `http://127.0.0.1:${PORT}`
const BASE = `${ORIGIN}/brutti-ai-marketing-hub/`
const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const outDir = process.env.SHOT_DIR || '/opt/cursor/artifacts'
mkdirSync(outDir, { recursive: true })

const now = Date.now()
const posts = Array.from({ length: 6 }, (_, i) => {
  const instagram = i % 2 === 0
  return {
    sourceId: `metrics-${i + 1}`,
    platform: instagram ? 'instagram' : 'facebook',
    createdTime: new Date(now - i * 8 * 60 * 60 * 1000).toISOString(),
    message: instagram ? `IG top ${i + 1}` : `FB top ${i + 1}`,
    permalink: 'https://example.com/post',
    format: i % 3 === 0 ? 'reel' : 'photo',
    thumbnailUrl: `${BASE}icons/${instagram ? 'instagram' : 'facebook'}-logo.png`,
    views: 2800 - i * 220,
    reach: 1400 - i * 90,
    reactions: 40 + i,
    comments: 5,
    shares: 2,
    saves: 1,
    engagement: 80 - i * 8,
  }
})
const insights = {
  sourceUpdatedAt: new Date(now).toISOString(),
  syncedPostCount: posts.length,
  facebook: { topPosts: posts.filter((p) => p.platform !== 'instagram') },
  instagram: { topPosts: posts.filter((p) => p.platform === 'instagram') },
}

const srcLink = path.join(repoRoot, 'app/src')
if (!existsSync(srcLink)) symlinkSync(path.join(repoRoot, 'src'), srcLink)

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

async function shot(name, viewport) {
  const page = await browser.newPage({ viewport })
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
  await page.locator('.mmd-posts').first().waitFor({ timeout: 20000 })
  const card = page.locator('.mmd-card:has(.mmd-posts)').first()
  await card.scrollIntoViewIfNeeded()
  const stats = await card.evaluate((root) => {
    const head = root.querySelector('.mmd-post-head')
    const row = root.querySelector('.mmd-post:not(.mmd-post-head)')
    const headers = [...(head?.querySelectorAll('.mmd-sort-col') || [])].map((el) => {
      const box = el.getBoundingClientRect()
      return { mid: box.left + box.width / 2, text: el.textContent.trim() }
    })
    const values = [...(row?.querySelectorAll('b') || [])].map((el) => {
      const box = el.getBoundingClientRect()
      return { mid: box.left + box.width / 2, label: el.getAttribute('data-label') }
    })
    return {
      headText: head?.innerText || '',
      headers,
      values,
    }
  })
  await card.screenshot({ path: path.join(outDir, `top-metrics-${name}.png`) })
  await page.screenshot({ path: path.join(outDir, `top-metrics-${name}-page.png`), fullPage: false })
  await page.close()
  return stats
}

const laptop = await shot('laptop', { width: 1440, height: 900 })
const phone = await shot('phone', { width: 390, height: 844 })
await browser.close()
await server.close()

assert.doesNotMatch(laptop.headText, /\bPost\b/)
assert.equal(laptop.headers.length, 3)
assert.equal(laptop.values.length, 3)
laptop.headers.forEach((header, i) => {
  assert.ok(Math.abs(header.mid - laptop.values[i].mid) < 12, `${header.text} should sit over its figure`)
})
assert.equal(phone.values.length, 3)
console.log(path.join(outDir, 'top-metrics-laptop.png'))
