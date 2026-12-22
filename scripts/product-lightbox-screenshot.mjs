import assert from 'node:assert/strict'
import { existsSync, mkdirSync, symlinkSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { chromium } from 'playwright-core'

const PORT = Number(process.env.E2E_PORT || 4771)
const ORIGIN = `http://127.0.0.1:${PORT}`
const BASE = `${ORIGIN}/brutti-ai-marketing-hub/`
const repoRoot = fileURLToPath(new URL('..', import.meta.url))
const outDir = process.env.SHOT_DIR || '/opt/cursor/artifacts'
mkdirSync(outDir, { recursive: true })

const products = {
  exportedAt: new Date().toISOString(),
  count: 1,
  products: [
    {
      id: 'BR-WARDROBE',
      name: '2-in-1 Wardrobe',
      category: 'Wardrobe',
      status: 'Active',
      imageUrl: `${BASE}product-photos/BR-219-photo.jpg`,
      extraImageUrls: [`${BASE}product-photos/BR-220-photo.jpg`],
      photoConfirmed: true,
    },
  ],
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

async function openLightbox(viewport, name) {
  const page = await browser.newPage({ viewport })
  await page.addInitScript(() => {
    localStorage.setItem('brutti-ui-theme', 'light')
    localStorage.setItem('brutti-ui-language-v1', 'en')
  })
  await page.route('**/*', async (route) => {
    const url = route.request().url()
    if (url.includes('products.json')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(products) })
    }
    if (url.startsWith(ORIGIN)) return route.continue()
    if (url.includes('fonts.googleapis.com') || url.includes('fonts.gstatic.com')) {
      return route.fulfill({ status: 200, contentType: 'text/css', body: '/* fonts mocked */' })
    }
    if (url.includes('style-library.json')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"items":[]}' })
    if (url.includes('status.json')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"archiveCounts":{}}' })
    if (url.includes('workers.dev') || url.includes('github.com') || url.includes('googleapis.com')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' })
    }
    return route.abort()
  })
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 30000 })
  await page.getByRole('button', { name: /Product Library|Pustaka Produk/i }).first().click({ timeout: 20000 })
  await page.getByRole('heading', { name: /Product Library|Pustaka Produk/ }).waitFor({ timeout: 15000 })
  const card = page.locator('article.product-card').filter({ has: page.getByRole('heading', { name: '2-in-1 Wardrobe', exact: true }) }).first()
  await card.getByRole('button', { name: /View details|Lihat butiran/i }).click()
  await page.getByRole('button', { name: /View full picture|Lihat gambar penuh/i }).click()
  const lightbox = page.locator('.product-lightbox')
  await lightbox.waitFor({ timeout: 10000 })
  const photo = lightbox.locator('img.product-lightbox-photo, img.product-real-image, img').first()
  await photo.waitFor({ timeout: 10000 })
  const stats = await photo.evaluate((img) => {
    const style = img.ownerDocument.defaultView.getComputedStyle(img)
    const box = img.getBoundingClientRect()
    return {
      src: img.currentSrc || img.src,
      opacity: Number(style.opacity),
      width: box.width,
      height: box.height,
      naturalWidth: img.naturalWidth,
    }
  })
  await page.screenshot({ path: path.join(outDir, `product-lightbox-${name}.png`), fullPage: false })
  await page.close()
  return stats
}

const laptop = await openLightbox({ width: 1440, height: 900 }, 'laptop')
const phone = await openLightbox({ width: 390, height: 844 }, 'phone')
await browser.close()
await server.close()

assert.ok(laptop.src, 'laptop lightbox needs an image src')
assert.ok(laptop.opacity > 0.5, `laptop photo opacity should be visible, got ${laptop.opacity}`)
assert.ok(laptop.width > 120 && laptop.height > 120, `laptop photo should have size, got ${laptop.width}x${laptop.height}`)
assert.ok(phone.opacity > 0.5, `phone photo opacity should be visible, got ${phone.opacity}`)
assert.ok(phone.width > 80 && phone.height > 80, `phone photo should have size, got ${phone.width}x${phone.height}`)
console.log(path.join(outDir, 'product-lightbox-laptop.png'))
