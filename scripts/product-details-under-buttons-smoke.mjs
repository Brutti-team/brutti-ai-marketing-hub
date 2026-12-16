import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const app = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/core7-marketing-tools.css', import.meta.url), 'utf8')

const actions = app.indexOf('className="product-photo-actions"')
const details = app.indexOf('className="product-details-block"')
const body = app.indexOf('className="product-modal-body"')
assert.ok(actions > 0, 'photo action buttons are missing')
assert.ok(details > actions, 'Product details must come after View full picture / Download / Edit')
assert.ok(body > details, 'Product details must stay above the leftover modal body')
assert.match(app, /const \[detailsOpen, setDetailsOpen\] = useState\(true\)/)
assert.match(app, /useEffect\(\(\) => \{ setDetailsOpen\(true\) \}, \[selected\]\)/)
assert.match(css, /\.product-modal-visual \.product-details-block/)
assert.match(css, /max-height: min\(220px, 36vh\)/)

console.log('product details under buttons smoke ok')
