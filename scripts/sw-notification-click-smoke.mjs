// BD-86: notification tap opens the exact planner item (service worker + hub bridge).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { PENDING_CACHE, PENDING_KEY, resetLaunchLookupForTest, startNotificationDeepLink, takeItemFromUrl, takePendingFromCache } from '../src/lib/notificationDeepLink.js'

const ORIGIN = 'https://brutti-team.github.io'
const SCOPE = '/brutti-ai-marketing-hub/'
const ITEM_URL = `${SCOPE}?page=planner&item=abc-1`

const fakeCaches = () => {
  const stores = new Map()
  return {
    stores,
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map())
      const store = stores.get(name)
      return { async put(key, response) { store.set(String(key), await response.text()) }, async match(key) { return store.has(String(key)) ? new Response(store.get(String(key))) : undefined }, async delete(key) { return store.delete(String(key)) }, async addAll() {} }
    },
    async keys() { return [...stores.keys()] },
    async delete(name) { return stores.delete(name) },
    async match() { return undefined },
  }
}

function loadWorker({ windows }) {
  const listeners = {}
  const calls = { opened: [], postMessage: [], focused: 0 }
  const caches = fakeCaches()
  const self = {
    location: { origin: ORIGIN },
    registration: { showNotification: async (title, options) => { calls.shown = { title, options } } },
    addEventListener: (type, fn) => { listeners[type] = fn },
    skipWaiting() {},
    clients: {
      matchAll: async () => windows.map((url) => ({ url, postMessage: (msg) => calls.postMessage.push(msg), focus: async () => { calls.focused += 1 } })),
      openWindow: async (url) => { calls.opened.push(url); return { url } },
      claim: async () => {},
    },
  }
  vm.runInNewContext(readFileSync(new URL('../app/public/sw.js', import.meta.url), 'utf8'), { self, caches, fetch: async () => new Response(''), Response, URL, Promise, JSON, Date, console })
  const run = async (type, event) => { let pending; listeners[type]({ ...event, waitUntil: (p) => { pending = p } }); await pending }
  return { calls, caches, run }
}
const click = (data) => ({ notification: { data, close() {} } })

// push: payload id + url survive into the notification data; foreign URLs are rejected.
{
  const { calls, run } = loadWorker({ windows: [] })
  await run('push', { data: { json: () => ({ title: 'Shoot reel', body: 'x', tag: 't', id: 'abc-1', url: ITEM_URL }) } })
  assert.equal(JSON.stringify(calls.shown.options.data), JSON.stringify({ url: ITEM_URL, id: 'abc-1' }))
  await run('push', { data: { json: () => ({ title: 'x', url: 'https://evil.example/' }) } })
  assert.equal(JSON.stringify(calls.shown.options.data), JSON.stringify({ url: SCOPE, id: '' }, 'url outside the hub scope falls back to the hub'))
}

// App already open on another page: postMessage the id and focus. No reload, no new window.
{
  const { calls, caches, run } = loadWorker({ windows: [`${ORIGIN}${SCOPE}?page=dashboard`] })
  await run('notificationclick', click({ url: ITEM_URL, id: 'abc-1' }))
  assert.equal(JSON.stringify(calls.postMessage), JSON.stringify([{ type: 'brutti-open-item', id: 'abc-1', url: ITEM_URL }]))
  assert.equal(calls.focused, 1)
  assert.equal(calls.opened.length, 0)
  assert.equal(caches.stores.has(PENDING_CACHE), false, 'open app needs no cache backup')
}

// App closed: openWindow with the item URL, and the id kept in the pending cache.
{
  const { calls, caches, run } = loadWorker({ windows: [] })
  await run('notificationclick', click({ url: ITEM_URL, id: 'abc-1' }))
  assert.deepEqual(calls.opened, [ITEM_URL])
  assert.equal(calls.postMessage.length, 0)
  const saved = JSON.parse(caches.stores.get(PENDING_CACHE).get(PENDING_KEY))
  assert.equal(saved.id, 'abc-1')
  // The hub reads the id back once, then it is gone.
  assert.equal(await takePendingFromCache(caches), 'abc-1')
  assert.equal(await takePendingFromCache(caches), '')
  // Reminders without an id (old payload) still just open the planner.
  await run('notificationclick', click({ url: `${SCOPE}?page=planner` }))
  assert.deepEqual(calls.opened.at(-1), `${SCOPE}?page=planner`)
  assert.equal(caches.stores.get(PENDING_CACHE).size, 0)
}

// Service-worker update keeps the pending cache, drops old shell caches.
{
  const { caches, run } = loadWorker({ windows: [] })
  await caches.open('brutti-hub-shell-v22'); await caches.open(PENDING_CACHE)
  await run('activate', {})
  assert.deepEqual([...caches.stores.keys()], [PENDING_CACHE])
}

// Stale pending id (older than 5 minutes) is ignored.
{
  const caches = fakeCaches()
  const cache = await caches.open(PENDING_CACHE)
  await cache.put(PENDING_KEY, new Response(JSON.stringify({ id: 'old', at: 1000 })))
  assert.equal(await takePendingFromCache(caches, 1000 + 6 * 60 * 1000), '')
}

// Hub side: ?item= is read and removed from the address bar; message and cache paths deliver once.
{
  let href = `${ORIGIN}${ITEM_URL}`
  const win = { location: { get href() { return href } }, history: { state: null, replaceState: (_s, _t, url) => { href = url } }, navigator: {} }
  assert.equal(takeItemFromUrl(win), 'abc-1')
  assert.equal(href, `${ORIGIN}${SCOPE}?page=planner`, 'item param removed so a refresh does not reopen it')
  assert.equal(takeItemFromUrl(win), '')

  resetLaunchLookupForTest()
  href = `${ORIGIN}${ITEM_URL}`
  const listeners = new Set()
  const container = { addEventListener: (_t, fn) => listeners.add(fn), removeEventListener: (_t, fn) => listeners.delete(fn), startMessages() {} }
  const cacheStorage = fakeCaches()
  await (await cacheStorage.open(PENDING_CACHE)).put(PENDING_KEY, new Response(JSON.stringify({ id: 'abc-1', at: Date.now() })))
  const seen = []
  const stop = startNotificationDeepLink((id) => seen.push(id), { win: { ...win, navigator: {} }, cacheStorage, container })
  await new Promise((r) => setTimeout(r, 5))
  assert.deepEqual(seen, ['abc-1'], 'URL id and cache backup open the item once, not twice')
  listeners.forEach((fn) => fn({ data: { type: 'brutti-open-item', id: 'xyz' } }))
  listeners.forEach((fn) => fn({ data: { type: 'other', id: 'no' } }))
  assert.deepEqual(seen, ['abc-1', 'xyz'])
  stop()
  assert.equal(listeners.size, 0)
}

console.log('PASS: notification tap deep link (SW click: open window -> postMessage, closed -> openWindow + cache, hub bridge).')
