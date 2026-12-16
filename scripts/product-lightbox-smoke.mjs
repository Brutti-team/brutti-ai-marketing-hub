import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const css = readFileSync(new URL('../src/product-gallery.css', import.meta.url), 'utf8')
const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')

assert.match(css, /\.product-lightbox-gallery[\s\S]*?opacity:\s*1\s*!important/)
assert.match(app, /imgClassName="product-lightbox-photo"/)
assert.match(app, /product-lightbox-title/)
assert.doesNotMatch(css, /\.product-lightbox-gallery \.product-real-image \{ object-fit: contain !important; \}/)

console.log('product-lightbox smoke ok')
