import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const app = readFileSync(join(root, 'src/App.jsx'), 'utf8')

const fail = (message) => {
  console.error(`catalog-category-smoke: ${message}`)
  process.exit(1)
}

if (/category:\s*['"]Catalog PDF['"]/.test(app)) {
  fail('catalog cards must not use "Catalog PDF" as a product category')
}

if (!app.includes("FORBIDDEN_PRODUCT_CATEGORIES = new Set(['Catalog PDF'])")) {
  fail('dropdown must explicitly block Catalog PDF')
}

if (!app.includes("resolvedProductCategory") || !app.includes("productCategorySelectOptions")) {
  fail('category dropdown helpers are missing')
}

const requiredAliases = [
  "TOMODON Shawl/Sampin Organizer",
  "Tomodon",
  "PALANGKO Pastry Rack",
  "Palangko",
]
for (const name of requiredAliases) {
  if (!app.includes(`normalizeProductName('${name}')`)) fail(`missing catalog alias for ${name}`)
}

const requiredCategories = {
  'GANTUNG Open Concept Cloth Rack': 'Racks & Shelves',
  'BESPOKE RACK': 'Racks & Shelves',
  'POPO TV Console': 'Built in Cabinet',
  'TOMODON Shawl/Sampin Organizer': 'Built in Cabinet',
  'PALANGKO Pastry Rack': 'Racks & Shelves',
  'AHTAM M Shelving Rack': 'Racks & Shelves',
  'AGATANG Display Rack': 'Racks & Shelves',
}
for (const [name, category] of Object.entries(requiredCategories)) {
  const pattern = new RegExp(`['"]${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}['"]\\s*:\\s*['"]${category}['"]`)
  if (!pattern.test(app)) fail(`catalog category for ${name} should be ${category}`)
}

if (!app.includes('canon !== raw && hiddenNames.has(canon)')) {
  fail('hiding a catalog alias source must not hide the aliased library row')
}

console.log('catalog-category-smoke: ok')
