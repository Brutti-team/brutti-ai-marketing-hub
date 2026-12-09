// Tap a phone notification -> open that exact planner item (BD-86, Michelle 9 Dec 2026).
// Three ways the item id reaches the hub, all ending in the same bridge:
//   1. the notification URL  /brutti-ai-marketing-hub/?page=planner&item=ID  (app was closed)
//   2. a message from the service worker                                      (app already open)
//   3. a small cache the service worker writes before openWindow()           (iOS cold-start backup)
export const ITEM_PARAM = 'item'
export const OPEN_ITEM_MESSAGE = 'brutti-open-item'
export const PENDING_CACHE = 'brutti-pending-open'
export const PENDING_KEY = '/brutti-ai-marketing-hub/__pending-open'
export const PENDING_MAX_AGE_MS = 5 * 60 * 1000
export const NOT_FOUND_WAIT_MS = 6000

const cleanId = (value) => (value == null ? '' : String(value).trim().slice(0, 120))

// Reads ?item=ID and removes it from the address bar so a refresh does not reopen the item.
export function takeItemFromUrl(win = window) {
  try {
    const url = new URL(win.location.href)
    const id = cleanId(url.searchParams.get(ITEM_PARAM))
    if (!url.searchParams.has(ITEM_PARAM)) return ''
    url.searchParams.delete(ITEM_PARAM)
    win.history.replaceState(win.history.state, '', url.href)
    return id
  } catch { return '' }
}

// Reads and clears the id the service worker left behind (ignored when older than 5 minutes).
export async function takePendingFromCache(cacheStorage = globalThis.caches, now = Date.now()) {
  try {
    if (!cacheStorage?.open) return ''
    const cache = await cacheStorage.open(PENDING_CACHE)
    const hit = await cache.match(PENDING_KEY)
    if (!hit) return ''
    await cache.delete(PENDING_KEY)
    const data = await hit.json()
    return now - Number(data?.at || 0) <= PENDING_MAX_AGE_MS ? cleanId(data?.id) : ''
  } catch { return '' }
}

// The launch id (URL or cache) is read once per page load, so a React dev double-mount cannot lose it.
let launchLookup = null
let launchDelivered = false
export const resetLaunchLookupForTest = () => { launchLookup = null; launchDelivered = false }

// onItem(id) is called once per notification tap. Returns a cleanup function.
export function startNotificationDeepLink(onItem, { win = window, cacheStorage = globalThis.caches, container = win.navigator?.serviceWorker } = {}) {
  let stopped = false
  if (!launchLookup) {
    const fromUrl = takeItemFromUrl(win)
    // Always clear the backup so one tap never opens twice; use it only when the URL had no id.
    launchLookup = takePendingFromCache(cacheStorage).then((fromCache) => fromUrl || fromCache)
  }
  launchLookup.then((id) => {
    if (stopped || launchDelivered || !id) return
    launchDelivered = true
    onItem(id)
  })
  const onMessage = (event) => {
    const id = event?.data?.type === OPEN_ITEM_MESSAGE ? cleanId(event.data.id) : ''
    if (!stopped && id) onItem(id)
  }
  container?.addEventListener?.('message', onMessage)
  container?.startMessages?.()
  return () => { stopped = true; container?.removeEventListener?.('message', onMessage) }
}
