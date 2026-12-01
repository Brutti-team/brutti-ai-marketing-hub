import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { sendAllEditsToGithub, writeGithubSaveSettings, githubSaveQueueLength, queueGithubProductSave, flushGithubSaveQueue, QUEUE_KEY } from '../src/lib/githubAutosave.js'
import worker from '../worker/github-save/src/index.js'

const storage = new Map()
globalThis.window = {
  localStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) },
  setTimeout, clearTimeout, dispatchEvent() {},
}
const calls = []
let status = 200
let data = { ok: true }
globalThis.fetch = async (url, options) => {
  calls.push({ url, body: JSON.parse(options.body), key: options.headers['X-Brutti-Workspace-Key'] })
  return new Response(JSON.stringify(data), { status })
}
assert.equal((await sendAllEditsToGithub()).ok, false)
assert.equal(calls.length, 0)
writeGithubSaveSettings({ url: 'https://worker.example', key: 'test-key' })
let result = await sendAllEditsToGithub()
assert.equal(result.verified, true)
assert.equal(calls.at(-1).url, 'https://worker.example/v1/sync')
assert.deepEqual(calls.at(-1).body, { products: [], deletedIds: [], photos: [] })
status = 401
result = await sendAllEditsToGithub({ products: [{ id: 'BR-001', name: 'Test', price: 99 }] })
assert.equal(result.ok, false)
assert.match(result.error.message, /key is incorrect/)
assert.equal(githubSaveQueueLength(), 1)
assert.equal(calls.at(-1).body.product.price, undefined)
status = 200
data = {}
assert.equal((await flushGithubSaveQueue()).ok, false)
assert.equal(githubSaveQueueLength(), 1)
data = { ok: true }
assert.equal((await flushGithubSaveQueue()).flushed, 1)
assert.equal(githubSaveQueueLength(), 0)
let release
const posted = []
globalThis.fetch = async (_url, options) => {
  posted.push(JSON.parse(options.body).product.name)
  if (posted.length === 1) await new Promise((resolve) => { release = resolve })
  return new Response(JSON.stringify({ ok: true }))
}
const first = queueGithubProductSave({ id: 'BR-002', name: 'Old' })
while (!release) await Promise.resolve()
await queueGithubProductSave({ id: 'BR-002', name: 'New' }, { flush: false })
const second = flushGithubSaveQueue()
release()
assert.equal((await first).ok, true)
assert.equal((await second).ok, true)
assert.deepEqual(posted, ['Old', 'New'])
assert.equal(githubSaveQueueLength(), 0)
console.log('PASS: GitHub save connection, failures, privacy and queue retry.')

// Replay a pre-existing browser job through the real Worker with a GitHub
// Contents API fixture. The JPEGs contain bytes that are invalid UTF-8.
const env = { GITHUB_OWNER: 'test', GITHUB_REPO: 'data', GITHUB_TOKEN: 'fixture', WORKSPACE_KEY: 'test-key' }
const files = new Map()
const writes = []
function setFile(path, bytes) {
  const sha = createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')
  files.set(path, { sha, encoding: 'base64', content: bytes.toString('base64') })
}
const manifestPath = 'products.json'
const coverPath = 'images/products/BR-130.jpg'
const extraPath = 'images/products/BR-130-2.jpg'
const original = { count: 1, products: [{ id: 'BR-130', name: 'Panel', notes: 'Original', imageUrl: 'cover.jpg' }] }
setFile(manifestPath, Buffer.from(JSON.stringify(original)))
setFile(coverPath, Buffer.from([0xff, 0xd8, 0xff, 0xd9]))
const jpeg = Buffer.from([0xff, 0xd8, 0xe1, 0xff, 0xd9])
const dataUrl = 'data:image/jpeg;base64,' + jpeg.toString('base64')
const legacyJob = {
  type: 'upsert', id: 'BR-130', product: { id: 'BR-130', name: 'Panel', notes: 'Baharu 🌿', imageUrl: 'cover.jpg' },
  photos: [{ slot: 1, dataUrl }, { slot: 2, dataUrl }], queuedAt: 1,
}
let failPhoto = true
let readsOfManifestBlob = 0
globalThis.fetch = async (url, options = {}) => {
  const target = new URL(url)
  if (target.origin === 'https://worker.example') return worker.fetch(new Request(url, options), env)
  assert.equal(target.origin, 'https://api.github.com')
  const prefix = '/repos/test/data/'
  assert.ok(target.pathname.startsWith(prefix))
  const resource = target.pathname.slice(prefix.length)
  if (resource.startsWith('git/blobs/')) {
    assert.equal(resource, 'git/blobs/' + files.get(manifestPath).sha)
    readsOfManifestBlob++
    return Response.json(files.get(manifestPath))
  }
  assert.ok(resource.startsWith('contents/'))
  const path = resource.slice('contents/'.length)
  const current = files.get(path)
  if (options.method !== 'PUT') {
    if (!current) return Response.json({ message: 'Not found' }, { status: 404 })
    if (path === manifestPath) return Response.json({ sha: current.sha, encoding: 'none', content: '' })
    return Response.json(current)
  }
  if (failPhoto && path === extraPath) return Response.json({ message: 'Upload interrupted' }, { status: 403 })
  const put = JSON.parse(options.body)
  assert.equal(put.sha, current?.sha)
  setFile(path, Buffer.from(put.content, 'base64'))
  writes.push(path)
  return Response.json({ content: { path } })
}
storage.set(QUEUE_KEY, JSON.stringify([legacyJob]))
const originalSha = files.get(manifestPath).sha
assert.equal((await flushGithubSaveQueue()).ok, false)
assert.equal(githubSaveQueueLength(), 1)
assert.equal(files.get(manifestPath).sha, originalSha)
assert.deepEqual(writes, [coverPath])
failPhoto = false
assert.equal((await flushGithubSaveQueue()).flushed, 1)
assert.equal(githubSaveQueueLength(), 0)
assert.deepEqual(writes, [coverPath, extraPath, manifestPath])
assert.ok(readsOfManifestBlob > 0)
const published = JSON.parse(Buffer.from(files.get(manifestPath).content, 'base64').toString('utf8')).products[0]
assert.equal(published.notes, 'Baharu 🌿')
assert.equal(published.imageUrl, coverPath)
assert.deepEqual(published.extraImageUrls, [extraPath])
assert.deepEqual(Buffer.from(files.get(coverPath).content, 'base64'), jpeg)
// A lost acknowledgement can cause the same edit to be delivered again.
storage.set(QUEUE_KEY, JSON.stringify([legacyJob]))
assert.equal((await flushGithubSaveQueue()).flushed, 1)
assert.deepEqual(writes, [coverPath, extraPath, manifestPath])
console.log('PASS: queued JPEG replacement, interrupted upload, verified retry and duplicate delivery.')
