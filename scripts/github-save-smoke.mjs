import assert from 'node:assert/strict'
import { sendAllEditsToGithub, writeGithubSaveSettings, githubSaveQueueLength, queueGithubProductSave, flushGithubSaveQueue } from '../src/lib/githubAutosave.js'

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
