import assert from 'node:assert/strict'
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'
import { buildSlideModel } from '../src/lib/exportSlidesModel.js'

const PORT = Number(process.env.E2E_PORT || 4755)
const ORIGIN = `http://127.0.0.1:${PORT}`
const BASE = `${ORIGIN}/brutti-ai-marketing-hub/`
const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const outDir = process.env.SHOT_DIR || '/opt/cursor/artifacts'
mkdirSync(outDir, { recursive: true })

const day = (d) => new Date(2026, 10, d).getTime()
const labels = Array.from({ length: 30 }, (_, i) => `d${i + 1}`)
const model = buildSlideModel({
  platform: 'all', monthKey: '', days: 30, topMonthKey: '2026-12',
  labels,
  series: [
    { id: 'facebook', name: 'Facebook', color: '#4f7bd8', values: labels.map((_, i) => (i % 7)) },
    { id: 'instagram', name: 'Instagram', color: '#d3628f', values: labels.map((_, i) => (i % 5) + 2) },
  ],
  now: { views: 58048, reach: 35504, interactions: 919, posts: 138, rate: 2.59 },
  before: { views: 137337, reach: 78976, interactions: 1156, posts: 137, rate: 1.46 },
  fb: { posts: 69, views: 26754, reach: 17645, interactions: 330 },
  ig: { posts: 69, views: 31294, reach: 17859, interactions: 589 },
  topPosts: [
    { platform: 'facebook', time: day(7), type: 'Gambar', title: 'Fourth place post', views: 410, reach: 180, interactions: 12, thumbnailUrl: '' },
    { platform: 'instagram', time: day(6), type: 'Carousel', title: 'Highest interactions this month', views: 2800, reach: 1148, interactions: 89, thumbnailUrl: '' },
    { platform: 'facebook', time: day(9), type: 'Video', title: 'Third by interactions', views: 980, reach: 620, interactions: 31, thumbnailUrl: '' },
    { platform: 'instagram', time: day(4), type: 'Reel', title: 'Second strongest post', views: 1940, reach: 870, interactions: 64, thumbnailUrl: '' },
  ],
  syncedAt: '2026-12-09T09:03:39.343Z', rangeFrom: day(11), rangeTo: new Date(2026, 11, 10).getTime(),
})
assert.ok(!/Benua|Sdn/i.test(JSON.stringify(model)))
assert.equal(model.tops.items[0].rank, 1)
assert.equal(model.tops.items[0].title, 'Highest interactions this month')
assert.equal(model.tops.items[1].title, 'Second strongest post')
assert.equal(model.tops.items[2].title, 'Third by interactions')
assert.equal(model.tops.items[3].title, 'Fourth place post')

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
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } })
await page.route('**/*', async (route) => {
  const url = route.request().url()
  if (url.startsWith(ORIGIN)) return route.continue()
  if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
    return route.fulfill({ status: 200, contentType: 'text/css', body: '/* fonts mocked */' })
  }
  return route.abort()
})
await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 30000 })
const images = await page.evaluate(async ({ model, base }) => {
  const { renderSlideJpegs } = await import('/brutti-ai-marketing-hub/src/lib/slidesPptx.js')
  return renderSlideJpegs(model, { base })
}, { model, base: '/brutti-ai-marketing-hub/' })
assert.equal(images.length, 5)
assert.ok(images[0]?.startsWith('data:image/jpeg'))
const names = ['cover', 'kpis', 'chart', 'tops', 'notes']
for (let i = 0; i < names.length; i += 1) {
  const jpeg = images[i]
  await page.setContent(`<!doctype html><html><body style="margin:0;background:#0c110e"><img src="${jpeg}" width="1920" height="1080" alt="${names[i]}"/></body></html>`)
  const file = path.join(outDir, `export-slide-${names[i]}.png`)
  await page.screenshot({ path: file, fullPage: false })
  writeFileSync(path.join(outDir, `export-slide-${names[i]}.jpg`), Buffer.from(jpeg.split(',')[1], 'base64'))
}
const phone = await browser.newPage({ viewport: { width: 390, height: 844 } })
for (const name of ['cover', 'kpis', 'tops', 'notes']) {
  const jpeg = images[names.indexOf(name)]
  await phone.setContent(`<!doctype html><html><body style="margin:0;background:#0c110e;display:flex;align-items:flex-start;justify-content:center"><img src="${jpeg}" width="390" alt="${name}"/></body></html>`)
  await phone.screenshot({ path: path.join(outDir, `export-slide-${name}-phone.png`), fullPage: false })
}
await phone.close()
await browser.close()
await server.close()
console.log(path.join(outDir, 'export-slide-tops.png'))
