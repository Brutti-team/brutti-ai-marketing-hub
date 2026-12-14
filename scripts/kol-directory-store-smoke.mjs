import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { register } from 'node:module'
import worker from '../worker/github-save/src/index.js'

// kolSabah.js imports a Vite ?raw CSV. Node does not need the sample file here.
register('data:text/javascript,' + encodeURIComponent(`
  export async function load(url, context, nextLoad) {
    if (String(url).includes('.csv')) {
      return { format: 'module', shortCircuit: true, source: 'export default ""' }
    }
    return nextLoad(url, context)
  }
`))

const mem = new Map()
globalThis.window = { localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } }

const s = await import('../src/lib/kolDirectoryStore.js')
const kolSabah = await import('../src/lib/kolSabah.js')
assert.equal(kolSabah.profileHref('tiktok', 'https://www.tiktok.com/@apamaumkn'), 'https://www.tiktok.com/@apamaumkn')
assert.equal(kolSabah.profileHref('facebook', 'facebook.com/apamaumkn'), 'https://facebook.com/apamaumkn')
assert.equal(kolSabah.profileHref('instagram', '@apamaumkn'), 'https://www.instagram.com/apamaumkn')
assert.equal(kolSabah.profileHref('tiktok', 'javascript:alert(1)'), '')
assert.equal(kolSabah.displayPhone('No public number'), '')
assert.equal(kolSabah.displayPhone('Rate accepted. 012-345 6789 KK'), '012-345 6789')
assert.equal(kolSabah.profileLinks({ tiktok: 'https://www.tiktok.com/@x', facebook: 'facebook.com/x' }).length, 2)
assert.deepEqual(s.blankKol().name, '')
assert.equal(s.blankKol().rate, '')
assert.ok(s.KOL_FIELDS.includes('rate') && s.KOL_FIELDS.includes('handle'))
assert.deepEqual(s.loadLocalKols(), [])

const existing = [{ name: 'Patrick Anohada', handle: '@patrickanohada', rate: 'RM1,500' }]
assert.throws(() => s.saveLocalKol({ name: '  ' }), /KOL name is required/)
assert.throws(() => s.saveLocalKol({ name: 'Patrick Anohada', rate: 'RM0' }, existing), /already in the directory/)
assert.throws(() => s.saveLocalKol({ name: 'Rolands John (Roland & Ayen)' }), /already in the directory/)

let local = s.saveLocalKol({ name: '  New Voice  ', handle: '@newvoice', rate: 'Barter: 1 Sukod Desk', notes: '  trial  ', price: 99 }, existing)
assert.equal(local.length, 1)
assert.equal(local[0].name, 'New Voice')
assert.equal(local[0].handle, '@newvoice')
assert.equal(local[0].rate, 'Barter: 1 Sukod Desk')
assert.equal(local[0].notes, 'trial')
assert.equal('price' in local[0], false, 'internal price must not be stored')

const merged = s.mergeKols(existing, s.loadLocalKols())
assert.equal(merged.length, 2)
assert.equal(merged.find((row) => row.name === 'Patrick Anohada').rate, 'RM1,500')
assert.equal(merged.find((row) => row.name === 'New Voice').handle, '@newvoice')

local = s.saveLocalKol({ name: 'New Voice', handle: '@newvoice', rate: 'RM800', notes: 'updated' }, merged)
assert.equal(s.loadLocalKols()[0].rate, 'RM800')
assert.equal(s.loadLocalKols()[0].notes, 'updated')

const payload = s.kolPayloadForGithub({ name: 'New Voice', rate: 'RM800', image: 'data:image/jpeg;base64,AAAA', price: 12 })
assert.equal(payload.rate, 'RM800')
assert.equal(payload.image, '', 'data URLs must not be written to kol.json')
assert.equal('price' in payload, false)

console.log('PASS: KOL directory store keeps the existing schema, rejects duplicates, and omits internal prices.')

const files = new Map()
function setFile(path, bytes) {
  const sha = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
  files.set(path, { sha, encoding: 'base64', content: bytes.toString('base64') })
}
const original = {
  exportedAt: '2026-11-26T10:38:15.047229+08:00',
  count: 1,
  rateSource: 'keep me',
  kols: [{ name: 'Patrick Anohada', handle: '@patrickanohada', rate: 'RM1,500', notes: 'existing' }],
}
setFile('kol.json', Buffer.from(`${JSON.stringify(original, null, 2)}\n`))
const env = { GITHUB_OWNER: 'test', GITHUB_REPO: 'data', GITHUB_TOKEN: 'fixture', WORKSPACE_KEY: 'test-key' }
globalThis.fetch = async (url, options = {}) => {
  const target = new URL(url)
  assert.equal(target.origin, 'https://api.github.com')
  const path = target.pathname.replace('/repos/test/data/contents/', '')
  const current = files.get(path)
  if (options.method !== 'PUT') {
    if (!current) return Response.json({ message: 'Not found' }, { status: 404 })
    return Response.json({ sha: current.sha, encoding: 'base64', content: current.content })
  }
  const put = JSON.parse(options.body)
  assert.equal(put.sha, current?.sha)
  setFile(path, Buffer.from(put.content, 'base64'))
  return Response.json({ content: { path } })
}

const post = (body, key = 'test-key') => worker.fetch(new Request('https://worker.example/v1/kol', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Brutti-Workspace-Key': key },
  body: JSON.stringify(body),
}), env)

let response = await post({ kol: { name: '', rate: 'RM1' } })
assert.equal(response.status, 400)

response = await post({ kol: { name: 'New Voice', rate: 'RM800', price: 99, costNote: 'secret', notes: 'from hub', image: 'data:image/jpeg;base64,AAAA' } })
assert.equal(response.status, 200)
assert.equal((await response.json()).ok, true)
const saved = JSON.parse(Buffer.from(files.get('kol.json').content, 'base64').toString('utf8'))
assert.equal(saved.count, 2)
assert.equal(saved.rateSource, 'keep me')
const added = saved.kols.find((row) => row.name === 'New Voice')
assert.equal(added.rate, 'RM800')
assert.equal(added.notes, 'from hub')
assert.equal(added.image, '')
assert.equal(added.price, undefined)
assert.equal(added.costNote, undefined)

response = await post({ kol: { name: 'patrick anohada', notes: 'updated from hub', rate: 'RM1,500' } })
assert.equal(response.status, 200)
const updated = JSON.parse(Buffer.from(files.get('kol.json').content, 'base64').toString('utf8'))
assert.equal(updated.count, 2)
const patrick = updated.kols.find((row) => row.name === 'Patrick Anohada')
assert.equal(patrick.name, 'Patrick Anohada', 'existing name spelling is kept')
assert.equal(patrick.handle, '@patrickanohada')
assert.equal(patrick.notes, 'updated from hub')
assert.equal(patrick.rate, 'RM1,500')

response = await post({ kol: { name: 'X' } }, 'wrong-key')
assert.equal(response.status, 401)

const picker = s.visibleDirectoryKols([
  { name: 'Zed KOL', businessContact: '014-955 1880', tiktok: 'https://tiktok.com/@z' },
  { name: 'Ann KOL' },
])
assert.ok(picker.some((kol) => kol.name === 'Ann KOL'))
assert.ok(picker.every((kol, index) => index === 0 || picker[index - 1].name.localeCompare(kol.name, undefined, { sensitivity: 'base' }) <= 0))
assert.equal(s.campaignKolName({ phone: '014-955 1880' }, picker), 'Zed KOL')
assert.equal(s.campaignKolName({ kolName: 'Ann KOL' }, picker), 'Ann KOL')
assert.equal(s.campaignFieldsFromKol(picker.find((kol) => kol.name === 'Zed KOL')).phone, '014-955 1880')

const liveWithoutJay = [
  { name: 'Susi Shaundal', tiktok: 'https://www.tiktok.com/@susi_shaundal_official' },
  { name: 'Anthea Peter' },
  { name: 'Rolands John (Roland & Ayen)' },
]
const bundled = [
  { name: 'Jay Tamjit', businessContact: '014-955 1880', image: '/brutti-ai-marketing-hub/kol-photos/jay-tamjit.jpg' },
  { name: 'Anthea Peter', notes: 'sample' },
]
const recovered = s.visibleDirectoryKols(liveWithoutJay, bundled)
assert.ok(recovered.some((kol) => kol.name === 'Jay Tamjit'), 'Jay Tamjit must stay when live kol.json omitted him.')
assert.ok(recovered.some((kol) => kol.name === 'Susi Shaundal'), 'Live-only KOLs such as Susi Shaundal must stay.')
assert.ok(!recovered.some((kol) => kol.name === 'Rolands John (Roland & Ayen)'), 'Hidden KOLs must stay hidden.')
const jay = recovered.find((kol) => kol.name === 'Jay Tamjit')
assert.equal(kolSabah.displayPhone(jay.businessContact), '014-955 1880')
assert.ok(jay.image.includes('jay-tamjit'))

console.log('PASS: Worker /v1/kol writes kol.json, keeps KOL rate, and drops internal prices.')
