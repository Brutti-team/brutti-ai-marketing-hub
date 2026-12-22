import { USE_GITHUB_DATA, loadGitHubMetaInsights } from './dataSource.js'

export { loadMetaArchivePosts } from './dataSource.js'

const appsScriptUrl = import.meta.env.VITE_APPS_SCRIPT_URL
const workspaceKeyName = 'brutti-google-workspace-key'
const rememberedWorkspaceKeyName = 'brutti-google-workspace-key-remembered'
const contentDirectionKey = 'brutti-content-direction-v1'

let verifiedWorkspaceKey = ''
let verificationPromise = null

// With GitHub data on, the Apps Script backend is switched off (code kept as a fallback).
export const googleConfigured = Boolean(appsScriptUrl) && !USE_GITHUB_DATA

export function hasWorkspaceKey() {
  if (USE_GITHUB_DATA) return false
  return Boolean(window.sessionStorage.getItem(workspaceKeyName) || window.localStorage.getItem(rememberedWorkspaceKeyName))
}

export function setWorkspaceKey(key, rememberDevice = false) {
  const cleanKey = key.trim()
  if (!cleanKey) throw new Error('Enter the BRUTTI workspace key.')
  window.sessionStorage.setItem(workspaceKeyName, cleanKey)
  if (rememberDevice) window.localStorage.setItem(rememberedWorkspaceKeyName, cleanKey)
  else window.localStorage.removeItem(rememberedWorkspaceKeyName)
  verifiedWorkspaceKey = ''
  verificationPromise = null
}

export function clearWorkspaceKey() {
  window.sessionStorage.removeItem(workspaceKeyName)
  window.localStorage.removeItem(rememberedWorkspaceKeyName)
  verifiedWorkspaceKey = ''
  verificationPromise = null
}

function getWorkspaceKey() {
  return window.sessionStorage.getItem(workspaceKeyName) || window.localStorage.getItem(rememberedWorkspaceKeyName) || ''
}

// Extra accessKey is ignored by the currently deployed Apps Script.
// After that script is updated, the same parameter is required.
export function metaInsightsRequestUrl() {
  if (!appsScriptUrl) return ''
  const url = new URL(appsScriptUrl)
  url.searchParams.set('view', 'meta-insights')
  const accessKey = getWorkspaceKey()
  if (accessKey) url.searchParams.set('accessKey', accessKey)
  return url.toString()
}

export function omitMetaTokenDetails(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return data
  if (!Object.prototype.hasOwnProperty.call(data, 'tokenHealth')) return data
  const snapshot = { ...data }
  delete snapshot.tokenHealth
  return snapshot
}

function isWorkspaceAuthError(message = '') {
  const value = String(message).toLowerCase()
  return value.includes('workspace key') || value.includes('workspace_key')
}

function readDirectionMap() {
  try {
    const value = JSON.parse(window.localStorage.getItem(contentDirectionKey) || '{}')
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

function writeDirection(title, direction) {
  const key = String(title || '').trim().toLowerCase()
  const value = String(direction || '').trim()
  if (!key || !value) return
  try {
    const map = readDirectionMap()
    map[key] = value
    window.localStorage.setItem(contentDirectionKey, JSON.stringify(map))
    window.__bruttiContentDirections = map
  } catch {
    // Content Direction persistence is best-effort in the current browser.
  }
}

function currentContentDirection() {
  const page = [...document.querySelectorAll('#root .page')]
    .find((item) => item.offsetParent !== null && item.querySelector('.page-header h1')?.textContent?.trim() === 'Content Studio')
  if (!page) return ''
  const label = [...page.querySelectorAll('label')].find((item) => {
    const text = item.textContent?.trim() || ''
    return text.startsWith('Verified facts / direction') || text.startsWith('Content Direction') || text.startsWith('Verified facts')
  })
  return label?.querySelector('textarea')?.value?.trim() || ''
}

function mergeContentDirections(workspace) {
  const map = readDirectionMap()
  window.__bruttiContentDirections = map
  return {
    ...workspace,
    content: (workspace?.content || []).map((item) => ({
      ...item,
      contentDirection: item.contentDirection || map[String(item.title || '').trim().toLowerCase()] || '',
    })),
  }
}

async function requestMarketingApi(action, payload, accessKey) {
  let response
  try {
    response = await fetch(appsScriptUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action, payload, accessKey }),
    })
  } catch {
    throw new Error('Could not reach Google Apps Script. Check the deployment URL and web app access settings.')
  }

  const raw = await response.text()
  let result
  try {
    result = JSON.parse(raw)
  } catch {
    throw new Error('Google Apps Script returned an invalid response. Redeploy the latest Apps Script version.')
  }

  if (!response.ok || !result?.ok) {
    const message = result?.error || `Google Apps Script request failed (${response.status}).`
    if (isWorkspaceAuthError(message)) clearWorkspaceKey()
    throw new Error(message)
  }
  return result.data
}

async function verifyWorkspaceKey(accessKey) {
  if (verifiedWorkspaceKey === accessKey) return null
  if (!verificationPromise) {
    verificationPromise = requestMarketingApi('integration_status', {}, accessKey)
      .then((data) => {
        verifiedWorkspaceKey = accessKey
        return data
      })
      .finally(() => {
        verificationPromise = null
      })
  }
  return verificationPromise
}

export async function callMarketingApi(action, payload = {}) {
  if (USE_GITHUB_DATA) throw new Error('Data dibaca daripada GitHub (baca sahaja). Simpanan dikongsi tidak tersedia.')
  if (!googleConfigured) throw new Error('Google Apps Script is not configured yet.')
  const accessKey = getWorkspaceKey()
  if (!accessKey) throw new Error('Connect the internal Google workspace first.')

  if (action === 'integration_status') return verifyWorkspaceKey(accessKey)

  await verifyWorkspaceKey(accessKey)
  return requestMarketingApi(action, payload, accessKey)
}

export async function loadWorkspace() {
  const workspace = await callMarketingApi('load_workspace')
  return mergeContentDirections(workspace)
}

export async function saveGoogleContent(item) {
  const contentDirection = item?.contentDirection || item?.brief || currentContentDirection()
  const saved = await callMarketingApi('save_content', { item: { ...item, contentDirection } })
  writeDirection(saved?.title || item?.title, contentDirection)
  return { ...saved, contentDirection }
}

export async function deleteGoogleContent(id) {
  return callMarketingApi('delete_content', { id: String(id) })
}

export async function saveGooglePlan(plan) {
  return callMarketingApi('save_plan', { plan })
}

export async function deleteGooglePlan(id) {
  return callMarketingApi('delete_plan', { id: String(id) })
}

export async function syncNotionProducts() {
  return callMarketingApi('sync_notion_products')
}

export async function saveGoogleProductReference(reference) {
  return callMarketingApi('save_product_reference', { reference })
}

export async function deleteGoogleProductReference(id) {
  return callMarketingApi('delete_product_reference', { id: String(id) })
}

export async function suggestProductImageMatches() {
  return callMarketingApi('suggest_product_image_matches')
}

export async function confirmProductImageMatch(productId, postId) {
  return callMarketingApi('confirm_product_image_match', { productId: String(productId), postId: String(postId) })
}

const metaSnapshotKey = 'brutti-meta-dashboard-snapshot-v1'
const metaSnapshotMaxPosts = 1500
const metaSnapshotMaxAgeMs = 400 * 24 * 60 * 60 * 1000
const metaReuseMs = 60 * 1000
let metaInFlight = null
let metaLastResult = null
let metaLastAt = 0

// Small device-local copy of what the Meta dashboard needs (short captions,
// relative GitHub Pages thumb paths — not data URLs), so the dashboard can
// show instantly while fresh data loads in the background.
function trimMetaPost(post) {
  // Keep the relative GitHub Pages thumb path and format so a cached / offline
  // dashboard still shows photos and Reel vs Post, not a blank badge.
  return {
    sourceId: post?.sourceId, platform: post?.platform, createdTime: post?.createdTime,
    message: String(post?.message || '').slice(0, 220), permalink: post?.permalink, format: post?.format,
    thumbnailUrl: String(post?.thumbnailUrl || post?.thumbnail_url || '').trim(),
    views: post?.views ?? null, reach: post?.reach ?? null, reactions: post?.reactions ?? null, comments: post?.comments ?? null,
    shares: post?.shares ?? null, saves: post?.saves ?? null, engagement: post?.engagement ?? null,
  }
}

function buildMetaSnapshot(data) {
  const cutoff = Date.now() - metaSnapshotMaxAgeMs
  const recent = (list) => (Array.isArray(list) ? list : [])
    .filter((post) => { const time = new Date(post?.createdTime || '').getTime(); return Number.isFinite(time) && time >= cutoff })
    .sort((a, b) => new Date(b.createdTime).getTime() - new Date(a.createdTime).getTime())
    .slice(0, metaSnapshotMaxPosts)
    .map(trimMetaPost)
  return {
    sourceUpdatedAt: data?.sourceUpdatedAt || null,
    syncedPostCount: data?.syncedPostCount || 0,
    facebook: { topPosts: recent(data?.facebook?.topPosts) },
    instagram: { topPosts: recent(data?.instagram?.topPosts) },
  }
}

export function readMetaDashboardSnapshot() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(metaSnapshotKey) || 'null')
    const snapshot = saved?.data
    const count = (snapshot?.facebook?.topPosts?.length || 0) + (snapshot?.instagram?.topPosts?.length || 0)
    return count ? snapshot : null
  } catch {
    return null
  }
}

export function clearMetaDashboardSnapshot() {
  try { window.localStorage.removeItem(metaSnapshotKey) } catch { /* optional */ }
  metaLastResult = null
  metaLastAt = 0
}

function saveMetaDashboardSnapshot(data) {
  try {
    window.localStorage.setItem(metaSnapshotKey, JSON.stringify({ savedAt: Date.now(), data: buildMetaSnapshot(data) }))
  } catch {
    // Browser quota is optional; the dashboard just loads normally next time.
  }
}

async function downloadPublicMetaInsights() {
  // GitHub data (public brutti-hub-data repo). The Apps Script path below stays as a fallback.
  if (USE_GITHUB_DATA) {
    const data = await loadGitHubMetaInsights()
    saveMetaDashboardSnapshot(data)
    return data
  }
  const requestUrl = metaInsightsRequestUrl()
  if (!requestUrl) throw new Error('Google Apps Script is not configured yet.')
  const response = await fetch(requestUrl, { method: 'GET', redirect: 'follow' })
  const raw = await response.text()
  let result
  try { result = JSON.parse(raw) } catch { throw new Error('Meta Insights returned an invalid response.') }
  if (!result?.ok) {
    const message = result?.error || 'Meta Insights snapshot is unavailable.'
    if (isWorkspaceAuthError(message)) clearWorkspaceKey()
    throw new Error(message)
  }
  const data = omitMetaTokenDetails(result.data || result)
  try {
    const now = new Date()
    const cacheKey = `brutti-meta-daily-insights-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
    // Keep the full synced post snapshot locally. Recommendations rotate from
    // this cache and do not need another Meta request on every page refresh.
    const compact = { sourceUpdatedAt: data.sourceUpdatedAt || null, syncedPostCount: data.syncedPostCount || 0, facebook: { topPosts: (data.facebook?.topPosts || []).slice(0, 50) }, instagram: { topPosts: (data.instagram?.topPosts || []).slice(0, 50) }, styleLibrary: (data.styleLibrary || []).slice(0, 20) }
    Object.keys(window.localStorage).filter((key) => key.startsWith('brutti-meta-daily-insights-') && key !== cacheKey).forEach((key) => window.localStorage.removeItem(key))
    window.localStorage.setItem(cacheKey, JSON.stringify({ data: compact }))
  } catch {
    // Browser quota is optional; the live snapshot remains usable.
  }
  saveMetaDashboardSnapshot(data)
  return data
}

// One page load should download the big Meta payload once. Callers that arrive while a
// download is running share it, and callers within a minute reuse the result.
// { fresh: true } skips the reuse (used right after a Meta sync).
export function loadPublicMetaInsights({ fresh = false } = {}) {
  if (!fresh && metaInFlight) return metaInFlight
  if (!fresh && metaLastResult && Date.now() - metaLastAt < metaReuseMs) return Promise.resolve(metaLastResult)
  const request = downloadPublicMetaInsights().then((data) => {
    metaLastResult = data
    metaLastAt = Date.now()
    return data
  }).finally(() => { if (metaInFlight === request) metaInFlight = null })
  metaInFlight = request
  return request
}


export async function listGoogleMarketingTools() {
  return callMarketingApi('list_marketing_tools')
}

export async function createGoogleMarketingTool(record) {
  return callMarketingApi('create_marketing_tool', { record })
}

export async function updateGoogleMarketingTool(record) {
  return callMarketingApi('update_marketing_tool', { record })
}

export async function deleteGoogleMarketingTool(id) {
  return callMarketingApi('delete_marketing_tool', { id: String(id) })
}

export async function listGoogleKolSabah() {
  return callMarketingApi('list_kol_sabah')
}
