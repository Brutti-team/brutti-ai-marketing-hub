// Where the app reads its data from.
// Michelle (26 Nov 2026): use only Meta + GitHub. Data is read from the public
// Brutti-team/brutti-hub-data repo (GitHub Pages). Planner and content notes stay
// on this device (localStorage). The Google Apps Script code paths are kept but
// switched off with these flags so they can be turned back on later.
export const USE_GITHUB_DATA = true
// Save product edits to GitHub through a Cloudflare Worker. Stays inactive until
// Settings has a Worker URL and workspace key. Set false to hide the Settings section.
export const USE_GITHUB_AUTOSAVE = true
// Settings → "Internal access" workspace-key form and "Connect Google" copy.
export const SHOW_GOOGLE_CONNECT = false
// Visible "Connect Google Workspace / Drive" prompts, buttons, and save toasts that ask the user to connect.
// Off (Michelle, 30 Nov 2026): the hub is GitHub-only for now. Set true to show them again. Apps Script code is kept.
export const SHOW_GOOGLE_WORKSPACE_PROMPTS = false
// Gemini caption assist through Apps Script. Off: local template captions only.
export const USE_GEMINI_ASSIST = false
// Marketing Tools campaign form: show the Status select. Off: status stays at its saved/default value (Idea).
export const SHOW_MT_STATUS_FIELD = false
// Marketing Tools campaign form: show the small "MARKETING TOOLS" label above the title.
export const SHOW_MT_FORM_EYEBROW = false
// Marketing Tools campaign form (Bunting/Billboard): show the numeric "Cost (RM)" field. Off: only free-text "Kos (RM)".
export const SHOW_MT_COST_NUMBER = false
// Product Library: show the "VERIFIED PRODUCT SOURCE" / "FUTURE REFERENCE" labels, the "Save a past kiosk or project" heading (new form) and the device-only note in the kiosk/project form. Off: hidden.
export const SHOW_PRODUCT_LIBRARY_LABELS = false
// Product Library: the "cards without a photo will show…" note above the grid. Off: hidden.
export const SHOW_PRODUCT_PHOTO_NOTE = false
// Product Library detail modal: "PRODUCT LIBRARY" eyebrow above the product name. Off: hidden.
export const SHOW_PRODUCT_MODAL_EYEBROW = false
// Product Library: "Photo confirmed" (and similar) badge on product photos. Off: hidden.
export const SHOW_PRODUCT_PHOTO_BADGE = false
// Product Library detail modal: "Create product content" link. Off: hidden; Product details list is shown instead.
export const SHOW_CREATE_PRODUCT_CONTENT = false
// Product Library cards and detail modal: show the product ID/SKU badge (e.g. BR-181). Off: hidden. Search still matches by ID.
export const SHOW_PRODUCT_ID_BADGE = false

export const GITHUB_DATA_BASE = 'https://brutti-team.github.io/brutti-hub-data/'

export function dataUrl(path = '') {
  const value = String(path || '')
  if (!value) return ''
  if (/^(https?:|data:|blob:)/i.test(value) || value.startsWith('/')) return value
  return GITHUB_DATA_BASE + value.replace(/^\.?\//, '')
}

const inFlight = new Map()

// One download per file per page load; callers share it.
export function fetchDataJson(path) {
  if (inFlight.has(path)) return inFlight.get(path)
  const request = fetch(dataUrl(path), { cache: 'no-cache' })
    .then((response) => {
      if (!response.ok) throw new Error(`Data file ${path} is unavailable (${response.status}).`)
      return response.json()
    })
    .catch((error) => { inFlight.delete(path); throw error })
  inFlight.set(path, request)
  return request
}

const rankingValue = (post) => {
  for (const key of ['engagement', 'reach', 'reactions', 'views']) if (post?.[key] !== null && post?.[key] !== undefined) return post[key]
  return 0
}

// Same shape the Apps Script meta-insights endpoint returned, so every
// existing screen keeps working.
export async function loadGitHubMetaInsights() {
  const [recent, style, status] = await Promise.all([
    fetchDataJson('meta/posts-recent.json'),
    fetchDataJson('meta/style-library.json').catch(() => ({ items: [] })),
    fetchDataJson('meta/status.json').catch(() => ({})),
  ])
  const ranked = [...(recent?.posts || [])].sort((a, b) => rankingValue(b) - rankingValue(a))
  const unavailable = new Set()
  ranked.forEach((post) => ['views', 'reach', 'reactions', 'comments', 'shares', 'saves', 'engagement'].forEach((key) => { if (post[key] === null || post[key] === undefined) unavailable.add(key) }))
  return {
    sourceUpdatedAt: recent?.sourceUpdatedAt || status?.sourceUpdatedAt || null,
    syncedPostCount: status?.syncedPostCount || ranked.length,
    unavailableMetrics: [...unavailable],
    tokenStatus: status?.tokenStatus || 'unknown',
    instagram: { latestReach: null, followers: null, trend: [], topPosts: ranked.filter((post) => post.platform === 'instagram') },
    facebook: { followers: null, topPosts: ranked.filter((post) => post.platform !== 'instagram') },
    allPosts: ranked,
    styleLibrary: style?.items || [],
    archiveCounts: status?.archiveCounts || {},
  }
}

// Older posts are split by year and only downloaded when a view needs them.
export async function loadMetaArchivePosts(years = []) {
  const status = await fetchDataJson('meta/status.json').catch(() => ({}))
  const available = new Set(Object.keys(status?.archiveCounts || {}).map(String))
  const wanted = [...new Set(years.map(String))].filter((year) => available.has(year))
  const files = await Promise.all(wanted.map((year) => fetchDataJson(`meta/posts-archive-${year}.json`).catch(() => ({ posts: [] }))))
  return files.flatMap((file) => file?.posts || [])
}

let productSnapshotFlight = null
// Read the live data repository, rather than waiting for its Pages deployment.
// Keep a single in-flight request; do not memoize completed product snapshots.
export function loadLiveProductSnapshot() {
  if (productSnapshotFlight) return productSnapshotFlight
  const stamp = Date.now()
  const read = async (url) => {
    const response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) throw new Error(`Product refresh failed (${response.status}).`)
    const data = await response.json()
    if (!Array.isArray(data?.products)) throw new Error('Invalid product snapshot.')
    return {
      exportedAt: data.exportedAt || null,
      products: data.products.map((product) => ({
        ...product,
        imageUrl: dataUrl(product.imageUrl),
        extraImageUrls: (product.extraImageUrls || []).map(dataUrl),
      })),
    }
  }
  productSnapshotFlight = read(`https://raw.githubusercontent.com/Brutti-team/brutti-hub-data/main/products.json?refresh=${stamp}`)
    .catch(() => read(`${GITHUB_DATA_BASE}products.json?refresh=${stamp}`))
    .finally(() => { productSnapshotFlight = null })
  return productSnapshotFlight
}

export async function loadGitHubProducts() {
  const data = await loadLiveProductSnapshot()
  return data.products.filter((product) => !product.hidden && product.status !== 'Hidden')
}

export async function loadGitHubKols({ fresh = false } = {}) {
  if (!fresh) {
    const data = await fetchDataJson('kol.json')
    return data?.kols || []
  }
  // Fresh read for the KOL directory refresh: skips the per-page cache and adds a
  // cache-busting query, same as the product snapshot.
  const stamp = Date.now()
  const read = async (url) => {
    const response = await fetch(url, { cache: 'no-store' })
    if (!response.ok) throw new Error(`KOL refresh failed (${response.status}).`)
    return (await response.json())?.kols || []
  }
  try {
    return await read(`https://raw.githubusercontent.com/Brutti-team/brutti-hub-data/main/kol.json?refresh=${stamp}`)
  } catch {
    return read(`${GITHUB_DATA_BASE}kol.json?refresh=${stamp}`)
  }
}

export async function loadGitHubMarketingTools() {
  const data = await fetchDataJson('marketing-tools.json')
  return (data?.tools || []).map((tool) => ({ ...tool, imageUrl: dataUrl(tool.imageUrl) }))
}

// Planner / content notes live on this device only. Fill them once from the
// shared snapshot when this device has nothing yet (or only the demo rows).
// Existing notes on the device are never overwritten.
const SEED_MARK = 'brutti-github-seed-v1'

function readList(key) {
  try {
    const raw = window.localStorage.getItem(key)
    if (raw === null) return null
    const value = JSON.parse(raw)
    return Array.isArray(value) ? value : null
  } catch {
    return null
  }
}

export function deviceListNeedsSeed(key, demoList = []) {
  try {
    const marks = JSON.parse(window.localStorage.getItem(SEED_MARK) || '{}')
    if (marks[key]) return false
  } catch { /* treat as unseeded */ }
  const list = readList(key)
  if (!list || !list.length) return true
  const demoIds = new Set(demoList.map((item) => String(item.id)))
  return list.every((item) => demoIds.has(String(item?.id)))
}

export function markDeviceListSeeded(key) {
  try {
    const marks = JSON.parse(window.localStorage.getItem(SEED_MARK) || '{}')
    marks[key] = new Date().toISOString()
    window.localStorage.setItem(SEED_MARK, JSON.stringify(marks))
  } catch { /* optional */ }
}

export async function loadGitHubSeed(kind) {
  if (kind === 'plans') return (await fetchDataJson('planner.json'))?.plans || []
  if (kind === 'content') return (await fetchDataJson('content.json'))?.content || []
  if (kind === 'marketing-tools') return loadGitHubMarketingTools()
  return []
}
