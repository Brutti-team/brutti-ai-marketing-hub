import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  campaignIdeas,
  initialContent,
  initialPlans,
  pipelineStages,
  productNames,
  products,
  promptLibrary,
  verifiedSnapshot,
} from './data'
import {
  callMarketingApi,
  loadPublicMetaInsights,
  readMetaDashboardSnapshot,
  clearMetaDashboardSnapshot,
  clearWorkspaceKey,
  deleteGoogleContent,
  deleteGooglePlan,
  googleConfigured,
  hasWorkspaceKey,
  loadWorkspace,
  syncNotionProducts,
  saveGoogleContent,
  saveGooglePlan,
  saveGoogleProductReference,
  suggestProductImageMatches,
  confirmProductImageMatch,
  setWorkspaceKey,
  listGoogleKolSabah,
} from './lib/googleWorkspace'
import PlannerMonthCalendar, { PlannerMonthYearPicker } from './PlannerMonthCalendar'
import HubDatePicker from './HubDatePicker.jsx'
import PlannerChecklist from './PlannerChecklist'
import NotesChecklistField from './NotesChecklistField'
import { buildPlanObjective, parsePlanObjective, DEFAULT_PLAN_ITEM_TYPE, planItemTypeLabel, planTypeSelectOptions, normalizePlanItemType, withPlanItemType } from './lib/plannerNote'
import { addMonths, dateFromKey, formatTimestamp, greetingForNow, localDateKey, monthGridKeys, startOfMonth } from './lib/dateUtils'
import { formatDisplayDate, formatDisplayDateFromKey, formatDisplayDateTime, formatDisplayTime } from './lib/formatDate'
import { matchProductPhotos, postsFromSnapshot, productLibraryPhoto } from './lib/metaProductPhoto'
import { downloadLocalProductEdits, downloadProductLibraryMarkdown, printProductLibraryPdf } from './lib/exportProductEdits'
import { formatStoredPrice, priceAmountForInput } from './lib/productPriceFormat'
import MetaMarketingDashboard from './MetaMarketingDashboard.jsx'
import { schedulePlannerSync } from './lib/pushReminders.js'
import { plannerSync, PLANNER_SYNC_EVENT } from './lib/plannerSync.js'
import { filesSync, FILES_SYNC_EVENT } from './lib/filesSync.js'
import { campaignSync, CAMPAIGN_SYNC_EVENT } from './lib/campaignSync.js'
import { applyHubShared, hubFileDataUrl, listHubMeta } from './lib/hubFilesStore.js'
import { SHOW_GOOGLE_CONNECT, SHOW_GOOGLE_WORKSPACE_PROMPTS, SHOW_PRODUCT_LIBRARY_LABELS, SHOW_PRODUCT_PHOTO_NOTE, SHOW_PRODUCT_MODAL_EYEBROW, SHOW_PRODUCT_PHOTO_BADGE, SHOW_CREATE_PRODUCT_CONTENT, SHOW_PRODUCT_ID_BADGE, SHOW_MT_COST_NUMBER, SHOW_MT_FORM_EYEBROW, SHOW_MT_STATUS_FIELD, USE_GITHUB_AUTOSAVE, USE_GITHUB_DATA, deviceListNeedsSeed, loadLiveProductSnapshot, loadGitHubKols, loadGitHubSeed, markDeviceListSeeded } from './lib/dataSource.js'
import './meta-marketing-dashboard.css'
import { productPhotoOverride } from './lib/productPhotoOverrides'
import { preferRepoWebp } from './lib/preferRepoWebp'
import { readStoredJson, sanitizeIdList, sanitizeRecordList } from './lib/safeStoredList'
import AppErrorBoundary from './AppErrorBoundary.jsx'
import ProductImageGallery, { StoredImageGallery } from './ProductImageGallery'
import { useGalleryUrls } from './lib/productGallery'
import ProductPhotoStrip from './ProductPhotoStrip.jsx'
import { looseFileSignature, normalizePhotoSrc } from './lib/imagePickerFiles'
import { moveItem, planGalleryReorder } from './lib/photoStripOrder.js'
import { KOL_IMAGE_MAX_SIDE, UPLOAD_ORIGINAL_MAX_BYTES, prepareExtraImage, resolvePlannedReorder, shrinkKolImage } from './lib/imageUpload.js'
import { MAX_GALLERY_IMAGES, blobToDataUrl, deleteGalleryImage, getGalleryImage, normalizeExtraImageIds, saveGalleryImage } from './lib/productImageStore'
import { readBruttiSoulStyleProfile, styleLibraryLabel } from './lib/bruttiSoulStyleLibrary'
import PWAInstallControl from './PWAInstallControl'
import NotificationSettingsCard from './NotificationSettingsCard.jsx'
import GithubSaveSettings from './GithubSaveSettings.jsx'
import { discardParkedGalleryJobs, flushGithubSaveQueue, getGithubSyncStatus, isGithubAutosaveActive, notifyGithubSaveResult, queueGithubKolPhotos, queueGithubProductDelete, queueGithubProductSave, sendAllEditsToGithub, subscribeGithubSyncStatus, readProductSyncMetadata, PRODUCT_SYNC_EVENT, QUEUE_EVENT } from './lib/githubAutosave.js'
import { migrateLocalOnlyProducts, readMigrationHistory } from './lib/localDraftMigration.js'
import { updateProductDraft } from './lib/githubSaveStorage.js'
import { reconcileProducts, recoveryEdits } from './lib/sharedProductSync.js'
import './notification-settings.css'
import { contentSync, ideaSync, readLocalIdeas, applyIdeaShared, IDEAS_CHANGED_EVENT } from './lib/recordListSync.js'
import { workspaceNotesSync, readLocalWorkspaceNotes, applyWorkspaceNotesShared, WORKSPACE_NOTES_CHANGED_EVENT } from './lib/workspaceNotesSync.js'
import { pullAllSharedData } from './lib/syncAll.js'
import { mergeSharedIntoLocal } from './lib/recordListShared.js'
import HubSyncStatus from './HubSyncStatus.jsx'
import { SearchField } from './SearchField.jsx'
import { CardEditButton } from './CardEditButton.jsx'
import { BRIGHTNESS_MAX, BRIGHTNESS_MIN, readBrightness, saveBrightness } from './lib/appBrightness'
import { OPEN_HUB_ITEM_EVENT, openHubItem } from './lib/hubReminders'
import { NOT_FOUND_WAIT_MS, startNotificationDeepLink } from './lib/notificationDeepLink'
import { KOL_CONTACT_FIELDS, MARKETING_TOOLS, MARKETING_TOOL_STATUSES, applyCampaignShared, blankMarketingCampaign, deleteMarketingCampaign, deleteRemoteMarketingCampaign, filterMarketingCampaigns, loadMarketingCampaigns, loadRemoteMarketingCampaigns, readCampaignPhotos, seedMarketingCampaignsFromGitHub, moveLocalCampaignsToSheet, saveMarketingCampaign, saveRemoteMarketingCampaign } from './lib/marketingToolsStore'
import { campaignFieldsFromKol, campaignKolName, visibleDirectoryKols } from './lib/kolDirectoryStore.js'

// Keep the Dashboard available immediately; load secondary tools when opened.
const loadBmCaptionStudio = () => import('./BmCaptionStudio.jsx')
const loadKolSabahDirectory = () => import('./KolSabahDirectory.jsx')
const loadBuntingBillboardDirectory = () => import('./BuntingBillboardDirectory.jsx')
const loadFilesHub = () => import('./FilesHub.jsx')
const BmCaptionStudio = lazy(loadBmCaptionStudio)
const KolSabahDirectory = lazy(loadKolSabahDirectory)
const BuntingBillboardDirectory = lazy(loadBuntingBillboardDirectory)
const FilesHub = lazy(loadFilesHub)

// Old static snapshot cards on the home page (e.g. 'Facebook followers 12,001').
// Hidden for now (Michelle, 24 Nov 2026) because the Meta dashboard replaces them.
const SHOW_OLD_SNAPSHOT_CARDS = false

// Today's Recommendation panel on the home page, including the 'Data Meta disahkan' card.
// Hidden for now (Michelle, 25 Nov 2026).
const SHOW_TODAYS_RECOMMENDATION = false

// Home greeting block on Papan Pemuka: 'MARKETING CONTROL CENTRE',
// 'Good afternoon, Michelle.', and the 'Cipta dengan Bantuan' button.
// Hidden for now (Michelle, 25 Nov 2026).
const SHOW_HOME_GREETING_HEADER = false

// Page footer bar ('BRUTTI AI Marketing Hub' / workspace status). Hidden for now (Michelle, 25 Nov 2026).
const SHOW_APP_FOOTER = false

// Analytics item in the sidebar / More drawer. Hidden for now (Michelle, 25 Nov 2026).
const SHOW_NAV_ANALYTICS = false

// Sidebar / drawer tagline ('Proudly Sabahan. Purposefully Crafted. Responsibly Made.').
// Hidden for now (Michelle, 25 Nov 2026).
const SHOW_SIDEBAR_TAGLINE = false

// Pop-up drawer menu. Hidden for now (Michelle, 25 Nov 2026). Code kept so it can be turned back on.
const SHOW_NAV_DRAWER = false

// Bottom-bar Settings button (gear). Opens the Settings page directly, without the drawer.
const SHOW_SETTINGS_NAV_BUTTON = true

// Content Studio chrome. Hidden for now (Michelle, 25 Nov 2026).
const SHOW_STUDIO_EYEBROW = false
const SHOW_STUDIO_TAB_BAR = false

const navigation = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'studio', label: 'Content Studio', icon: 'sparkles' },
  { id: 'planner', label: 'Calendar Planner', icon: 'calendar' },
  { id: 'marketing-tools', label: 'Marketing Tools', icon: 'megaphone' },
  { id: 'brand', label: 'Brand Library', icon: 'brand' },
  { id: 'products', label: 'Product Library', icon: 'box' },
  { id: 'files', label: 'Files', icon: 'image' },
  { id: 'analytics', label: 'Analytics', icon: 'chart' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
]

const catalogVisualByProduct = {
  'AHTAM XL Shelving Rack': 'AHTAM-XL-photo.jpg',
  'AHTAM M Shelving Rack': 'AHTAM-M-photo.jpg',
  'GANTUNG Open Concept Cloth Rack': 'GANTUNG-photo.jpg',
  'BESPOKE RACK': 'BESPOKE-RACK-photo.jpg',
  'BESPOKE RACK – Open Concept Modular Closet': 'BESPOKE-RACK-photo.jpg',
  ADUDU: 'ADUDU-photo.jpg',
  'AGATANG Display Rack': 'AGATANG-photo.jpg',
  'PALANGKO Pastry Rack': 'PALANGKO-photo.jpg',
  'PUSMA Display Rack': 'PUSMA-photo.jpg',
  'POPO TV Console': 'POPO-photo.jpg',
  'SULOB Bespoke Shoe Rack': 'SULOB-photo.jpg',
  'TOMODON Shawl/Sampin Organizer': 'TOMODON-photo.jpg',
}

// Case- and whitespace-insensitive product name key, so catalog cards match
// library rows like "AHTAM XL Shelving Rack" vs "Ahtam XL Shelving Rack".
const normalizeProductName = (name = '') => String(name).toLowerCase().replace(/[\s\u00a0]+/g, ' ').trim()

// Catalog card names that refer to a differently named library row.
const catalogNameAliases = {
  [normalizeProductName('BESPOKE RACK')]: normalizeProductName('Bespoke Rack – Open Concept Modular Closet'),
  [normalizeProductName('AGATANG Display Rack')]: normalizeProductName('Mr Agatang Display Rack'),
  [normalizeProductName('SULOB Bespoke Shoe Rack')]: normalizeProductName('Sulob Shoe Rack'),
  [normalizeProductName('TOMODON Shawl/Sampin Organizer')]: normalizeProductName('Tomodon'),
  [normalizeProductName('PALANGKO Pastry Rack')]: normalizeProductName('Palangko'),
}
const canonicalProductKey = (name = '') => {
  const key = normalizeProductName(name)
  return catalogNameAliases[key] || key
}
const catalogVisualByKey = Object.fromEntries(Object.entries(catalogVisualByProduct).map(([name, file]) => [canonicalProductKey(name), file]))

const catalogVisualFor = (name = '') => {
  const file = catalogVisualByProduct[name] || catalogVisualByKey[canonicalProductKey(name)]
  // Keep the Pages sub-path explicit: catalog files are served from the app's
  // public folder and must not resolve against the domain root.
  return file ? `/brutti-ai-marketing-hub/catalog-products/${file}` : ''
}

// Files ending in -photo.jpg are real product photos from Brutti's own Facebook posts.
const isPostPhoto = (name = '') => (catalogVisualByProduct[name] || catalogVisualByKey[canonicalProductKey(name)] || '').endsWith('-photo.jpg')

const localCatalogNames = [...new Set([...productNames, ...Object.keys(catalogVisualByProduct)])]
const photoOverrideFor = (product) => productPhotoOverride(product, localCatalogNames)

// A photo the user saved in this browser (upload or a confirmed match) must
// win over the bundled photo override and catalog visual. Otherwise Edit can
// show the new photo #1 while the product card still shows the old repo file.
function sharedPhotoDisplayUrl(src, revision) {
  const pages = 'https://brutti-team.github.io/brutti-hub-data/'
  const raw = 'https://raw.githubusercontent.com/Brutti-team/brutti-hub-data/main/'
  const value = String(src || '')
  if (!value || /^(data:|blob:|\/)/i.test(value)) return value
  let path = value
  if (path.startsWith(pages)) path = path.slice(pages.length)
  else if (path.startsWith(raw)) path = path.slice(raw.length)
  else if (/^https?:/i.test(path)) return path
  path = path.replace(/^\.?\//, '').replace(/[?#].*$/, '')
  return raw + path + (revision ? '?rev=' + encodeURIComponent(revision) : '')
}

function primaryLibraryPhoto(product, confirmedSrc, matches) {
  if (product?.galleryCleared) return { src: '', source: 'saved' }
  const uploaded = String(product?.imageDataUrl || '').trim()
  if (uploaded) return { src: uploaded, source: 'saved' }
  if ((product?.sharedSnapshotRevision || product?.galleryChanged) && product.imageUrl) return { src: sharedPhotoDisplayUrl(product.imageUrl, product.sharedSnapshotRevision), source: 'saved' }
  const confirmed = String(confirmedSrc || '').trim()
  if (confirmed) return { src: confirmed, source: 'saved' }
  const override = photoOverrideFor(product)
  if (override) return { src: override.src || '', source: override.source }
  return productLibraryPhoto(product, catalogVisualFor(product?.name) || String(product?.imageUrl || '').trim(), matches)
}





// Real Product Library categories for catalog-PDF cards. Never use "Catalog PDF"
// as a category — that was an import-source label, not part of the taxonomy.
const catalogProductCategories = {
  'AHTAM XL Shelving Rack': 'Racks & Shelves',
  'AHTAM M Shelving Rack': 'Racks & Shelves',
  'GANTUNG Open Concept Cloth Rack': 'Racks & Shelves',
  'BESPOKE RACK': 'Racks & Shelves',
  'BESPOKE RACK – Open Concept Modular Closet': 'Racks & Shelves',
  ADUDU: 'Built in Cabinet',
  'AGATANG Display Rack': 'Racks & Shelves',
  'PALANGKO Pastry Rack': 'Racks & Shelves',
  'PUSMA Display Rack': 'Racks & Shelves',
  'POPO TV Console': 'Built in Cabinet',
  'SULOB Bespoke Shoe Rack': 'Racks & Shelves',
  'TOMODON Shawl/Sampin Organizer': 'Built in Cabinet',
}
const catalogCategoryFor = (name = '') => catalogProductCategories[name] || catalogProductCategories[Object.keys(catalogProductCategories).find((key) => canonicalProductKey(key) === canonicalProductKey(name)) || ''] || ''

const catalogProductRecords = Object.keys(catalogVisualByProduct).map((name, index) => ({
  id: `CAT-${String(index + 1).padStart(2, '0')}`,
  name,
  category: catalogCategoryFor(name) || 'Racks & Shelves',
  imageUrl: catalogVisualFor(name),
  sourceStatus: isPostPhoto(name) ? 'Facebook post photo' : 'Catalog PDF visual',
}))

const stageClass = (value = '') => value.toLowerCase().replaceAll(' ', '-').replaceAll('/', '-')

// True while the list is still empty or only holds the bundled demo rows.
function deviceListNeedsSeedNow(list, demo) {
  if (!Array.isArray(list) || !list.length) return true
  const demoIds = new Set(demo.map((item) => String(item.id)))
  return list.every((item) => demoIds.has(String(item?.id)))
}

function useStoredState(key, fallback) {
  // If a stored value cannot be read, keep the fallback in memory but do not
  // overwrite the existing localStorage entry — that may still hold edits.
  const skipWrite = useRef(false)
  const [value, setValue] = useState(() => {
    const stored = readStoredJson(key)
    if (!stored.ok) {
      skipWrite.current = true
      return fallback
    }
    if (stored.missing) return fallback
    // Dashboard / planner call .filter / .map on this value. A leftover object
    // or string in localStorage used to crash the whole hub on launch.
    if (Array.isArray(fallback) && !Array.isArray(stored.value)) {
      skipWrite.current = true
      return fallback
    }
    return stored.value
  })

  useEffect(() => {
    if (skipWrite.current) {
      skipWrite.current = false
      return
    }
    try {
      window.localStorage.setItem(key, JSON.stringify(value))
    } catch (error) {
      console.warn('Could not save to this browser:', error)
    }
  }, [key, value])

  return [value, setValue]
}

// Keep product overrides (including cover photos and private prices) out of
// localStorage. A save resolves only after its IndexedDB transaction commits.
function useProductDraftState(key) {
  const [value, setValue] = useState(() => {
    const stored = readStoredJson(key)
    return stored.ok && Array.isArray(stored.value) ? stored.value : []
  })
  const [error, setError] = useState('')
  const revision = useRef(0)
  useEffect(() => {
    let cancelled = false
    const initialRevision = revision.current
    updateProductDraft(key, []).then((rows) => {
      // Ignore this initial read if a newer in-flight save already updated state.
      if (!cancelled && revision.current === initialRevision) setValue(rows)
    }).catch((reason) => {
      if (!cancelled) setError(reason.message || 'Could not load local product drafts.')
    })
    return () => { cancelled = true }
  }, [key])
  const update = useCallback(async (mutate) => {
    const nextRevision = revision.current + 1
    revision.current = nextRevision
    try {
      const rows = await updateProductDraft(key, [], mutate)
      if (revision.current === nextRevision) setValue(rows)
      setError('')
      return rows
    } catch (reason) {
      if (revision.current === nextRevision) setError(reason.message || 'Could not save local product drafts.')
      throw reason
    }
  }, [key])
  return [value, update, error]
}

function Icon({ name, size = 18 }) {
  const props = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true }
  const shapes = {
    dashboard: <><path d="M4 20h16"/><path d="M6.2 20V14.2"/><path d="M11.2 20V10.2"/><path d="M16.2 20V7.4"/><path d="M5.8 12.2 9.2 8.4 12.4 10.2 19 4.2"/><path d="M16.1 4.6 19.2 3.8 17.8 6.8"/></>,
    notepad: <><rect x="5.6" y="6.2" width="12.6" height="14.6" rx="1.6"/><path d="M8.15 6.2c0-1.55 2.05-1.55 2.05 0"/><path d="M11 6.2c0-1.55 2.05-1.55 2.05 0"/><path d="M13.85 6.2c0-1.55 2.05-1.55 2.05 0"/><path d="M7.5 8.25h8.8"/><path d="M7.8 11.05h8.2"/><path d="M7.8 13.7h8.2"/><path d="M7.8 16.35h5.6"/><path d="M15 20.4 21.1 14.3"/><path d="M15 20.4l-1.45.4.4-1.45"/></>,
    sparkles: <><path d="m12 3 1.2 3.8L17 8l-3.8 1.2L12 13l-1.2-3.8L7 8l3.8-1.2L12 3Z"/><path d="m5 14 .8 2.2L8 17l-2.2.8L5 20l-.8-2.2L2 17l2.2-.8L5 14Z"/><path d="m19 13 .8 2.2L22 16l-2.2.8L19 19l-.8-2.2L16 16l2.2-.8L19 13Z"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    brand: <><path d="M12 3 4 7v10l8 4 8-4V7l-8-4Z"/><path d="m8 13 2.5 2.5L16 9"/></>,
    box: <><path d="m21 8-9-5-9 5 9 5 9-5Z"/><path d="m3 8 9 5 9-5M12 13v8M21 8v8l-9 5-9-5V8"/></>,
    megaphone: <><path d="m3 11 19-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/></>,
    image: <><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="m21 15-4.5-4.5L7 20"/></>,
    wand: <><path d="m15 4 5 5L8 21H3v-5L15 4Z"/><path d="m13 6 5 5M6 3v3M4.5 4.5h3M19 16v4M17 18h4"/></>,
    chart: <><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6v.2h-4V21a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9A1.7 1.7 0 0 0 3 14H2.8v-4H3a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3V2.8h4V3a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1h.2v4H21a1.7 1.7 0 0 0-1.6 1Z"/></>,
    plus: <path d="M12 5v14M5 12h14"/>,
    search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
    arrow: <><path d="M5 12h14M14 7l5 5-5 5"/></>,
    edit: <><path d="m14 4 6 6L8 22H2v-6L14 4Z"/><path d="m12 6 6 6"/></>,
    trash: <><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/></>,
    chevron: <path d="m9 18 6-6-6-6"/>,
    check: <path d="m5 12 4 4L19 6"/>,
    menu: <path d="M4 7h16M4 12h16M4 17h16"/>,
    close: <path d="m6 6 12 12M18 6 6 18"/>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    heart: <path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/>,
    file: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h6"/></>,
    alert: <><path d="M12 3 2 21h20L12 3Z"/><path d="M12 9v5M12 18h.01"/></>,
    monitor: <><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></>,
    key: <><circle cx="8" cy="15" r="4"/><path d="M11 13.5 20 4.5M16 5.5l3 3"/></>,
    sync: <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 8a7 7 0 0 1 11.5-2L20 9M4 15l3 3a7 7 0 0 0 11.5-2"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></>,
    globe: <><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.6 3 14.4 0 18M12 3c-3 3.6-3 14.4 0 18"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>,
    moon: <path d="M21 14.5A8.5 8.5 0 1 1 9.5 3 7 7 0 0 0 21 14.5Z"/>,
  }
  return <svg {...props}>{shapes[name] || shapes.file}</svg>
}

function Logo() {
  return (
    <div className="logo-lockup">
      <div className="logo-mark brutti-logo-forced" data-brutti-static-logo="true" data-brutti-official-logo="true" style={{ padding: 0, overflow: 'hidden', background: '#fff' }}><img className="brutti-static-brand-logo" src={`${import.meta.env.BASE_URL}icons/brutti-official-logo.svg`} alt="BRUTTI" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} /></div>
      <div><strong>BRUTTI</strong><small>AI Marketing Hub</small></div>
    </div>
  )
}

function Sidebar({ page, setPage, open, setOpen, workspaceActive, counts }) {
  const navigate = (id) => { setPage(id); setOpen(false); window.scrollTo(0, 0) }
  return (
    <>
      <button className={`mobile-scrim ${open ? 'show' : ''}`} onClick={() => setOpen(false)} aria-label="Close navigation" />
      <aside className={`sidebar ${open ? 'open' : ''}`}>
        <div className="sidebar-brand"><Logo/><button className="icon-button sidebar-close" onClick={() => setOpen(false)} aria-label="Close menu"><Icon name="close" /></button></div>
        <div className="workspace-label">WORKSPACE</div>
        <nav>
          {navigation.filter((item) => item.id !== 'analytics' || SHOW_NAV_ANALYTICS).map((item) => {
            const count = item.id === 'studio' ? counts.content : item.id === 'products' ? counts.products : null
            return <button key={item.id} className={`nav-link ${page === item.id ? 'active' : ''}`} onClick={() => navigate(item.id)}>
              <Icon name={item.icon}/><span>{item.label}</span>{count !== null ? <em>{count}</em> : null}
            </button>
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="system-card">
            <div className="system-card-head"><span className="pulse-dot"/><strong>{workspaceActive ? 'Google workspace active' : 'Local workspace active'}</strong></div>
            <p>{workspaceActive ? 'Free Assist templates, Sheets and Drive are ready.' : 'Connect the internal Google workspace to activate shared operations.'}</p>
          </div>
          {SHOW_SIDEBAR_TAGLINE ? <div className="tagline">Proudly Sabahan.<br/>Purposefully Crafted.<br/>Responsibly Made.</div> : null}
        </div>
      </aside>
    </>
  )
}

const mobileNavigation = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'studio', label: 'Content', icon: 'notepad' },
  { id: 'planner', label: 'Calendar Planner', icon: 'calendar' },
  { id: 'products', label: 'Product Library', icon: 'box' },
  { id: 'files', label: 'Files', icon: 'image' },
  { id: 'marketing-tools', label: 'Marketing Tools', icon: 'megaphone' },
]

function MobileBottomNavigation({ page, setPage }) {
  const navigate = (id) => {
    setPage(id)
    window.scrollTo(0, 0)
  }
  return (
    <nav className="mobile-bottom-navigation" aria-label="Mobile navigation">
      {mobileNavigation.map((item) => (
        <button key={item.id} className={page === item.id ? 'active' : ''} onClick={() => navigate(item.id)} aria-current={page === item.id ? 'page' : undefined}>
          <Icon name={item.icon}/><small>{item.label}</small>
        </button>
      ))}
      {SHOW_SETTINGS_NAV_BUTTON ? (
      <button className={page === 'settings' ? 'active' : ''} onClick={() => navigate('settings')} aria-label="Settings" aria-current={page === 'settings' ? 'page' : undefined}>
        <Icon name="settings"/><small>Settings</small>
      </button>
      ) : null}
    </nav>
  )
}

function GithubSyncControl({ onSetup, toast }) {
  const [status, setStatus] = useState(getGithubSyncStatus)
  useEffect(() => {
    const unsubscribe = subscribeGithubSyncStatus(setStatus)
    setStatus(getGithubSyncStatus())
    return unsubscribe
  }, [])
  const syncing = status.phase === 'syncing'
  const failed = status.phase === 'error'
  const waiting = status.pending > 0 || !status.online
  const saved = status.phase === 'saved' && !waiting && status.configured
  const label = !status.ready && !failed ? 'Checking…' : !status.configured ? 'Set up sync' : syncing ? 'Syncing…' : failed ? (status.needsRecovery ? 'Recover edits' : 'Retry sync') : waiting ? (status.pending ? `Pending ${status.pending}` : 'Offline') : saved ? 'Synced' : 'Sync'
  const parkedOnly = status.pending > 0 && status.parked === status.pending
  const detail = !status.configured ? 'Set up GitHub save in Settings. Edits remain on this device until synced.' : failed ? status.error : syncing ? 'Sending changes to GitHub' : parkedOnly ? 'Tap to set aside queued photos on this device. GitHub is not overwritten.' : waiting ? 'Changes will retry when online' : saved ? 'GitHub confirmed sync' : 'Sync pending edits and check the GitHub connection'
  const syncNow = async () => {
    if (!status.configured) { onSetup(); toast('Open GitHub save in Settings to connect this browser.'); return }
    if (status.needsRecovery) { onSetup(); toast('Open GitHub save in Settings to recover the local edits.'); return }
    if (!status.online) { toast('Offline — changes will sync when you reconnect.'); return }
    try {
      const result = await sendAllEditsToGithub({ clearParkedIfWaiting: true })
      const current = getGithubSyncStatus()
      if (result.parkedCleared) {
        notifyGithubSaveResult(toast, result)
        window.dispatchEvent(new CustomEvent(PRODUCT_SYNC_EVENT))
        return
      }
      if (result.parkedWaiting) {
        notifyGithubSaveResult(toast, result)
        return
      }
      const shared = await pullAllSharedData({ force: true })
      window.dispatchEvent(new CustomEvent(PRODUCT_SYNC_EVENT))
      if (!result.ok || current.phase === 'error') {
        toast(result.error?.message || current.error || 'Sync failed. It will retry automatically.')
      } else if (!shared.ok) {
        toast(shared.errors[0]?.message || 'Some data could not sync. Try again.')
      } else {
        toast(result.flushed ? 'Saved to GitHub' : 'All data synced.')
      }
    } catch (error) { toast(error.message || 'Sync failed. It will retry automatically.') }
  }
  const visualState = !status.configured ? 'idle' : syncing ? 'syncing' : failed ? 'error' : waiting ? 'waiting' : saved ? 'saved' : 'idle'
  return (
    <button type="button" className="github-topbar-sync" data-sync-state={visualState} disabled={syncing} onClick={syncNow} title={detail} aria-label={`GitHub sync: ${label}. ${detail}`}>
      <span className="github-sync-symbol"><Icon name={saved ? 'check' : 'sync'} size={16}/></span>
      <span className="github-sync-label" aria-live="polite">{label}</span>
    </button>
  )
}

function Topbar({ setOpen, workspaceActive, onSetupSync, toast }) {
  return (
    <header className="topbar">
      <div className="topbar-left"><button className="icon-button mobile-menu" onClick={() => setOpen(true)} aria-label="Open menu"><Icon name="menu" /></button><div className="mobile-logo"><Logo/></div></div>
      <div className="topbar-status"><PWAInstallControl/>{USE_GITHUB_AUTOSAVE ? <GithubSyncControl onSetup={onSetupSync} toast={toast}/> : null}<span className={`status-chip topbar-workspace-chip ${workspaceActive ? 'connected' : 'local'}`} hidden><span/>{workspaceActive ? 'Google connected' : 'Local mode'}</span>{SHOW_USER_AVATAR ? <div className="avatar">MC</div> : null}</div>
    </header>
  )
}

// Product categories offered in the Product Library add/edit kiosk or project form.
const PRODUCT_CATEGORY_OPTIONS = ['Beds & Bunkbeds', 'Built in Cabinet', 'Displays & Mementos', 'Kiosks', 'Panels', 'Racks & Shelves', 'Reception Counters', 'Setup & Decoration', 'Tables & Kitchen Counters']
const FORBIDDEN_PRODUCT_CATEGORIES = new Set(['Catalog PDF'])

// Map a leftover import-source label (or empty value) onto a real taxonomy entry
// so "Catalog PDF" cannot appear in the Category of products dropdown.
const resolvedProductCategory = (category = '', name = '') => {
  if (PRODUCT_CATEGORY_OPTIONS.includes(category)) return category
  const inferred = catalogCategoryFor(name)
  if (inferred) return inferred
  if (!category || FORBIDDEN_PRODUCT_CATEGORIES.has(category)) return PRODUCT_CATEGORY_OPTIONS[0]
  return category
}

const productCategorySelectOptions = (category = '') => {
  if (category && !PRODUCT_CATEGORY_OPTIONS.includes(category) && !FORBIDDEN_PRODUCT_CATEGORIES.has(category)) {
    return [category, ...PRODUCT_CATEGORY_OPTIONS]
  }
  return PRODUCT_CATEGORY_OPTIONS
}

function PageHeader({ eyebrow, title, description, actions }) {
  return (
    <div className="page-header">
      <div>{eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}<h1>{title}</h1>{description ? <p className="system-copy-hidden">{description}</p> : null}</div>
      {actions ? <div className="page-actions">{actions}</div> : null}
    </div>
  )
}

function StatusPill({ children }) {
  return <span className={`status-pill ${stageClass(children)}`}>{children}</span>
}

function Dashboard({ content, plans, navigate, openContent, newContent, workspaceActive, integrations, onUseIdea }) {
  const stageCounts = pipelineStages.map((stage) => ({ stage, count: content.filter((item) => item.stage === stage).length }))
  const today = localDateKey()
  const upcoming = [...plans].filter((plan) => plan.date >= today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4)
  // Show the last saved Meta snapshot straight away, then refresh it in the background.
  const [metaInsights, setMetaInsights] = useState(() => readMetaDashboardSnapshot())
  const [syncingMeta, setSyncingMeta] = useState(false)
  const metaRuns = useRef(0)
  const metaSyncStarted = useRef(false)
  const [selectedIdea, setSelectedIdea] = useState(null)
  const dashboardIdeas = useMemo(() => performanceIdeasFromInsights(metaInsights), [metaInsights])
  const syncDashboardMeta = useCallback(async (force = false) => {
    metaRuns.current += 1
    setSyncingMeta(true)
    try {
      // Shares one download with any other Meta request that is already running.
      const snapshot = await loadPublicMetaInsights({ fresh: force })
      setMetaInsights(snapshot)
      const lastSync = snapshot?.sourceUpdatedAt ? new Date(snapshot.sourceUpdatedAt).getTime() : 0
      const stale = !lastSync || (Date.now() - lastSync) > (6 * 60 * 60 * 1000)
      if ((force || stale) && workspaceActive && integrations.meta && (force || !metaSyncStarted.current)) {
        metaSyncStarted.current = true
        await callMarketingApi('sync_meta_insights')
        setMetaInsights(await loadPublicMetaInsights({ fresh: true }))
      }
    } catch { /* Dashboard keeps showing the saved snapshot when Meta is unavailable. */ }
    finally {
      metaRuns.current -= 1
      if (metaRuns.current <= 0) setSyncingMeta(false)
    }
  }, [workspaceActive, integrations.meta])
  useEffect(() => { syncDashboardMeta(false) }, [syncDashboardMeta])
  const greeting = greetingForNow()
  return (
    <div className={`page dashboard-page${SHOW_HOME_GREETING_HEADER ? '' : ' dashboard-compact'}`}>
      {SHOW_HOME_GREETING_HEADER ? (
      <PageHeader eyebrow="MARKETING CONTROL CENTRE" title={`${greeting}, Michelle.`} description="Plan today’s work, review assisted drafts and keep BRUTTI’s marketing moving from one workspace." actions={<button className="button primary" onClick={newContent}><Icon name="sparkles"/>Create with Assist</button>} />
      ) : null}

      <MetaMarketingDashboard snapshot={metaInsights} syncing={syncingMeta} onRefresh={() => syncDashboardMeta(true)} />

      {SHOW_OLD_SNAPSHOT_CARDS ? (
        <div className="stats-grid">
        {verifiedSnapshot.map((stat) => <article className="stat-card" key={stat.label}><div className={`stat-icon ${stat.icon}`}><Icon name={stat.icon}/></div><div><span>{stat.label}</span><strong>{stat.value}</strong><small>{stat.note}</small></div></article>)}
      </div>
      ) : null}

      <div className="dashboard-grid">
        <section className="panel pipeline-panel">
          <div className="panel-heading"><div><span className="eyebrow">CONTENT WORKFLOW</span><h3>Pipeline at a glance</h3></div><button className="text-button" onClick={() => navigate('studio')}>View library <Icon name="arrow" size={15}/></button></div>
          <div className="pipeline-flow">{stageCounts.map((item, index) => <div className="pipeline-step" key={item.stage}><div><strong>{item.count}</strong><span>{item.stage}</span></div>{index < stageCounts.length - 1 ? <Icon name="chevron" size={15}/> : null}</div>)}</div>
          <div className="review-queue">{content.slice(0, 3).map((item) => <button key={item.id} onClick={() => openContent(item)}><span className="queue-channel">f</span><span><strong>{item.title}</strong><small>{item.product} · {formatDisplayDateTime(item.updatedAt)}</small></span><StatusPill>{item.stage}</StatusPill><Icon name="chevron"/></button>)}</div>
        </section>

        {SHOW_TODAYS_RECOMMENDATION ? (
        <section className="panel focus-panel performance-dashboard-panel">
          <div className="panel-heading"><div><span className="eyebrow">TODAY'S RECOMMENDATION</span><h3 className="system-copy-hidden">3 content ideas for today</h3></div><button className="text-button" onClick={() => syncDashboardMeta(true)} disabled={syncingMeta}>{syncingMeta ? 'Menyelaras…' : 'Muat semula'} <Icon name="arrow" size={15}/></button></div>
          <p className="settings-copy">Cadangan ini hanya menggunakan data prestasi Meta yang diselaraskan dan boleh terus dibuka dalam Content Studio.</p>
          <div className="recommendation-list">{dashboardIdeas.map((idea, index) => <article className="recommendation-item" key={`${idea.title}-${index}`}><span className="recommend-number">{String(index + 1).padStart(2, '0')}</span><div className="recommendation-item-copy"><strong>{idea.title}</strong><button className="text-button recommendation-view" onClick={() => setSelectedIdea(idea)}>View post <Icon name="chevron" size={14}/></button></div></article>)}</div>
          <div className="guardrail-note"><Icon name="check"/><p><strong>{dashboardIdeas.length === 3 ? 'Data Meta disahkan' : 'Cadangan menunggu data Meta'}</strong> {dashboardIdeas.length === 3 ? 'Sumber: ' + dashboardIdeas[0].source : 'Sambungkan Meta dan tunggu sekurang-kurangnya satu post-level insight sebenar. Sistem tidak menggunakan fallback template atau KPI rekaan.'}<br/><small>Sync terakhir: {metaInsights?.sourceUpdatedAt ? formatDisplayDateTime(metaInsights.sourceUpdatedAt) : 'Belum ada'} · {metaInsights?.syncedPostCount || ((metaInsights?.facebook?.topPosts?.length || 0) + (metaInsights?.instagram?.topPosts?.length || 0))} post</small></p></div>
        </section>
        ) : null}
      </div>

      {SHOW_TODAYS_RECOMMENDATION && selectedIdea ? <div className="idea-overlay" role="dialog" aria-modal="true" aria-label="Full recommendation"><div className="idea-dialog"><div className="idea-dialog-head"><div><span className="eyebrow">FULL POST DIRECTION</span><h3>{selectedIdea.title}</h3></div><button className="icon-button" onClick={() => setSelectedIdea(null)} aria-label="Close"><Icon name="close"/></button></div><p className="system-copy-hidden">{selectedIdea.description}</p><div className="idea-dialog-meta"><p><b>Cadangan jam posting:</b> {selectedIdea.post?.measuredAt ? formatDisplayTime(selectedIdea.post.measuredAt) : '12:00 PM'}</p><p><b>Tarikh rujukan:</b> {selectedIdea.post?.measuredAt ? formatDisplayDate(selectedIdea.post.measuredAt) : 'Tarikh tidak tersedia'}</p><p><b>Platform:</b> {selectedIdea.post?.platform === 'instagram' ? 'Instagram' : 'Facebook'}</p><p><b>Caption penuh:</b></p><p className="idea-caption-full">{selectedIdea.post?.caption || selectedIdea.post?.message || 'Caption penuh belum dipulangkan oleh Meta untuk post ini.'}</p></div><div className="idea-dialog-actions"><button className="button secondary" onClick={() => setSelectedIdea(null)}>Close</button><button className="button primary" onClick={() => { onUseIdea(selectedIdea); setSelectedIdea(null) }}>Open in Content Studio <Icon name="arrow" size={15}/></button></div></div></div> : null}

      <section className="panel upcoming-panel">
        <div className="panel-heading"><div><span className="eyebrow">UPCOMING</span><h3>Next planned content</h3></div><button className="text-button" onClick={() => navigate('planner')}>Manage planner <Icon name="arrow" size={15}/></button></div>
        <div className="upcoming-row">{upcoming.length ? upcoming.map((plan) => <article key={plan.id}><time><b>{formatDisplayDateFromKey(plan.date).slice(0, 5)}</b><span>{formatDisplayDateFromKey(plan.date).slice(6)}</span></time><div><strong>{plan.title}</strong><small>{plan.type} · {plan.channel}</small></div><StatusPill>{planItemTypeLabel(plan)}</StatusPill></article>) : <p className="settings-copy">No upcoming plans yet. Add one from Campaign Planner.</p>}</div>
      </section>
    </div>
  )
}

const bruttiCopyBank = {
  bm: {
    'Brand Awareness': [
      'Nah, setiap ruang ada cerita dia sendiri bah.',
      'Kadang-kadang benda yang simple pun boleh bikin ruang rasa lebih teratur.',
      'Di BRUTTI, kami selalu mula dengan cara ruang tu betul-betul digunakan.',
      'Kalau ruang tu ada fungsi yang jelas, senang juga mau cari direction yang sesuai.',
      'Bagi kami, furniture bukan setakat kasi penuh ruang — dia kena ada tujuan.',
      'Ada ruang yang perlukan statement, ada juga yang cuma perlukan sesuatu yang practical.',
    ],
    'Product Highlight': [
      'Kalau sedang cari furniture untuk kegunaan harian, boleh tinguk yang ni dulu.',
      'Kali ni kami mau kasi spotlight sikit sama satu lagi hasil BRUTTI.',
      'Ada produk yang terus tarik mata, ada juga yang menang sebab fungsi dia.',
      'Yang ni sesuai masuk dalam radar kalau kamu suka benda yang kemas dan practical.',
      'Satu lagi pilihan untuk kamu yang sedang susun ruang ikut keperluan sebenar.',
      'Sebelum pilih, paling penting tengok dulu fungsi yang kamu perlukan dari ruang tu.',
    ],
    Educational: [
      'Kamu pernah fikir ka apa yang selalu bikin satu ruang nampak cepat semak?',
      'Tip kali ni simple ja, tapi boleh membantu masa kamu plan ruang.',
      'Sebelum pilih furniture, cuba tengok dulu rutin yang berlaku dalam ruang tu.',
      'Kalau mau ruang lebih senang digunakan, mula dengan fungsi dulu.',
      'Benda kecil dalam perancangan ruang kadang-kadang bagi beza yang besar.',
      'Tidak semestinya kena ubah semua — kadang satu keputusan yang tepat sudah cukup membantu.',
    ],
    'Behind the Scenes': [
      'Nah, kali ni masuk belakang tabir sikit bersama team BRUTTI.',
      'Sebelum nampak hasil siap, memang ada beberapa proses yang kena jalan satu-satu.',
      'Dari direction awal sampai finishing, setiap step ada kerja dia sendiri.',
      'Yang nampak simple bila siap tu selalunya ada banyak detail di belakang dia.',
      'Kali ni kami share sikit proses yang biasanya kamu tidak nampak di depan.',
      'Bikin sampai jadi memang perlukan tangan, masa dan perhatian pada detail.',
    ],
    'Customer Story': [
      'Setiap customer datang dengan ruang dan keperluan yang lain-lain.',
      'Bila customer sudah cerita apa yang dia perlukan, barula direction tu mula nampak.',
      'Yang paling menarik bila idea asal customer pelan-pelan jadi sesuatu yang boleh digunakan.',
      'Tidak semua ruang perlukan jawapan yang sama — sebab tu cerita customer penting.',
      'Kadang satu request yang simple boleh jadi permulaan kepada design yang sangat personal.',
      'Kami suka bila hasil akhir tu bukan saja nampak cantik, tapi betul-betul menjawab kegunaan customer.',
    ],
    Promotion: [
      'Kalau yang ni memang sudah masuk dalam list kamu, boleh semak detail yang team bagi dulu.',
      'Ada offer yang menarik perhatian, tapi pastikan dulu semua syarat dia jelas sebelum confirm.',
      'Kalau sedang tunggu masa yang sesuai, ini boleh jadi salah satu benda untuk kamu pertimbangkan.',
      'Sebelum decide, tengok dulu sama ada offer ni memang sesuai dengan keperluan kamu.',
      'Promo memang siok, tapi info yang tepat lagi penting sebelum buat keputusan.',
      'Kalau ada detail yang kurang jelas, tanya team dulu supaya senang mau decide.',
    ],
  },
  en: {
    'Brand Awareness': [
      'Every space has its own purpose and its own story.',
      'A practical space often starts with a few thoughtful choices.',
      'At BRUTTI, we start by understanding how the space will actually be used.',
      'Furniture works best when it supports the purpose of the space.',
      'A well-considered piece should do more than simply fill an empty area.',
      'Some spaces need a statement; others simply need something that works well every day.',
    ],
    'Product Highlight': [
      'If you are planning a practical space, this piece may be worth a closer look.',
      'Here is another BRUTTI piece we are putting in the spotlight.',
      'Some products stand out visually, while others earn their place through function.',
      'Keep this option in mind if you value a clean and practical setup.',
      'This is one more option to consider when planning around your actual needs.',
      'Before choosing a piece, start with what the space genuinely needs to do.',
    ],
    Educational: [
      'A useful space usually begins with a clear understanding of how it is used.',
      'Here is a simple planning tip that can make everyday use easier.',
      'Before choosing furniture, look at the routines that happen in the space.',
      'If you want a space to work better, start with function before appearance.',
      'Small planning decisions can make a meaningful difference to everyday use.',
      'You do not always need to change everything; one thoughtful choice can already help.',
    ],
    'Behind the Scenes': [
      'Here is a closer look at what happens behind the finished BRUTTI piece.',
      'Before the final result, the team works through several stages one by one.',
      'From the first direction to finishing, every stage has a purpose.',
      'What looks simple when finished can involve plenty of careful work behind the scenes.',
      'This time, we are sharing a part of the process customers do not always see.',
      'Turning an idea into a finished piece takes time, hands-on work and attention to detail.',
    ],
    'Customer Story': [
      'Every customer brings a different space and a different need.',
      'Once the customer explains what the space needs to do, the direction becomes clearer.',
      'It is always meaningful to see a customer’s first idea turn into something they can use.',
      'Different spaces need different answers, which is why the customer story matters.',
      'A simple request can sometimes become the starting point for a very personal design.',
      'The best result is not only visually considered; it should also support how the customer uses the space.',
    ],
    Promotion: [
      'If this has already been on your list, check the verified offer details first.',
      'An offer can be useful, but the terms should always be clear before you confirm.',
      'If you have been waiting for the right time, this may be worth considering.',
      'Before deciding, check whether the offer genuinely matches what you need.',
      'A promotion is useful only when the verified details make sense for you.',
      'If anything is unclear, check with the team before making a decision.',
    ],
  },
}

const bruttiCtas = {
  bm: [
    'Kalau mau tahu detail yang sudah disahkan, roger ja team BRUTTI.',
    'Ada soalan pasal yang ni? Mesej ja kami, nanti team bantu check.',
    'Kamu rasa yang ni sesuai dengan ruang kamu? Kasi tau kami di komen.',
    'Kalau mau bincang pilihan yang sesuai, boleh terus hubungi team BRUTTI.',
    'Simpan dulu post ni kalau kamu masih dalam fasa survey.',
    'Mau semak detail sebelum decide? Tanya ja team kami dulu.',
  ],
  en: [
    'Contact BRUTTI for verified product information before deciding.',
    'Message the BRUTTI team if you would like to check the available details.',
    'Would this work in your space? Share your thoughts with us.',
    'Speak with BRUTTI if you want to discuss an option suited to your needs.',
    'Save this post if you are still comparing ideas for your space.',
    'Check the verified details with our team before making your decision.',
  ],
}

const rewriteModeOpeners = {
  engaging: {
    bm: ['Kamu pernah nampak benda macam ni ka?', 'Kalau satu benda boleh kasi ruang lebih senang digunakan, kamu pilih ka?', 'Cuba tengok yang ni dulu — mungkin ada fungsi yang kamu sedang cari.'],
    en: ['Have you seen something like this before?', 'What would make this space easier for you to use every day?', 'Take a closer look — this may have a function you have been looking for.'],
  },
  casual: {
    bm: ['Nah, kali ni kami mau share benda yang simple tapi berguna.', 'Yang ni santai ja — satu idea untuk kamu yang sedang susun ruang.', 'Kali ni kita tinguk satu benda yang practical dulu.'],
    en: ['Here is something simple and useful we wanted to share.', 'Keeping this one simple — an idea for anyone planning a practical space.', 'This time, we are looking at one practical option.'],
  },
  professional: {
    bm: ['Kalau kamu sedang menilai pilihan yang practical dan kemas, yang ni boleh dipertimbangkan.', 'Untuk perancangan ruang yang lebih teratur, fungsi dan keperluan sebenar perlu jalan sekali.', 'Pilihan yang baik bermula dengan fungsi yang jelas dan maklumat yang sudah disahkan.'],
    en: ['If you are considering a practical and tidy option, this may be worth reviewing.', 'A well-planned space starts with a clear function and verified information.', 'A considered choice begins with understanding the real requirement of the space.'],
  },
}

function stableIndex(value, length) {
  if (!length) return 0
  let hash = 0
  for (let i = 0; i < value.length; i += 1) hash = ((hash << 5) - hash + value.charCodeAt(i)) | 0
  return Math.abs(hash) % length
}

function sentenceCase(value) {
  const cleaned = value.trim().replace(/\s+([,.!?])/g, '$1')
  if (!cleaned) return ''
  const cased = cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
  return /[.!?]$/.test(cased) ? cased : `${cased}.`
}

function polishDirectionText(value, language) {
  const original = value.trim().replace(/\s+/g, ' ')
  if (!original) return ''
  if (language === 'English') return sentenceCase(original)

  let polished = original
    .replace(/\bdiluar\b/gi, 'di luar')
    .replace(/\bdidalam\b/gi, 'di dalam')
    .replace(/\bkemana-mana\b/gi, 'ke mana-mana')
    .replace(/\bkena lagi\b/gi, 'lagi-lagi kalau')
    .replace(/\bbarang2\b/gi, 'barang-barang')

  const portable = /(?:senang|mudah) dibawa ke mana-mana/i.test(polished)
  const foldable = /foldable|boleh dilipat/i.test(polished)
  const storage = /(?:senang|mudah).{0,16}(?:mau|mahu)?\s*disimpan|senang.{0,10}simpan|penyimpanan/i.test(polished)
  const event = /event|acara/i.test(polished)
  const outdoor = /di luar/i.test(polished)
  const kiosk = /\bkiosk\b/i.test(polished)
  if (portable && foldable) {
    const subject = kiosk ? 'Kiosk ni' : 'Produk ni'
    const eventUse = event ? `, lagi-lagi kalau ada event${outdoor ? ' di luar' : ''}` : ''
    const storageLine = storage || foldable ? 'Foldable pula tu, jadi senang ja mau simpan.' : ''
    return `${subject} memang senang dibawa ke mana-mana${eventUse}. ${storageLine}`.trim()
  }

  polished = polished
    .replace(/\s+(lagi-lagi kalau)\s+/i, ', $1 ')
    .replace(/\s+sebab\s+/i, '. Sebab ')
  return polished.split(/(?<=[.!?])\s+/).map(sentenceCase).join(' ')
}

function splitVerifiedFacts(value, language) {
  const polished = polishDirectionText(value, language)
  return polished
    .replace(/[.!?]+$/g, '')
    .split(/\s*(?:,|;|&|\bdan\b|\band\b)\s*/i)
    .map((fact) => fact.trim())
    .filter(Boolean)
}

function expandFactLine(fact, language) {
  if (language === 'en') return sentenceCase(fact)
  const lower = fact.toLowerCase()
  if (/foldable|boleh dilipat/.test(lower)) return 'Foldable pula tu, jadi senang ja mau lipat dan simpan.'
  if (/senang dibawa|mudah dibawa/.test(lower)) return 'Mau bawa dari satu tempat ke tempat lain pun senang.'
  if (/banyak (?:jenis |pilihan )?warna|pelbagai warna/.test(lower)) return 'Pilihan warna pun banyak, boleh pilih mana yang paling ngam dengan style kamu.'
  return sentenceCase(fact)
}

const bruttiSupportLines = {
  bm: {
    'Brand Awareness': ['Kami share supaya kamurang boleh kenal cara BRUTTI fikir pasal ruang dengan lebih dekat.', 'Bagi kami, direction yang baik mesti datang dari keperluan sebenar.', 'Tidak perlu terlalu complicated kalau fungsi dia sudah jelas.', 'Setiap ruang boleh ada jawapan yang berbeza.', 'Yang penting bukan ikut trend semata-mata, tapi sesuai dengan orang yang guna ruang tu.', 'Kalau fungsi dan susunan sudah kena, barula keseluruhan ruang rasa lebih masuk akal.'],
    'Product Highlight': ['Kalau kamu suka benda yang practical, yang ni boleh masuk dalam list untuk dibandingkan.', 'Tengok fungsi dia dulu, kemudian baru nilai sama ada sesuai dengan ruang kamu.', 'Pilihan yang sesuai bergantung pada ruang, kegunaan dan detail yang sudah disahkan.', 'Benda yang berguna setiap hari selalunya menang pada fungsi.', 'Tidak semestinya satu pilihan sesuai untuk semua ruang.', 'Kalau detail dia match dengan apa yang kamu perlukan, barula senang mau proceed.'],
    Educational: ['Simple ja, tapi benda macam ni memang berguna masa planning.', 'Boleh simpan tip ni untuk rujukan bila kamu susun ruang nanti.', 'Cuba apply ikut keadaan ruang sendiri, bukan ikut satu formula saja.', 'Fungsi harian biasanya bagi clue paling jelas untuk pilih susunan yang sesuai.', 'Sebelum beli atau buat keputusan, ukur dan semak keperluan dulu.', 'Planning awal boleh kurangkan banyak trial and error kemudian.'],
    'Behind the Scenes': ['Satu-satu team kasi jalan sampai semua detail cukup untuk next step.', 'Setiap proses ada checking dia sendiri sebelum hasil tu bergerak ke peringkat seterusnya.', 'Ada bahagian yang cepat, ada juga yang memang perlukan masa dan ketelitian.', 'Banyak keputusan kecil berlaku sebelum sesuatu piece nampak siap.', 'Proses ni juga yang bantu team pastikan hasil ikut direction asal.', 'Kami share belakang tabir supaya kamu nampak cerita di sebalik hasil akhir.'],
    'Customer Story': ['Setiap customer memang ada cara guna ruang yang berbeza.', 'Dari cerita customer tu barula team boleh susun direction dengan lebih tepat.', 'Keperluan sebenar customer tetap jadi rujukan utama sepanjang proses.', 'Kadang-kadang solution yang paling sesuai datang dari detail kecil yang customer share.', 'Sebab tu kami suka faham rutin dan fungsi ruang dulu.', 'Bila hasil akhir boleh digunakan dengan selesa, itu yang paling penting.'],
    Promotion: ['Kalau sesuai dengan apa yang kamu cari, boleh simpan dalam list dulu.', 'Semak detail yang team bagi sebelum confirm ya.', 'Tidak payah malu mau tanya kalau ada benda yang kurang jelas.', 'Pastikan harga, tempoh dan syarat offer memang yang terkini sebelum proceed.', 'Offer yang sesuai tetap bergantung pada apa yang kamu perlukan.', 'Boleh bandingkan dulu sebelum buat keputusan terakhir.'],
  },
  en: {
    'Brand Awareness': ['We are sharing this so you can get to know how BRUTTI thinks about purposeful spaces.', 'A useful direction should always begin with a real need.', 'It does not need to be complicated when the function is clear.', 'Different spaces can require very different answers.', 'The goal is not simply to follow a trend, but to support the people using the space.', 'When function and arrangement work together, the whole space becomes easier to understand.'],
    'Product Highlight': ['If practical pieces are your thing, keep this one on the comparison list.', 'Start with its function, then decide whether it suits your space.', 'The right choice depends on the space, its use and the verified details.', 'Pieces used every day often earn their place through function.', 'One option will not necessarily suit every space.', 'If the verified details match what you need, the next decision becomes easier.'],
    Educational: ['It is a simple point, but it can be useful during planning.', 'Save this tip for the next time you organise a space.', 'Adapt the idea to your own space rather than following one fixed formula.', 'Daily routines usually give the clearest clue about the right setup.', 'Measure and confirm the real need before making a purchase or design decision.', 'A little planning early on can reduce trial and error later.'],
    'Behind the Scenes': ['The team works through each detail before moving to the next stage.', 'Every stage has its own checks before the piece moves forward.', 'Some steps are quick, while others need time and close attention.', 'Many small decisions happen before a piece looks finished.', 'The process helps the team stay aligned with the original direction.', 'We share the process so you can see the story behind the final result.'],
    'Customer Story': ['Every customer uses their space differently.', 'The customer’s story helps the team shape a more relevant direction.', 'The real customer need remains the reference point throughout the process.', 'Sometimes the most suitable solution comes from one small detail the customer shares.', 'That is why understanding routines and function comes first.', 'When the final result supports everyday use comfortably, that is what matters.'],
    Promotion: ['Keep it on your list if it matches what you are looking for.', 'Check the verified details before confirming.', 'Ask the team if anything is unclear.', 'Make sure the latest price, period and offer terms are confirmed before proceeding.', 'The value of an offer still depends on what you genuinely need.', 'Compare the options before making your final decision.'],
  },
}

const bruttiGeneralLines = {
  bm: ['Kami kasi susun info supaya senang kamurang baca satu-satu.', 'Yang penting, fakta kena jelas dan maksud asal jangan lari.', 'Kalau ada detail yang belum confirm, lebih baik check dulu dengan team.', 'Tidak semua post perlu bunyi sama — ikut cerita dan tujuan content tu.', 'Kami cuba kasi ayat rasa natural, bukan terlalu menjual.', 'Biar santai, tapi info penting masih senang nampak.'],
  en: ['We keep the information structured so it is easy to follow.', 'The facts should stay clear without changing the original meaning.', 'If a detail is not confirmed, check with the team before using it.', 'Not every post needs the same rhythm; the story and objective should lead the wording.', 'The copy should feel natural rather than overly promotional.', 'Keep the tone easy to read while making the important details visible.'],
}

function buildSmartDraft(form, mode = 'balanced', variation = 0) {
  const product = form.product === 'General / No Product' ? '' : form.product
  const languageKey = form.language === 'English' ? 'en' : 'bm'
  const seedText = `${form.title}|${form.product}|${form.type}|${form.brief}|${mode}`
  const seed = stableIndex(seedText, 997)
  const variationOffset = Math.abs(variation) * 17
  const selectOpener = (language) => {
    const standard = bruttiCopyBank[language][form.type] || bruttiCopyBank[language]['Brand Awareness']
    if (rewriteModeOpeners[mode]) {
      const pool = rewriteModeOpeners[mode][language]
      return pool[(seed + variationOffset) % pool.length]
    }
    const shift = mode === 'hook' ? 5 : 0
    return standard[(seed + variationOffset + shift) % standard.length]
  }
  const selectCta = (language) => {
    const pool = bruttiCtas[language]
    const shift = mode === 'cta' ? 3 : 0
    return pool[(seed + variationOffset + shift) % pool.length]
  }
  const productLines = {
    bm: product ? [`Untuk kali ni, kami kasi spotlight sikit sama ${product}.`, `Nama dia ${product}, dan kali ni kita fokus pada fungsi yang sudah disahkan.`, `${product} masuk dalam pilihan kali ni berdasarkan detail yang team sudah confirm.`] : [],
    en: product ? [`This time, the focus is ${product}.`, `${product} is the product we are looking at in this post.`, `For this post, we are focusing on the verified details for ${product}.`] : [],
  }
  const conciseRequest = form.length === 'short' || /(?:\b4\s*baris\b|\bempat\s*baris\b|pendek|ringkas|short caption)/i.test(form.brief)
    || (form.brief.trim().length > 0 && form.brief.trim().length <= 180 && !/panjang|detail|long caption/i.test(form.brief))
  const buildLanguage = (language, targetMin = 9, maxLines = 13) => {
    const pieces = [selectOpener(language)]
    const productPool = productLines[language]
    if (productPool.length && mode !== 'shorten' && form.type === 'Product Highlight') pieces.push(productPool[(seed + variationOffset) % productPool.length])
    const cleanBrief = form.brief
      .replace(/CONTENT DIRECTION:\s*/gi, '')
      .replace(/OBJECTIVE:\s*[^\n]+/gi, '')
      .replace(/SOURCE PERFORMANCE:\s*[^\n]+/gi, '')
      .replace(/FORMAT:\s*[^\n]+/gi, '')
      .replace(/SOURCE CAPTION \([^)]*\):\s*/gi, '')
      .replace(/VOICE LOCK:\s*[^\n]+/gi, '')
    const facts = splitVerifiedFacts(cleanBrief, language === 'en' ? 'English' : form.language).map((fact) => expandFactLine(fact, language))
    if (conciseRequest) {
      const subject = (form.product && form.product !== 'General / No Product' ? form.product : form.title)
        .replace(/^(behind the scene|behind the scenes|product highlight)\s*/i, '')
        .split(/[–—-]/)[0].trim() || 'Yang ni'
      const factLine = facts.slice(0, 2).join(', ').replace(/\s+,/g, ',').replace(/\.$/, '')
      if (language === 'en') return [
        `${subject} is simple, but it can do a lot.`,
        factLine ? `${sentenceCase(factLine)}.` : 'Use it according to what your space needs.',
        'It can work as part of the room too, if you want something more decorative.',
        'A practical piece that still feels easy on the eyes.',
      ].slice(0, maxLines).join('\n')
      return [
        `${subject} ni simple, tapi banyak guna dia.`,
        factLine ? `${sentenceCase(factLine)}.` : 'Boleh guna ikut keperluan ruang kamu.',
        'Kalau mau jadikan decoration pun ngam juga masuk ruang.',
        'Satu piece yang praktikal, tapi tetap sedap mata memandang.',
      ].slice(0, maxLines).join('\n')
    }
    pieces.push(...facts)
    const support = bruttiSupportLines[language][form.type] || bruttiSupportLines[language]['Brand Awareness']
    const general = bruttiGeneralLines[language]
    const supportPool = [...support, ...general]
    let cursor = (seed + variationOffset) % supportPool.length
    let attempts = 0
    while (pieces.filter(Boolean).length < Math.max(1, targetMin - 1) && attempts < supportPool.length * 2) {
      const line = supportPool[cursor % supportPool.length]
      if (!pieces.includes(line)) pieces.push(line)
      cursor += 5
      attempts += 1
    }
    const body = pieces.filter(Boolean).slice(0, Math.max(1, maxLines - 1))
    return [...body, selectCta(language)].slice(0, maxLines).join('\n')
  }
  const bilingualMode = form.language === 'BM + English'
  const singleTarget = mode === 'shorten' || conciseRequest ? (conciseRequest ? 4 : 7) : 9
  const singleMaxLines = conciseRequest ? 5 : 13
  const bm = buildLanguage('bm', bilingualMode ? 6 : singleTarget, bilingualMode ? 6 : singleMaxLines)
  const en = buildLanguage('en', bilingualMode ? 6 : singleTarget, bilingualMode ? 6 : singleMaxLines)
  const bilingual = `${bm}\n\n${en}`
  const draft = languageKey === 'en' ? en : form.language === 'BM + English' ? bilingual : bm
  const addHashtags = form.includeHashtags || mode === 'hashtags'
  const hashtagSets = [
    '#BRUTTI #ProudlySabahan #BikinSampaiJadi',
    '#BRUTTI #PurposefullyCrafted #FurnitureSabah',
    '#BRUTTI #ProudlySabahan #CustomFurnitureSabah',
    '#BRUTTI #BikinSampaiJadi #SabahBrand',
    '#BRUTTI #PurposefulSpaces #ProudlySabahan',
    '#BRUTTI #FurnitureSabah #MadeInSabah',
  ]
  const hashtags = hashtagSets[(seed + variationOffset + (mode === 'hashtags' ? 2 : 0)) % hashtagSets.length]
  return `${draft}${addHashtags ? `\n\n${hashtags}` : ''}`
}

function getRuleChecks(copy, verifiedFacts, length = 'full') {
  const text = copy.toLowerCase()
  const facts = verifiedFacts.toLowerCase()
  const claimTerms = ['rm', '%', 'discount', 'diskaun', 'free delivery', 'penghantaran percuma', 'reach', 'views', 'followers', 'sold', 'stok terhad', 'limited stock', 'no. 1', 'terbaik']
  const unsupported = claimTerms.some((term) => text.includes(term) && !facts.includes(term))
  const contentLines = copy.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'))
  const hashtags = copy.match(/#[\p{L}\p{N}_]+/gu) || []
  const hypeTerms = ['game changer', 'revolusi', 'sempurna untuk semua', 'pasti puas hati', 'luar biasa']
  const hypeFree = !hypeTerms.some((term) => text.includes(term)) && (copy.match(/!/g) || []).length <= 2
  const fillerTerms = ['ngam', 'simple', 'bah']
  const repetitionControlled = fillerTerms.every((term) => (text.match(new RegExp(`\\b${term}\\b`, 'g')) || []).length <= 3)
  return [
    { label:'Verified facts supplied', pass:Boolean(verifiedFacts.trim()) },
    { label:'Brutti Facebook style aligned', pass:hypeFree },
    { label:'Repetition controlled', pass:repetitionControlled },
    { label:length === 'short' ? 'Caption length (4–5 lines)' : 'Caption length (7–13 lines)', pass:length === 'short' ? contentLines.length >= 4 && contentLines.length <= 5 : contentLines.length >= 7 && contentLines.length <= 13 },
    { label:'Natural Brutti CTA', pass:/hubungi|contact|mesej|message|bincang|speak with|whatsapp|roger|kasi tau|komen|share|simpan/i.test(copy) },
    { label:'Hashtags controlled (maximum 5)', pass:hashtags.length <= 5 },
    { label:'No unsupported price, promotion or KPI', pass:!unsupported },
    { label:'Human approval still required', pass:false, review:true },
  ]
}

function GeneratorForm({ form, setForm, onGenerate, output, onOutputChange, saveDraft, workspaceActive, toast, productOptions }) {
  const [rewriteMode, setRewriteMode] = useState('balanced')
  const [variation, setVariation] = useState(0)
  const [originalBrief, setOriginalBrief] = useState('')
  const styleProfile = readBruttiSoulStyleProfile()
  const update = (field) => (event) => setForm((current) => ({ ...current, [field]: event.target.value }))
  const checks = getRuleChecks(output, form.brief, form.length)
  const rewrite = (mode, nextVariation = variation) => {
    setRewriteMode(mode)
    setVariation(nextVariation)
    onOutputChange(buildSmartDraft(form, mode, nextVariation))
    const labels = { balanced:'New Brutti variation', engaging:'More engaging', casual:'More casual', professional:'More professional', shorten:'Shorter caption', hook:'New opening hook', cta:'New CTA', hashtags:'Updated hashtags' }
    toast(`${labels[mode]} applied without an external AI platform.`)
  }
  const polishBrief = () => {
    if (!form.brief.trim()) { toast('Write your product facts or rough direction first.'); return }
    const polished = polishDirectionText(form.brief, form.language)
    if (polished === form.brief.trim()) { toast('The wording is already tidy. You can continue generating the caption.'); return }
    setOriginalBrief(form.brief)
    setForm((current) => ({ ...current, brief:polished }))
    toast('Wording polished in Brutti style. Check that the meaning is still accurate before generating.')
  }
  return (
    <div className={`generator-layout ${output ? 'has-output' : ''}`}>
      <form className="generator-form" onSubmit={(event) => { event.preventDefault(); onGenerate() }}>
        <div className="form-section-head"><span>01</span><div><strong>Content direction</strong><p>Only use facts you can verify.</p></div></div>
        <label>Content title<input required value={form.title} onChange={update('title')} placeholder="e.g. KAANAGAN product highlight"/></label>
        <label>Caption focus<select value={form.type} onChange={update('type')}><option value="Behind the Scenes">Storytelling / Behind the Scenes</option><option value="Product Highlight">Product Highlight</option><option value="Promotion">Promotional</option><option value="Customer Story">Customer Feedback</option></select></label>
        <p className="field-help system-copy-hidden">Brutti Sabahan Casual ialah gaya asas. Pilihan ini hanya menentukan fokus cerita.</p>
        <div className="style-library-status system-copy-hidden" role="status"><span className="status-dot"/><span>{styleLibraryLabel(styleProfile)}{styleProfile.count ? '. Generator guna corak ayat, panjang dan rasa bahasa sebagai rujukan.' : '. Sync Meta Insights di Analytics untuk tambah contoh caption sebenar.'}</span></div>
        <label>Product<select value={form.product} onChange={update('product')}><option>General / No Product</option>{productOptions.map((product) => <option key={product.id || product.name} value={product.name}>{product.name}</option>)}</select></label>
        <label>Verified facts + caption direction<textarea required rows="5" value={form.brief} onChange={update('brief')} placeholder="Masukkan fakta disahkan dan arahan gaya caption di sini."/></label>
        <div className="direction-rules system-copy-hidden"><strong>Content Direction akan:</strong><span>Jangan salin ayat asal 100%.</span><span>Kekalkan nama, ukuran, jumlah dan fungsi.</span><span>Susun semula ayat ikut gaya Brutti Soul.</span></div>
        <label>Caption length<select value={form.length || 'short'} onChange={update('length')}><option value="short">4–5 baris</option><option value="full">Caption penuh</option></select></label>
        <div>{form.assetName ? <div className="selected-asset"><Icon name="image"/><span><strong>Selected visual</strong><small>{form.assetName}</small></span><button type="button" onClick={() => setForm((current) => ({...current, driveFileId:'', assetName:'', driveLink:''}))}>Remove</button></div> : null}<div className="brief-polish-row"><button type="button" onClick={polishBrief}><Icon name="sparkles" size={14}/>Asah ayat ikut gaya Brutti</button>{originalBrief ? <button type="button" className="undo" onClick={() => { setForm((current) => ({...current, brief:originalBrief})); setOriginalBrief(''); toast('Original wording restored.') }}>Undo</button> : null}<span>Susunan ayat dikemas, gaya Sabah dan maksud asal dikekalkan.</span></div>
          <label className="checkbox-row"><input type="checkbox" checked={form.includeHashtags} onChange={(event) => setForm((current) => ({ ...current, includeHashtags: event.target.checked }))}/><span>Include relevant hashtags</span></label></div>
        <button className="button primary wide" type="submit"><Icon name="sparkles"/>Generate free structured draft</button>
      </form>

      <div className={`generator-output ${output ? 'has-output' : ''}`} style={output ? undefined : { display: 'none' }}>
        <div className="output-toolbar"><div><span className="eyebrow">FREE ASSIST OUTPUT</span><strong>{output ? form.title : 'Your structured draft will appear here'}</strong></div>{output ? <StatusPill>Human Review Required</StatusPill> : <StatusPill>Free Mode Ready</StatusPill>}</div>
        {output ? <><label className="output-editor-label">Editable Facebook caption · {form.length === 'full' ? '7–13' : '4–5'} content lines<textarea value={output} onChange={(event) => onOutputChange(event.target.value)} rows="18"/></label><section className="smart-rewrite-panel"><div className="smart-rewrite-head"><div><span className="eyebrow">FREE SMART REWRITE</span><strong>Asah caption ikut suara Brutti</strong></div><span>Brutti Sabahan Casual · No API</span></div><div className="rewrite-actions"><button className={rewriteMode === 'engaging' ? 'active' : ''} onClick={() => rewrite('engaging')}>More engaging</button><button className={rewriteMode === 'casual' ? 'active' : ''} onClick={() => rewrite('casual')}>More casual</button><button className={rewriteMode === 'professional' ? 'active' : ''} onClick={() => rewrite('professional')}>More professional</button><button className={rewriteMode === 'shorten' ? 'active' : ''} onClick={() => rewrite('shorten')}>Shorter lines</button><button className={rewriteMode === 'hook' ? 'active' : ''} onClick={() => rewrite('hook')}>New hook</button><button className={rewriteMode === 'cta' ? 'active' : ''} onClick={() => rewrite('cta')}>New CTA</button><button className={rewriteMode === 'hashtags' ? 'active' : ''} onClick={() => rewrite('hashtags')}>Refresh hashtags</button></div><div className="variation-row"><span>Brutti Sabahan variations</span><button onClick={() => rewrite('balanced', (variation + 1) % 3)}>Regenerate</button>{[0,1,2].map((index) => <button className={rewriteMode === 'balanced' && variation === index ? 'active' : ''} key={index} onClick={() => rewrite('balanced', index)}>Version {index + 1}</button>)}</div></section><div className="output-actions assist-actions"><button className="button secondary" onClick={() => navigator.clipboard?.writeText(output)}>Copy caption</button><button className="button primary" onClick={saveDraft}>Save as draft</button></div><div className="ai-checks system-copy-hidden">{checks.map((check) => <span className={check.pass ? 'pass' : check.review ? 'review' : 'flag'} key={check.label}><Icon name={check.pass ? 'check' : 'alert'}/>{check.label}</span>)}</div><p className="save-location system-copy-hidden">{workspaceActive ? 'Saving writes this draft to the BRUTTI Google Sheet.' : 'Saving keeps this draft in the current browser until Google is connected.'}</p></> : <div className="empty-output"><div className="sparkle-ring"><Icon name="sparkles" size={28}/></div><h3>Free Smart Rewrite is ready.</h3><p>Add verified facts to generate a 7–13-line BRUTTI Facebook caption, then refine its hook, tone, CTA and hashtags without leaving this website.</p></div>}
      </div>
    </div>
  )
}

// Hidden for now (Michelle, Oct 2026). Set to true to bring the Free Assist and Content Library tabs back.
const SHOW_LEGACY_STUDIO_TABS = false

function ContentStudio({ content, deleteContent, generator, setGenerator, output, setOutput, generate, saveDraft, openContent, workspaceActive, toast, productOptions }) {
  const [tab, setTab] = useState('caption')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('All')
  const visible = content.filter((item) => (filter === 'All' || item.stage === filter) && `${item.title} ${item.product}`.toLowerCase().includes(query.toLowerCase()))
  return (
    <div className="page content-studio-page">
      <PageHeader eyebrow={SHOW_STUDIO_EYEBROW ? 'FREE CONTENT ASSIST' : undefined} title="Content Studio" description="Write a Bahasa Malaysia caption for Facebook and Instagram from a product or a topic. No paid AI, and empty fields are not invented." />
      {SHOW_STUDIO_TAB_BAR ? <div className="tab-bar"><button className={`bm-caption-tab ${tab === 'caption' ? 'active' : ''}`} onClick={() => setTab('caption')}><Icon name="sparkles"/>Caption generator</button>{SHOW_LEGACY_STUDIO_TABS ? <><button className={tab === 'generator' ? 'active' : ''} onClick={() => setTab('generator')}><Icon name="sparkles"/>Free Assist</button><button className={tab === 'library' ? 'active' : ''} onClick={() => setTab('library')}><Icon name="file"/>Content Library <em>{content.length}</em></button></> : null}</div> : null}
      {tab === 'caption' || !SHOW_LEGACY_STUDIO_TABS ? <BmCaptionStudio productOptions={productOptions} toast={toast} /> : tab === 'generator' ? <GeneratorForm form={generator} setForm={setGenerator} onGenerate={generate} output={output} onOutputChange={setOutput} saveDraft={saveDraft} workspaceActive={workspaceActive} toast={toast} productOptions={productOptions}/> : (
        <section className="panel content-library">
          <div className="library-toolbar"><SearchField icon={<Icon name="search"/>} value={query} onChange={setQuery} placeholder="Search content or product…" aria-label="Search content or product"/><select value={filter} onChange={(event) => setFilter(event.target.value)}><option>All</option>{[...pipelineStages, 'Rejected'].map((stage) => <option key={stage}>{stage}</option>)}</select></div>
          <div className="content-table-wrap"><table className="content-table"><thead><tr><th>Content</th><th>Type</th><th>Rule check</th><th>Stage</th><th>Updated</th><th/></tr></thead><tbody>{visible.map((item) => <tr key={item.id}><td><span className="content-channel">f</span><div><strong>{item.title}</strong><small>{item.product}</small></div></td><td>{item.type}</td><td><StatusPill>{item.aiReview}</StatusPill></td><td><StatusPill>{item.stage}</StatusPill></td><td>{formatDisplayDateTime(item.updatedAt)}</td><td><div className="row-actions"><button onClick={() => openContent(item)} aria-label={`Edit ${item.title}`}><Icon name="edit"/></button><button onClick={() => deleteContent(item.id)} aria-label={`Delete ${item.title}`}><Icon name="trash"/></button></div></td></tr>)}</tbody></table></div>
          {!visible.length ? <div className="empty-list">No content matches this search.</div> : null}
        </section>
      )}
    </div>
  )
}

// Success toasts after saving or deleting a planner note are hidden (Michelle, 26 Nov). Error toasts always show. Set true to bring them back.
const SHOW_PLANNER_SAVE_TOAST = false
// Old month grid is kept (hidden, not deleted). Set to true to bring it back instead of the modern calendar.
const SHOW_CLASSIC_MONTH_GRID = false
// Eyebrow above the Calendar Planner page title. Hidden (Michelle, 26 Nov 2026) so the h1 matches Marketing Dashboard. Set true to show it again.
const SHOW_PLANNER_HEADER_EYEBROW = false
// Today button on the planner month nav. Hidden for now (Michelle, 26 Nov 2026). Set true to show it again.
const SHOW_PLANNER_TODAY_BUTTON = false
const MONTH_CELL_LIMIT = 3
const MONTH_WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

function CampaignPlanner({ plans, openPlan, newPlan, deletePlan, savePlan, openPlanId, onOpenPlanHandled }) {
  const [monthAnchor, setMonthAnchor] = useState(() => startOfMonth(new Date()))
  const [expandedDay, setExpandedDay] = useState('')
  const [requestedPlanId, setRequestedPlanId] = useState(null)
  const today = localDateKey()
  useEffect(() => {
    if (openPlanId == null || openPlanId === '') return
    const plan = plans.find((item) => String(item.id) === String(openPlanId))
    if (plan?.date) setMonthAnchor(startOfMonth(dateFromKey(plan.date)))
    setRequestedPlanId(openPlanId)
    onOpenPlanHandled?.()
  }, [openPlanId, plans, onOpenPlanHandled])
  const monthDays = monthGridKeys(monthAnchor)
  const monthPrefix = localDateKey(monthAnchor).slice(0, 7)
  const plansByDate = plans.reduce((map, plan) => { (map[plan.date] = map[plan.date] || []).push(plan); return map }, {})
  const moveMonth = (step) => setMonthAnchor((current) => addMonths(current, step))
  return (
    <div className="page planner-month-page">
      <PageHeader eyebrow={SHOW_PLANNER_HEADER_EYEBROW ? "Calendar Planner" : undefined} title="Calendar Planner" description="Calendar for marketing work: events, important posts and reminders." actions={<button className="button primary" onClick={() => newPlan(today)}><Icon name="plus"/>Add content</button>} />
      <div className="planner-summary dynamic-planner-summary"><div><PlannerMonthYearPicker monthAnchor={monthAnchor} onChange={setMonthAnchor} planYears={[...new Set(plans.map((plan) => Number(String(plan.date || '').slice(0, 4))).filter((year) => year >= 1990 && year <= 2100))]} /></div><div className={`planner-nav${SHOW_PLANNER_TODAY_BUTTON ? '' : ' is-pair'}`}><button className="button secondary small" onClick={() => moveMonth(-1)}>← Previous</button>{SHOW_PLANNER_TODAY_BUTTON ? <button className="button secondary small" onClick={() => setMonthAnchor(startOfMonth(new Date()))}>Today</button> : null}<button className="button secondary small" onClick={() => moveMonth(1)}>Next →</button></div></div>
      {!SHOW_CLASSIC_MONTH_GRID ? <PlannerMonthCalendar plans={plans} monthAnchor={monthAnchor} onSavePlan={savePlan} onDeletePlan={deletePlan} onMoreOptions={openPlan} requestedPlanId={requestedPlanId} onRequestHandled={() => setRequestedPlanId(null)}/> : null}
      {SHOW_CLASSIC_MONTH_GRID ? <section className="week-calendar month-calendar">{MONTH_WEEKDAYS.map((name) => <div className="month-weekday" key={`wd-${name}`}>{name}</div>)}{monthDays.map((date) => { const items = plansByDate[date] || []; const day = dateFromKey(date); const outside = !date.startsWith(monthPrefix); const expanded = expandedDay === date; const shown = expanded ? items : items.slice(0, MONTH_CELL_LIMIT); const extra = items.length - shown.length; return <div className={`calendar-day month-day ${date === today ? 'is-today' : ''} ${outside ? 'is-outside' : ''}`} key={date}><div className="calendar-day-head month-day-head"><strong>{day.getDate()}</strong></div><div className="calendar-items month-items">{shown.map((plan) => <button type="button" className={`calendar-item month-item ${stageClass(planItemTypeLabel(plan))}`} key={plan.id} onClick={() => openPlan(plan)} title={`${plan.title} · ${plan.type} · ${planItemTypeLabel(plan)}`}><i className="month-dot" aria-hidden="true"/><strong data-user-content>{plan.title}</strong></button>)}{extra > 0 ? <button type="button" className="month-more" onClick={() => setExpandedDay(date)}>+{extra} more</button> : null}{expanded && items.length > MONTH_CELL_LIMIT ? <button type="button" className="month-more" onClick={() => setExpandedDay('')}>Show less</button> : null}</div></div>})}</section> : null}
      <div className="planner-bottom-grid"><section className="panel campaign-section"><div className="panel-heading"><div><span className="eyebrow">SMART CAMPAIGN IDEAS</span><h3>Ready for planning</h3></div></div><div className="campaign-list">{campaignIdeas.map((idea,index) => <article key={idea.title}><span className="campaign-index">{String(index+1).padStart(2,'0')}</span><div><strong>{idea.title}</strong><p>{idea.objective}</p><small>{idea.pillar}</small></div><button className="button secondary small" onClick={() => newPlan(today, idea)}>Plan idea</button></article>)}</div></section><section className="panel plan-list-section"><div className="panel-heading"><div><span className="eyebrow">ALL PLANS</span><h3>{plans.length} total items</h3></div></div><div className="compact-plan-list">{[...plans].sort((a,b) => a.date.localeCompare(b.date)).map((plan) => <div key={plan.id}><button onClick={() => openPlan(plan)}><time>{formatDisplayDateFromKey(plan.date)}</time><span><strong>{plan.title}</strong><small>{plan.type}</small></span><StatusPill>{planItemTypeLabel(plan)}</StatusPill></button><button className="delete-plan" onClick={() => deletePlan(plan.id)} aria-label={`Delete ${plan.title}`}><Icon name="trash" size={15}/></button></div>)}</div></section></div>
    </div>
  )
}


function KolContactLine({ item }) {
  const links = KOL_CONTACT_FIELDS.filter(([field]) => /^https?:\/\//i.test(item[field] || ''))
  if (!links.length && !item.phone) return null
  return <small className="mt-kol-contacts">{links.map(([field, label]) => <a key={field} href={item[field]} target="_blank" rel="noreferrer">{label}</a>)}{item.phone ? <a href={`tel:${item.phone.replace(/[^\d+]/g, '')}`}>{item.phone}</a> : null}</small>
}

// Browsers block opening data: URLs directly in a new tab, so open those as a blob.
function openKolImage(event, url) {
  if (!/^data:/i.test(url)) return
  event.preventDefault()
  fetch(url).then((response) => response.blob()).then((blob) => window.open(URL.createObjectURL(blob), '_blank', 'noopener'))
}
function KolImageThumb({ url, alt, className }) {
  if (!url) return null
  return <a className={className} href={url} target="_blank" rel="noreferrer" onClick={(event) => openKolImage(event, url)} title="Buka gambar"><img src={url} alt={alt}/></a>
}

function MarketingTools({ workspaceActive, toast, openCampaignId, onOpenCampaignHandled }) {
  const [campaigns, setCampaigns] = useState(() => (workspaceActive ? [] : loadMarketingCampaigns()))
  const [localCount, setLocalCount] = useState(() => loadMarketingCampaigns().length)
  const [busy, setBusy] = useState(false)
  const filter = 'All'
  const [draft, setDraft] = useState(null)
  const [view, setView] = useState('campaigns')
  const [addingKol, setAddingKol] = useState(false)
  const [addingBunting, setAddingBunting] = useState(false)
  const [directoryKols, setDirectoryKols] = useState(() => visibleDirectoryKols())
  const [imageError, setImageError] = useState('')
  const [imageBusy, setImageBusy] = useState(false)
  const imageLock = useRef(false)
  const seenPhotoKeys = useRef(new Set())
  const pickImage = async (event) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (!files.length || imageLock.current) return
    const current = draft || {}
    const extras = normalizeExtraImageIds(current.extraImageIds)
    const hasPrimary = Boolean(current.imageDataUrl || current.imageUrl)
    const room = MAX_GALLERY_IMAGES - ((hasPrimary ? 1 : 0) + extras.length)
    if (room <= 0) { setImageError('You can add up to 6 images.'); return }
    const picked = files.slice(0, room)
    imageLock.current = true
    setImageBusy(true)
    try {
      let imageDataUrl = current.imageDataUrl || ''
      let imageName = current.imageName || ''
      let imageUrl = current.imageUrl || ''
      let removeImage = current.removeImage
      const nextExtras = [...extras]
      const seenSrc = new Set([imageDataUrl, imageUrl].map(normalizePhotoSrc).filter(Boolean))
      let skipped = 0
      for (const file of picked) {
        if (!file.type.startsWith('image/')) throw new Error('Pilih fail gambar (PNG, JPG, WEBP atau GIF).')
        if (file.size > UPLOAD_ORIGINAL_MAX_BYTES) throw new Error('Use an image file up to 30 MB.')
        const key = looseFileSignature(file)
        if (key && seenPhotoKeys.current.has(key)) { skipped += 1; continue }
        if (!imageDataUrl && !imageUrl) {
          const dataUrl = await shrinkKolImage(file)
          if (seenSrc.has(normalizePhotoSrc(dataUrl))) { skipped += 1; continue }
          imageDataUrl = dataUrl
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'kol'
          imageName = `${baseName}.jpg`
          removeImage = false
          seenSrc.add(normalizePhotoSrc(dataUrl))
          if (key) seenPhotoKeys.current.add(key)
        } else {
          const prepared = await prepareExtraImage(file, KOL_IMAGE_MAX_SIDE)
          if (seenSrc.has(normalizePhotoSrc(prepared.dataUrl))) { skipped += 1; continue }
          nextExtras.push(await saveGalleryImage({ blob: prepared.blob, name: prepared.name, mimeType: prepared.blob.type }))
          seenSrc.add(normalizePhotoSrc(prepared.dataUrl))
          if (key) seenPhotoKeys.current.add(key)
        }
      }
      setDraft((item) => (item ? { ...item, imageDataUrl, imageName, imageUrl, removeImage, extraImageIds: nextExtras } : item))
      setImageError(files.length > room ? 'You can add up to 6 images.' : '')
      if (skipped) toast?.(skipped === 1 ? 'Photo already added.' : 'Those photos are already added.')
    } catch (error) { setImageError(error.message || 'This image could not be used.') }
    finally { imageLock.current = false; setImageBusy(false) }
  }
  const removeKolAt = async (index) => {
    const current = draft
    if (!current) return
    const extras = normalizeExtraImageIds(current.extraImageIds)
    if (index <= 0) {
      if (extras[0]) {
        const rec = await getGalleryImage(extras[0].id)
        if (rec?.blob) {
          const dataUrl = await blobToDataUrl(rec.blob)
          await deleteGalleryImage(extras[0].id)
          setDraft((item) => (item ? { ...item, imageDataUrl: dataUrl, imageName: extras[0].name, imageUrl: '', removeImage: false, extraImageIds: extras.slice(1) } : item))
          return
        }
      }
      setDraft((item) => (item ? { ...item, imageDataUrl: '', imageName: '', imageUrl: '', removeImage: true, extraImageIds: extras } : item))
      return
    }
    const removed = extras[index - 1]
    if (removed) await deleteGalleryImage(removed.id)
    setDraft((item) => (item ? { ...item, extraImageIds: extras.filter((_, i) => i !== index - 1) } : item))
  }
  const reorderKolPhotos = async (from, to, sources) => {
    if (!draft || from === to || imageLock.current) return
    imageLock.current = true
    setImageBusy(true)
    try {
      const planned = planGalleryReorder(moveItem(sources, from, to), {
        imageDataUrl: draft.imageDataUrl,
        existingImageUrl: draft.imageUrl,
        imageName: draft.imageName,
        extraImageIds: draft.extraImageIds,
      })
      const next = await resolvePlannedReorder(planned)
      setDraft((item) => item ? {
        ...item,
        imageDataUrl: next.imageDataUrl,
        imageUrl: next.existingImageUrl,
        imageName: next.imageName,
        removeImage: false,
        extraImageIds: next.extraImageIds,
      } : item)
    } catch (error) { setImageError(error.message || 'This image could not be moved.') }
    finally { imageLock.current = false; setImageBusy(false) }
  }
  const [notesMode, setNotesMode] = useState('text')
  const openDraft = (value) => {
    const extras = normalizeExtraImageIds(value.extraImageIds)
    setImageError('')
    seenPhotoKeys.current = new Set()
    setNotesMode(value.tool === 'KOL' && (value.imageUrl || value.imageDataUrl || extras.length) ? 'image' : 'text')
    setDraft({ ...value, extraImageIds: extras })
  }
  useEffect(() => {
    if (openCampaignId == null || openCampaignId === '') return
    const campaign = campaigns.find((item) => String(item.id) === String(openCampaignId))
    if (!campaign) return
    setView('campaigns')
    setAddingKol(false)
    setAddingBunting(false)
    openDraft(campaign)
    onOpenCampaignHandled?.()
  }, [openCampaignId, campaigns, onOpenCampaignHandled])
  useEffect(() => {
    const onSync = () => {
      if (workspaceActive) return
      const list = loadMarketingCampaigns()
      setCampaigns(list)
      setLocalCount(list.length)
    }
    window.addEventListener(CAMPAIGN_SYNC_EVENT, onSync)
    return () => window.removeEventListener(CAMPAIGN_SYNC_EVENT, onSync)
  }, [workspaceActive])
  useEffect(() => {
    let cancelled = false
    setLocalCount(loadMarketingCampaigns().length)
    if (!workspaceActive) {
      setCampaigns(loadMarketingCampaigns())
      if (!USE_GITHUB_DATA) return undefined
      let stopped = false
      seedMarketingCampaignsFromGitHub().then((list) => { if (!stopped && list) { setCampaigns(list); setLocalCount(list.length) } }).catch(() => { /* keep device list */ })
      return () => { stopped = true }
    }
    setBusy(true)
    loadRemoteMarketingCampaigns().then((list) => { if (!cancelled) setCampaigns(list) }).catch((error) => toast?.(error.message || 'Could not load Marketing Tools from Google Sheet.')).finally(() => { if (!cancelled) setBusy(false) })
    return () => { cancelled = true }
  }, [workspaceActive, toast])
  useEffect(() => {
    if (!workspaceActive && !USE_GITHUB_DATA) return undefined
    let cancelled = false
    ;(workspaceActive ? listGoogleKolSabah() : loadGitHubKols())
      .then((rows) => {
        if (cancelled || !Array.isArray(rows) || !rows.length) return
        setDirectoryKols(visibleDirectoryKols(rows))
      })
      .catch(() => { /* keep bundled KOL directory */ })
    return () => { cancelled = true }
  }, [workspaceActive])
  const visible = filterMarketingCampaigns(campaigns, filter).filter((item) => item.status !== 'Hidden')
  const update = (field) => (event) => setDraft((current) => ({ ...current, [field]: event.target.value }))
  const run = async (task, message) => {
    setBusy(true)
    try { setCampaigns(await task()); setDraft(null); if (message) toast?.(message) }
    catch (error) { toast?.(error.message || 'Marketing Tools request failed.') }
    finally { setBusy(false) }
  }
  const save = (event) => {
    event.preventDefault()
    if (!workspaceActive) {
      try {
        setCampaigns(saveMarketingCampaign(campaigns, draft))
        const savedDraft = draft
        setDraft(null)
        if (USE_GITHUB_AUTOSAVE && isGithubAutosaveActive()) {
          toast?.('Saved on this device, waiting for GitHub')
          queueGithubKolPhotos(savedDraft).then((result) => notifyGithubSaveResult(toast, result))
        }
      }
      catch (error) { toast?.(/quota/i.test(error?.message || '') ? 'Browser storage is full. Remove the image or connect Google.' : (error.message || 'Could not save campaign.')) }
      return
    }
    run(() => saveRemoteMarketingCampaign(campaigns, draft), 'Campaign saved to Google Sheet.')
  }
  const remove = (id) => {
    if (!workspaceActive) { setCampaigns((list) => deleteMarketingCampaign(list, id)); setDraft(null); return }
    run(() => deleteRemoteMarketingCampaign(campaigns, id), 'Campaign deleted from Google Sheet.')
  }
  const moveToSheet = () => run(async () => { const list = await moveLocalCampaignsToSheet(); setLocalCount(0); return list }, 'Local campaigns moved to Google Sheet.')
  const pickedKolName = draft ? campaignKolName(draft, directoryKols) : ''
  const pickCampaignKol = (event) => {
    const name = event.target.value
    const kol = directoryKols.find((item) => item.name === name)
    setDraft((current) => ({ ...current, ...(kol ? campaignFieldsFromKol(kol) : { kolName: '', phone: current.phone }) }))
  }
  return (
    <div className="page marketing-tools-page">
      <PageHeader title="Marketing Tools" description="Track Bunting, Billboard and KOL campaigns with cost and status." />
      {workspaceActive && localCount > 0 ? <p className="mt-storage-note">{localCount} campaign{localCount === 1 ? ' is' : 's are'} still saved only in this browser. <button className="button secondary small" disabled={busy} onClick={moveToSheet}>Move to Sheet</button></p> : null}
      <div className="tab-bar mt-view"><button className={view === 'campaigns' ? 'active' : ''} onClick={() => { setView('campaigns'); setAddingKol(false); setAddingBunting(false) }}>Campaigns</button><button className={view === 'kol-sabah' ? 'active' : ''} onClick={() => { setView('kol-sabah'); setDraft(null); setAddingBunting(false) }}>KOL Sabah</button><button className={view === 'bunting-billboard' ? 'active' : ''} onClick={() => { setView('bunting-billboard'); setDraft(null); setAddingKol(false) }}>Bunting & Billboard</button><button className="button primary small mt-add-campaign" onClick={() => view === 'kol-sabah' ? setAddingKol(true) : view === 'bunting-billboard' ? setAddingBunting(true) : openDraft(blankMarketingCampaign())}><Icon name="plus"/>{view === 'kol-sabah' ? 'Add KOL' : view === 'bunting-billboard' ? 'Add Bunting' : 'Add campaign'}</button></div>
      {view === 'kol-sabah' ? <KolSabahDirectory workspaceActive={workspaceActive} adding={addingKol} onCloseAdd={() => setAddingKol(false)} toast={toast}/> : view === 'bunting-billboard' ? <BuntingBillboardDirectory campaigns={campaigns} onCampaignsChange={(list) => { setCampaigns(list); setLocalCount(list.length) }} workspaceActive={workspaceActive} adding={addingBunting} onCloseAdd={() => setAddingBunting(false)} toast={toast}/> : <>
      <section className="panel mt-list">
        
        {visible.length === 0 ? <div className="mt-empty"><strong>No campaigns yet.</strong><p>Click “Add campaign” to record your first {filter === 'All' ? 'Bunting, Billboard or KOL' : filter} campaign.</p></div> : (
          <div className="mt-poster-grid">
            {visible.map((item) => <article key={item.id} className="mt-poster-card"><button type="button" className="mt-poster-open" onClick={() => openDraft(item)} aria-label={`Buka ${item.name}`}>{item.imageUrl || (item.extraImageIds || []).length ? <StoredImageGallery primarySrc={item.imageUrl} extraImageIds={item.extraImageIds} primaryName={item.imageName} alt={item.name} /> : <span className="mt-poster-empty">Tiada poster</span>}</button><div className="mt-poster-title-row"><strong data-user-content>{item.name}</strong><CardEditButton label={`Edit ${item.name}`} onClick={() => openDraft(item)} /></div></article>)}
          </div>
        )}
      </section>
      </>}
      {draft ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setDraft(null)}>
          <form className="modal plan-modal" onSubmit={save}>
            <div className="modal-head"><div>{SHOW_MT_FORM_EYEBROW ? <span className="eyebrow">MARKETING TOOLS</span> : null}<h2>{draft.id ? 'Edit campaign' : 'Add campaign'}</h2></div><button type="button" className="icon-button" onClick={() => setDraft(null)}><Icon name="close"/></button></div>
            <label>Campaign name<input required value={draft.name} onChange={update('name')} placeholder="e.g. Kota Kinabalu roadside billboard"/></label>
            <div className="two-fields"><label>Tool<select className="mt-select" data-dd-native aria-label="Tool" value={draft.tool} onChange={update('tool')}>{MARKETING_TOOLS.map((tool) => <option key={tool}>{tool}</option>)}</select></label><label>Brand<input value={draft.brand} onChange={update('brand')}/></label></div>
            {draft.tool === 'KOL' ? null : <label>Location / Platform<input value={draft.location} onChange={update('location')} placeholder="e.g. Jalan Tuaran / Instagram"/></label>}
            <div className="two-fields"><label>Start date<HubDatePicker value={draft.startDate} onChange={(next) => setDraft((current) => ({ ...current, startDate: next }))}/></label><label>End date<HubDatePicker min={draft.startDate || undefined} value={draft.endDate} onChange={(next) => setDraft((current) => ({ ...current, endDate: next }))}/></label></div>
            {draft.tool === 'KOL' ? (<>
              <div className="two-fields"><label>Cost (RM)<input type="number" min="0" step="0.01" value={draft.cost} onChange={update('cost')}/></label><label>KOL details<select className="mt-kol-picker mt-select" aria-label="Choose a KOL" value={pickedKolName} onChange={pickCampaignKol}><option value="">Choose a KOL</option>{directoryKols.map((kol) => <option key={kol.name} value={kol.name}>{kol.name}</option>)}{pickedKolName && !directoryKols.some((kol) => kol.name === pickedKolName) ? <option value={pickedKolName}>{pickedKolName}</option> : null}</select></label></div>
              <label>Collab type<input value={draft.collab || ''} onChange={update('collab')} placeholder="product review / furniture process video / workshop visit / Event"/></label>
              <div className="two-fields"><label>Place<input value={draft.place || ''} onChange={update('place')} placeholder="e.g. KKIP, Kota Kinabalu"/></label><label>Time<input value={draft.eventTime || ''} onChange={update('eventTime')} placeholder="e.g. 9:00 AM"/></label></div>
            </>) : (<>
              {SHOW_MT_STATUS_FIELD || SHOW_MT_COST_NUMBER ? <div className="two-fields">{SHOW_MT_COST_NUMBER ? <label>Cost (RM)<input type="number" min="0" step="0.01" value={draft.cost} onChange={update('cost')}/></label> : null}{SHOW_MT_STATUS_FIELD ? <label>Status<select className="mt-select" aria-label="Status" value={draft.status} onChange={update('status')}>{MARKETING_TOOL_STATUSES.map((status) => <option key={status}>{status}</option>)}</select></label> : null}</div> : null}
              <label>Kos (RM)<input type="text" value={draft.costNote || ''} onChange={update('costNote')} placeholder="e.g. 500 / Barter: 1 Sukod Desk"/></label>
            </>)}
            {draft.tool === 'KOL' ? (
              <div className="mt-notes-field">
                <NotesChecklistField
                  id="mt-notes-input"
                  value={draft.notes}
                  onChange={(notes) => setDraft((current) => ({ ...current, notes }))}
                  rows={3}
                  textareaClassName="mt-notes-box"
                  extra={{
                    label: 'Picture',
                    active: notesMode === 'image',
                    onSelect: () => setNotesMode('image'),
                    onLeave: () => setNotesMode('text'),
                    content: (
                      <div className="mt-notes-box mt-notes-image">
                        <ProductPhotoStrip
                          primarySrc={draft.imageDataUrl || draft.imageUrl || ''}
                          primaryName={draft.imageName || ''}
                          extraImageIds={draft.extraImageIds}
                          onAddFiles={pickImage}
                          onRemoveAt={removeKolAt}
                          onReorder={reorderKolPhotos}
                          onDownload={(item) => downloadProductPhoto(item.src, { name: draft.name || item.name || 'KOL' })}
                          busy={imageBusy}
                          error=""
                          helper="You can add up to 6 images."
                        />
                      </div>
                    ),
                  }}
                />
                {imageError ? <small className="mt-kol-image-error">{imageError}</small> : null}
              </div>
            ) : <NotesChecklistField value={draft.notes} onChange={(notes) => setDraft((current) => ({ ...current, notes }))} rows={3} className="mt-notes-field"/>}
            <div className="modal-actions"><div>{draft.id ? <button type="button" className="button danger-subtle" onClick={() => remove(draft.id)}>Delete</button> : null}</div><div><button type="button" className="button secondary" onClick={() => setDraft(null)}>Cancel</button><button className="button primary" type="submit" disabled={busy || imageBusy}>{busy ? 'Saving…' : 'Save'}</button></div></div>
          </form>
        </div>
      ) : null}
    </div>
  )
}

function BrandLibrary() {
  const colours = [
    ['Forest Green','#12372A'],['Warm Ivory','#F7F3EA'],['Terracotta','#C96F4A'],['Charcoal','#202522'],['Muted Sage','#A8B5A2'],['Craft Tan','#BE906C'],
  ]
  return (
    <div className="page">
      <PageHeader eyebrow="BRAND SYSTEM" title="Brand Library" description="A single reference for BRUTTI’s identity, voice and AI content guardrails." />
      <section className="brand-hero"><div><span className="eyebrow light">BRUTTI BRAND PROMISE</span><h2>Proudly Sabahan.<br/><em>Purposefully Crafted.</em><br/>Responsibly Made.</h2></div><div className="brand-monogram">B</div></section>
      <div className="brand-grid">
        <section className="panel brand-card"><span className="card-number">01</span><span className="eyebrow">PERSONALITY</span><h3>Warm, confident and purposeful.</h3><p>BRUTTI communicates with pride in local craft, practical clarity and respect for the customer’s space.</p><div className="keyword-row"><span>Warm</span><span>Practical</span><span>Proud</span><span>Honest</span><span>Creative</span></div></section>
        <section className="panel brand-card"><span className="card-number">02</span><span className="eyebrow">VOICE & TONE</span><h3>Sabahan santai, natural dan human.</h3><p>Kekalkan perkataan seperti ni, ja, nda, bah, kasi, mau, tinguk dan ngam bila sesuai. Campur English secara natural, jangan paksa slang atau ulang perkataan yang sama terlalu banyak.</p><blockquote>“Nah, kamu tinguk dulu yang ni bah.”</blockquote></section>
      </div>
      <section className="panel palette-panel"><div className="panel-heading"><div><span className="eyebrow">VISUAL LANGUAGE</span><h3>Core colour palette</h3></div></div><div className="colour-grid">{colours.map(([name,hex]) => <div key={hex}><div className="colour-swatch" style={{background:hex}}/><strong>{name}</strong><span>{hex}</span></div>)}</div></section>
      <div className="brand-grid guideline-grid">
        <section className="panel"><div className="panel-heading"><div><span className="eyebrow">WRITING PRINCIPLES</span><h3>Always do</h3></div></div><ul className="check-list"><li><Icon name="check"/>Lead with a real customer need or useful idea.</li><li><Icon name="check"/>Use only verified product facts and approved sources.</li><li><Icon name="check"/>Include one clear, relevant CTA.</li><li><Icon name="check"/>Match language, tone and length to the platform.</li></ul></section>
        <section className="panel"><div className="panel-heading"><div><span className="eyebrow">AI GUARDRAILS</span><h3>Never invent</h3></div></div><ul className="avoid-list"><li><Icon name="close"/>Prices, discounts or promotional dates</li><li><Icon name="close"/>Availability, delivery dates or warranty details</li><li><Icon name="close"/>Materials, dimensions or sustainability claims</li><li><Icon name="close"/>Reach, engagement or sales performance KPI</li></ul></section>
      </div>
    </div>
  )
}


function productDownloadFilename(product, index = 0) {
  const raw = String(product?.name || product?.id || 'Product').trim() || 'Product'
  const safe = raw.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim() || 'Product'
  return index > 0 ? `${safe}-${index + 1}.jpg` : `${safe}.jpg`
}

function readVisualPhotoSrc(root) {
  if (!root) return ''
  const real = root.querySelector('img.product-real-image')
  if (real?.getAttribute('src')) return real.currentSrc || real.src
  const img = [...root.querySelectorAll('img')].find((el) => el.getAttribute('src'))
  return img ? (img.currentSrc || img.src) : ''
}

async function downloadProductPhoto(url, product, index = 0) {
  const filename = productDownloadFilename(product, index)
  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image()
      img.crossOrigin = 'anonymous'
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('image load failed'))
      img.src = url
    })
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, image.naturalWidth)
    canvas.height = Math.max(1, image.naturalHeight)
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0)
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((next) => (next ? resolve(next) : reject(new Error('jpeg failed'))), 'image/jpeg', 0.92)
    })
    const objectUrl = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = filename
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
  } catch {
    window.open(url, '_blank', 'noopener,noreferrer')
  }
}

function ProductLibraryVisual({ product, index, savedImage, matches, fit = 'cover' }) {
  const [hiddenMetaUrl, setHiddenMetaUrl] = useState('')
  const [failedRemote, setFailedRemote] = useState('')
  const photo = primaryLibraryPhoto(product, savedImage, matches)
  const override = photo.source === 'override' ? photoOverrideFor(product) : null
  const metaBlocked = photo.source === 'meta' && photo.src === hiddenMetaUrl
  const localPreview = String(product?.imageDataUrl || savedImage || '').trim()
  const remoteFailed = photo.src && photo.src === failedRemote && localPreview && localPreview !== photo.src
  const image = metaBlocked ? '' : (remoteFailed ? localPreview : photo.src)
  const usingMeta = !metaBlocked && photo.source === 'meta' && !remoteFailed
  const status = !image
    ? (product.sourceStatus || 'Verified source')
    : usingMeta
      ? (photo.platform === 'instagram' ? 'Instagram post photo' : 'Facebook post photo')
      : photo.source === 'saved' ? 'Photo confirmed'
      : (override ? 'Product photo · confirmed' : isPostPhoto(product.name) ? 'Facebook post photo' : catalogVisualFor(product.name) ? 'Catalog visual · confirmed' : 'Photo confirmed')
  const contain = fit === 'contain'
  const { extras, urls } = useGalleryUrls(product?.extraImageIds)
  const sources = []
  if (image) sources.push({ src: image, name: product?.imageName || '', id: 'primary' })
  if (!extras.length || product?.galleryChanged) for (const [slot, src] of (product?.extraImageUrls || []).entries()) {
    if (src && src !== product.imageUrl) sources.push({ src: sharedPhotoDisplayUrl(src, product.sharedSnapshotRevision), name: '', id: `shared-${slot}` })
  }
  for (const item of extras) {
    const src = urls?.[item.id]
    if (src) sources.push({ src, name: item.name || '', id: item.id })
  }
  return (
    <div className={`product-visual visual-${index % 5}${contain ? ' product-visual-contain' : ''}${sources.length ? ' has-real-product-image' : ''}`}>
      {sources.length ? (
        <ProductImageGallery
          sources={sources}
          alt={product.name}
          product={product}
          fit={contain ? 'contain' : 'cover'}
          referrerPolicy={usingMeta ? 'no-referrer' : undefined}
          onImageError={usingMeta ? () => setHiddenMetaUrl(photo.src) : (localPreview && photo.src && !String(photo.src).startsWith('data:') ? () => setFailedRemote(photo.src) : undefined)}
        />
      ) : <div className="furniture-shape"><span/><span/><span/></div>}
      {SHOW_PRODUCT_PHOTO_BADGE ? <span className="photo-status">{status}</span> : null}
    </div>
  )
}

// Round MC avatar in the top bar. Hidden (Michelle, 26 Nov 2026). It is only a label with no click action. Set true to show it again.
const SHOW_USER_AVATAR = false

// Edit button next to View full picture / Download in the Product Library detail view (Michelle, 26 Nov 2026).
const SHOW_PRODUCT_EDIT_BUTTON = true
// Location field on the Edit product form (placeholder "e.g. Kota Kinabalu"). Hidden (Michelle, 26 Nov 2026). Set true to show it again. Existing saved location values are kept.
const SHOW_PRODUCT_EDIT_LOCATION = false

// Hidden for now (Michelle, Oct 2026). Set to true to bring the Meta image matching card back.
const SHOW_META_IMAGE_MATCHING = false

// Hidden after the 20 Nov 2026 Product Library wipe. Set to true only after the Apps Script upsert fix is deployed.
const SHOW_SYNC_NOTION_PRODUCTS = false

function ExportEditsMenu({ onMarkdown, onPdf, onJson }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)
  useEffect(() => {
    if (!open) return undefined
    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  const choose = (action) => {
    setOpen(false)
    action?.()
  }
  return (
    <div className="export-edits-menu" ref={rootRef}>
      <button className="button secondary small" type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}>Export edits</button>
      {open ? (
        <ul className="export-edits-panel" role="menu">
          <li><button type="button" role="menuitem" onClick={() => choose(onMarkdown)}>Markdown (.md)</button></li>
          <li><button type="button" role="menuitem" onClick={() => choose(onPdf)}>PDF (.pdf)</button></li>
          <li><button type="button" role="menuitem" onClick={() => choose(onJson)}>JSON (.json)</button></li>
        </ul>
      ) : null}
    </div>
  )
}

function ProductLibrary({ onUseProduct, productData, workspaceActive, notionActive, onSyncNotion, syncing, onSaveReference, onDeleteProduct, onExportEdits, deletedProductIds = [], hiddenProductNames = [], toast }) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('All')
  const [showReferenceForm, setShowReferenceForm] = useState(false)
  const [reference, setReference] = useState({ id: '', name: '', category: PRODUCT_CATEGORY_OPTIONS[0], location: '', notes: '', material: '', dimensions: '', price: '', imageDataUrl: '', imageName: '', existingImageUrl: '', driveFileId: '', driveUrl: '', removeImage: false, extraImageIds: [], extraImageUrls: [], galleryChanged: false })
  const [imageError, setImageError] = useState('')
  const [imageBusy, setImageBusy] = useState(false)
  const imageLock = useRef(false)
  const seenPhotoKeys = useRef(new Set())
  const [savingReference, setSavingReference] = useState(false)
  const [imageSuggestions, setImageSuggestions] = useState([])
  const [loadingSuggestions, setLoadingSuggestions] = useState(false)
  const [confirmedImages, setConfirmedImages] = useState({})
  const [metaPosts, setMetaPosts] = useState([])
  const [selected, setSelected] = useState(null)
  const [detailsOpen, setDetailsOpen] = useState(true)
  const [confirmDelete, setConfirmDelete] = useState(false)
  useEffect(() => { setDetailsOpen(true) }, [selected])
  useEffect(() => {
    if (!workspaceActive && !USE_GITHUB_DATA) {
      setMetaPosts([])
      return undefined
    }
    let cancelled = false
    loadPublicMetaInsights()
      .then((snapshot) => {
        if (!cancelled) setMetaPosts(postsFromSnapshot(snapshot))
      })
      .catch(() => {
        if (!cancelled) setMetaPosts([])
      })
    return () => { cancelled = true }
  }, [workspaceActive])
  const loadImageSuggestions = async () => {
    if (!workspaceActive || loadingSuggestions) return
    setLoadingSuggestions(true)
    try { const result = await suggestProductImageMatches(); setImageSuggestions(result.suggestions || []); toast('Cadangan gambar Meta sudah dimuatkan.') } catch (error) { toast(error.message) } finally { setLoadingSuggestions(false) }
  }
  const confirmImage = async (productId, postId) => {
    try { const result = await confirmProductImageMatch(productId, postId); setConfirmedImages((current) => ({ ...current, [productId]: result.imageUrl })); toast('Padanan disahkan dan disimpan ke Product Library.') } catch (error) { toast(error.message) }
  }
  const categories = ['All', ...PRODUCT_CATEGORY_OPTIONS]
  const hiddenProductIds = useMemo(() => new Set(sanitizeIdList(deletedProductIds)), [deletedProductIds])
  // Raw hidden names only. Aliases are applied when checking a catalog card so
  // that hiding "Tomodon" also hides "TOMODON Shawl/Sampin Organizer", but a
  // hidden catalog stub must not hide the real library row it aliases to.
  const hiddenNames = useMemo(() => new Set(hiddenProductNames.map(normalizeProductName)), [hiddenProductNames])
  const allProductsWithCatalog = useMemo(() => {
    const list = sanitizeRecordList(productData)
    const extra = catalogProductRecords.filter((catalog) => !list.some((product) => canonicalProductKey(product.name) === canonicalProductKey(catalog.name) || (product.id && String(product.id) === String(catalog.id)))).filter((catalog, index, rows) => rows.findIndex((entry) => canonicalProductKey(entry.name) === canonicalProductKey(catalog.name)) === index)
    const hiddenByName = (name = '') => {
      const raw = normalizeProductName(name)
      const canon = canonicalProductKey(name)
      // Hide exact names, and hide longer catalog aliases of a hidden short
      // name (BESPOKE RACK also hides "BESPOKE RACK – Open Concept Modular Closet").
      // A hidden long alias must not hide the short library row it aliases to.
      return hiddenNames.has(raw) || (canon !== raw && hiddenNames.has(canon))
    }
    return [...list, ...extra].filter((product) => !hiddenProductIds.has(String(product.id)) && !hiddenByName(product.name))
  }, [productData, hiddenProductIds, hiddenNames])
  useEffect(() => {
    setSelected(current => {
      if (!current) return current
      const next = allProductsWithCatalog.find(row => String(row.id) === String(current.id)) || allProductsWithCatalog.find(row => canonicalProductKey(row.name) === canonicalProductKey(current.name))
      return next && JSON.stringify(next) === JSON.stringify(current) ? current : next || null
    })
  }, [allProductsWithCatalog])
  const metaPhotos = useMemo(() => matchProductPhotos(allProductsWithCatalog, metaPosts), [allProductsWithCatalog, metaPosts])
  const strictSuggestions = useMemo(() => imageSuggestions.flatMap((item) => {
    const product = allProductsWithCatalog.find((entry) => String(entry.id) === String(item.productId))
    if (!product) return []
    const candidate = (item.candidates || []).find((entry) => {
      const matched = matchProductPhotos(allProductsWithCatalog, [{
        sourceId: entry.postId,
        platform: entry.platform,
        createdTime: entry.createdTime,
        message: entry.caption,
        imageUrl: entry.imageUrl,
      }])
      return Boolean(matched[String(product.id)])
    })
    return candidate ? [{ ...item, candidates: [candidate] }] : []
  }), [imageSuggestions, allProductsWithCatalog])
  const visible = allProductsWithCatalog.filter((product) => (category === 'All' || product.category === category) && `${product.name} ${product.category} ${product.price || ''} ${product.material || ''} ${product.id || ''}`.toLowerCase().includes(query.toLowerCase())).slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), undefined, { sensitivity: 'base' }))

  const blankReference = () => ({ id: '', name: '', category: PRODUCT_CATEGORY_OPTIONS[0], location: '', notes: '', material: '', dimensions: '', price: '', imageDataUrl: '', imageName: '', existingImageUrl: '', driveFileId: '', driveUrl: '', removeImage: false, extraImageIds: [], extraImageUrls: [], galleryChanged: false })
  const closeReferenceForm = () => {
    setReference(blankReference())
    setImageError('')
    seenPhotoKeys.current = new Set()
    setShowReferenceForm(false)
    setConfirmDelete(false)
  }
  const confirmDeleteProduct = async () => {
    const id = reference.id || reference.baseProduct?.id
    if (!id) { setConfirmDelete(false); return }
    if (await onDeleteProduct?.({ id, name: reference.name }) === false) return
    setSelected(null)
    closeReferenceForm()
  }
  const editReference = (product) => {
    setReference({
      id: product.id || '',
      name: product.name || '',
      category: resolvedProductCategory(product.category, product.name),
      location: product.location || '',
      notes: product.notes || '',
      material: product.material || '',
      dimensions: product.dimensions || '',
      price: priceAmountForInput(product.price || ''),
      imageDataUrl: '',
      imageName: product.imageName || '',
      existingImageUrl: product.galleryCleared ? '' : (product.imageDataUrl || product.imageUrl || catalogVisualFor(product.name) || photoOverrideFor(product)?.src || ''),
      driveFileId: product.driveFileId || '',
      driveUrl: product.driveUrl || '',
      removeImage: false,
      extraImageIds: normalizeExtraImageIds(product.extraImageIds),
      extraImageUrls: (!normalizeExtraImageIds(product.extraImageIds).length || product.galleryChanged) ? (product.extraImageUrls || []) : [],
      galleryChanged: Boolean(product.galleryChanged),
      isRemoteReference: Boolean(product.isRemoteReference),
      // Set when an existing library product (not a saved reference) is being edited: the save keeps its ID and other fields.
      baseProduct: product.isReference && !/^BR-\d+$/i.test(String(product.id)) ? null : product,
    })
    setImageError('')
    seenPhotoKeys.current = new Set()
    setShowReferenceForm(true)
    window.scrollTo(0, 0)
  }
  // Form "Edit" button: type the name of a product that already exists and press Edit to load it for editing.
  const loadExistingByName = () => {
    const typed = canonicalProductKey(reference.name || '')
    const match = typed ? allProductsWithCatalog.find((product) => canonicalProductKey(product.name) === typed) : null
    if (match) editReference(match)
    else toast(typed ? 'Product not found. Type the exact product name, or open the product and press Edit.' : 'Type the product name first, or open a product and press Edit.')
  }
  const handleImage = async (event) => {
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (!files.length || imageLock.current) return
    const extras = normalizeExtraImageIds(reference.extraImageIds)
    const hasPrimary = Boolean(reference.imageDataUrl || reference.existingImageUrl)
    const room = MAX_GALLERY_IMAGES - ((hasPrimary ? 1 : 0) + extras.length + (reference.extraImageUrls || []).length)
    if (room <= 0) { setImageError('You can add up to 6 images.'); return }
    const picked = files.slice(0, room)
    imageLock.current = true
    setImageBusy(true)
    setImageError('')
    try {
      let imageDataUrl = reference.imageDataUrl
      let imageName = reference.imageName
      let existingImageUrl = reference.existingImageUrl
      let removeImage = reference.removeImage
      const nextExtras = [...extras]
      const seenSrc = new Set([imageDataUrl, existingImageUrl, ...(reference.extraImageUrls || [])].map(normalizePhotoSrc).filter(Boolean))
      let skipped = 0
      for (const file of picked) {
        const key = looseFileSignature(file)
        if (key && seenPhotoKeys.current.has(key)) { skipped += 1; continue }
        if (!imageDataUrl && !existingImageUrl) {
          const prepared = await prepareExtraImage(file)
          if (seenSrc.has(normalizePhotoSrc(prepared.dataUrl))) { skipped += 1; continue }
          imageDataUrl = prepared.dataUrl
          imageName = prepared.name
          removeImage = false
          seenSrc.add(normalizePhotoSrc(prepared.dataUrl))
          if (key) seenPhotoKeys.current.add(key)
        } else {
          const prepared = await prepareExtraImage(file)
          if (seenSrc.has(normalizePhotoSrc(prepared.dataUrl))) { skipped += 1; continue }
          nextExtras.push(await saveGalleryImage({ blob: prepared.blob, name: prepared.name, mimeType: prepared.blob.type }))
          seenSrc.add(normalizePhotoSrc(prepared.dataUrl))
          if (key) seenPhotoKeys.current.add(key)
        }
      }
      setReference((current) => ({ ...current, imageDataUrl, imageName, existingImageUrl, removeImage, extraImageIds: nextExtras, galleryChanged: true }))
      setImageError(files.length > room ? 'You can add up to 6 images.' : '')
      if (skipped) toast?.(skipped === 1 ? 'Photo already added.' : 'Those photos are already added.')
    } catch (error) {
      setImageError(error.message || 'This image could not be used.')
    } finally {
      imageLock.current = false
      setImageBusy(false)
    }
  }
  const removeProductPhotoAt = async (index, item) => {
    const extras = normalizeExtraImageIds(reference.extraImageIds)
    const remote = reference.extraImageUrls || []
    if (item?.id === 'primary' || (!item && index <= 0)) {
      if (remote.length) {
        setReference(current => ({ ...current, imageDataUrl: '', imageName: '', existingImageUrl: remote[0], removeImage: false, extraImageUrls: remote.slice(1), galleryChanged: true }))
        return
      }
      if (extras.length) {
        setImageBusy(true)
        try {
          const rec = await getGalleryImage(extras[0].id)
          if (!rec?.blob) throw new Error('This photo is missing. Re-add it or remove it separately.')
          const dataUrl = await blobToDataUrl(rec.blob)
          // Keep stored blobs until queued edits are safely acknowledged.
          setReference(current => ({ ...current, imageDataUrl: dataUrl, imageName: extras[0].name, existingImageUrl: '', removeImage: false, extraImageIds: extras.slice(1), galleryChanged: true }))
        } catch (error) { setImageError(error.message) }
        finally { setImageBusy(false) }
        return
      }
      setReference(current => ({ ...current, imageDataUrl: '', imageName: '', existingImageUrl: '', removeImage: true, extraImageIds: [], extraImageUrls: [], galleryChanged: true }))
      return
    }
    if (item?.id?.startsWith('remote-')) {
      const slot = Number(item.id.slice(7))
      setReference(current => ({ ...current, extraImageUrls: remote.filter((_, i) => i !== slot), galleryChanged: true }))
      return
    }
    setReference(current => ({ ...current, extraImageIds: extras.filter(entry => entry.id !== item?.id), galleryChanged: true }))
  }

  const reorderProductPhotos = async (from, to, sources) => {
    if (from === to || imageLock.current) return
    imageLock.current = true
    setImageBusy(true)
    setImageError('')
    try {
      const planned = planGalleryReorder(moveItem(sources, from, to), {
        imageDataUrl: reference.imageDataUrl,
        existingImageUrl: reference.existingImageUrl,
        imageName: reference.imageName,
        extraImageIds: reference.extraImageIds,
      })
      const next = await resolvePlannedReorder(planned)
      setReference((current) => ({
        ...current,
        imageDataUrl: next.imageDataUrl,
        existingImageUrl: next.existingImageUrl,
        imageName: next.imageName,
        removeImage: false,
        extraImageUrls: next.extraImageUrls,
        extraImageIds: next.extraImageIds,
        galleryChanged: true,
      }))
    } catch (error) { setImageError(error.message || 'This image could not be moved.') }
    finally { imageLock.current = false; setImageBusy(false) }
  }


  const saveReference = async (event) => {
    event.preventDefault()
    if (!reference.name.trim() || savingReference) return
    setSavingReference(true)
    // Keep the same draft ID if saving fails and the user retries.
    const draftId = reference.id || (!workspaceActive && USE_GITHUB_AUTOSAVE && !reference.baseProduct ? `reference-${Date.now()}` : '')
    if (draftId !== reference.id) setReference((current) => ({ ...current, id: draftId }))
    try {
      await onSaveReference({
        id: draftId,
        name: reference.name.trim(),
        category: reference.category,
        location: reference.location.trim(),
        notes: reference.notes.trim(),
        material: (reference.material || '').trim(),
        dimensions: (reference.dimensions || '').trim(),
        price: formatStoredPrice(reference.price),
        imageDataUrl: reference.imageDataUrl,
        imageName: reference.imageName,
        existingImageUrl: reference.existingImageUrl,
        driveFileId: reference.driveFileId,
        driveUrl: reference.driveUrl,
        removeImage: Boolean(reference.removeImage),
        extraImageIds: normalizeExtraImageIds(reference.extraImageIds),
        extraImageUrls: reference.extraImageUrls || [],
        galleryChanged: Boolean(reference.galleryChanged),
        isRemoteReference: reference.isRemoteReference,
        baseProduct: reference.baseProduct || null,
      })
      closeReferenceForm()
    } catch (error) {
      toast?.(error.message || 'Could not save this product. Please retry.')
    } finally {
      setSavingReference(false)
    }
  }
  const selectedImage = selected ? (selected.imageDataUrl || confirmedImages[selected.id] || '') : ''
  const selectedIndex = selected ? Math.max(0, visible.findIndex((product) => (product.id || product.name) === (selected.id || selected.name))) : 0
  const modalVisualRef = useRef(null)
  const [modalPhotoSrc, setModalPhotoSrc] = useState('')
  const [lightbox, setLightbox] = useState(null)
  useEffect(() => {
    if (!selected) {
      setModalPhotoSrc('')
      setLightbox(null)
      return undefined
    }
    let observer
    let root
    const sync = () => setModalPhotoSrc(readVisualPhotoSrc(modalVisualRef.current))
    const attach = () => {
      root = modalVisualRef.current
      if (!root) return false
      sync()
      observer = new MutationObserver(sync)
      observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['src', 'class'] })
      root.addEventListener('load', sync, true)
      return true
    }
    const frame = attach() ? 0 : window.requestAnimationFrame(() => attach())
    const timer = window.setTimeout(sync, 400)
    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      observer?.disconnect()
      root?.removeEventListener('load', sync, true)
      window.clearTimeout(timer)
    }
  }, [selected, selectedImage])
  useEffect(() => {
    if (!lightbox) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') setLightbox(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox])

  return (
    <div className="page product-library-page">
      <PageHeader eyebrow={SHOW_PRODUCT_LIBRARY_LABELS ? 'VERIFIED PRODUCT SOURCE' : undefined} title="Product Library" description="Use verified product details from BRUTTI sources. Notion sync can load the full product table through the secured backend." />
      <div className="product-library-top">
        <SearchField icon={<Icon name="search"/>} value={query} onChange={setQuery} placeholder="Search products, category or price…" aria-label="Search products, category or price"/>
        <select className="category-list" aria-label="Filter by category" value={category} onChange={(event) => setCategory(event.target.value)}>{categories.map((value) => <option key={value} value={value}>{value}</option>)}</select>
        <span className="source-count">{productData.length} loaded</span>
        <ExportEditsMenu
          onMarkdown={() => toast(downloadProductLibraryMarkdown({ products: visible }).message)}
          onPdf={() => toast(printProductLibraryPdf({ products: visible }).message)}
          onJson={onExportEdits}
        />
        {SHOW_SYNC_NOTION_PRODUCTS && workspaceActive && notionActive ? <button className="button secondary small" disabled={syncing} onClick={onSyncNotion}>{syncing ? 'Syncing…' : 'Sync Notion products'}</button> : null}
        <button className="button primary small" type="button" onClick={() => { setReference(blankReference()); setImageError(''); seenPhotoKeys.current = new Set(); setShowReferenceForm((open) => !open) }}><Icon name="plus"/>Add product</button>
      </div>
      {showReferenceForm ? <section className="panel" style={{ marginBottom: 20 }}>{SHOW_PRODUCT_LIBRARY_LABELS || reference.id ? <div className="panel-heading"><div>{SHOW_PRODUCT_LIBRARY_LABELS ? <span className="eyebrow">FUTURE REFERENCE</span> : null}<h3>{reference.baseProduct ? 'Edit product' : reference.id ? 'Edit kiosk or project reference' : 'Save a past kiosk or project'}</h3></div></div> : null}<form onSubmit={saveReference}><div className="product-ref-fields"><div className="product-ref-identity"><label className="form-label-center">Product name<input required value={reference.name} onChange={(event) => setReference((current) => ({ ...current, name: event.target.value }))}/></label><label className="form-label-center">Category of products<select value={resolvedProductCategory(reference.category, reference.name)} onChange={(event) => setReference((current) => ({ ...current, category: event.target.value }))}>{productCategorySelectOptions(reference.category).map((option) => <option key={option} value={option}>{option}</option>)}</select></label></div>{SHOW_PRODUCT_EDIT_LOCATION ? <label className="form-label-center">Location<input value={reference.location} onChange={(event) => setReference((current) => ({ ...current, location: event.target.value }))} placeholder="e.g. Kota Kinabalu"/></label> : null}<div className="product-ref-details"><label className="form-label-center">Material & Finishing<input value={reference.material} onChange={(event) => setReference((current) => ({ ...current, material: event.target.value }))}/></label><label className="form-label-center">Dimensions<input value={reference.dimensions} onChange={(event) => setReference((current) => ({ ...current, dimensions: event.target.value }))}/></label><label className="form-label-center">Price<div className="price-input"><span className="price-input-prefix" data-lock-keep="true">Starts from RM</span><input value={priceAmountForInput(reference.price)} onChange={(event) => setReference((current) => ({ ...current, price: event.target.value }))} placeholder="1,500" autoComplete="off"/></div></label></div><div className="form-label-center product-ref-notes"><NotesChecklistField value={reference.notes} onChange={(notes) => setReference((current) => ({ ...current, notes }))} rows={3} placeholder="What was made, useful facts, story angle or details for future posts."/></div></div><div className="form-label-center"><label className="photo-field-heading">Image</label><ProductPhotoStrip primarySrc={reference.imageDataUrl || reference.existingImageUrl || ''} primaryName={reference.imageName || ''} extraImageIds={reference.extraImageIds} remoteImageUrls={reference.extraImageUrls || []} onAddFiles={handleImage} onRemoveAt={removeProductPhotoAt} onReorder={reorderProductPhotos} onDownload={(item, index) => downloadProductPhoto(item.src, { name: reference.name || item.name || 'Product' }, index)} busy={imageBusy} error={imageError} helper="You can add up to 6 images." accept="image/png,image/jpeg,image/webp,image/gif" /></div><div className="modal-actions product-ref-actions">{SHOW_PRODUCT_LIBRARY_LABELS ? <span className="settings-copy">{workspaceActive ? 'Saved to the shared Google Sheet and Drive.' : USE_GITHUB_DATA ? 'Disimpan dalam peranti ini sahaja (tidak dikongsi dengan team).' : 'Connect Google Workspace to save a shared team reference.'}</span> : null}<div className="product-ref-buttons"><button className="button primary" disabled={savingReference || imageBusy} type="submit">{savingReference ? 'Saving…' : 'Save'}</button><button className="button secondary" type="button" onClick={closeReferenceForm}>Cancel</button>{(reference.id || reference.baseProduct) ? <button className="button secondary" type="button" onClick={loadExistingByName}>Edit</button> : null}{(reference.id || reference.baseProduct?.id) ? <button className="button danger-subtle" type="button" onClick={() => setConfirmDelete(true)}>Delete</button> : null}</div></div></form></section> : null}      {confirmDelete ? (
        <div className="idea-overlay product-delete-overlay" role="dialog" aria-modal="true" aria-labelledby="product-delete-title" onClick={() => setConfirmDelete(false)}>
          <div className="modal plan-modal product-delete-dialog" onClick={(event) => event.stopPropagation()}>
            <h2 id="product-delete-title">Delete this product?</h2>
            <div className="modal-actions product-ref-buttons">
              <button type="button" className="button secondary" onClick={() => setConfirmDelete(false)}>Cancel</button>
              <button type="button" className="button danger-subtle" onClick={confirmDeleteProduct}>Delete</button>
            </div>
          </div>
        </div>
      ) : null}
      {SHOW_META_IMAGE_MATCHING ? <section className="panel image-match-panel"><div className="panel-heading"><div><span className="eyebrow">META IMAGE MATCHING</span><h3>Cadangan gambar daripada post Brutti</h3><p className="settings-copy">Hanya padanan nama produk atau SKU yang jelas dipaparkan. Sahkan secara manual sebelum gambar baharu menggantikan sumber katalog atau Notion.</p></div><button className="button secondary small" disabled={!workspaceActive || loadingSuggestions} onClick={loadImageSuggestions}>{loadingSuggestions ? 'Menyemak…' : 'Cari padanan Meta'}</button></div>{strictSuggestions.length ? <div className="image-suggestion-list">{strictSuggestions.map((item) => { const candidate = item.candidates?.[0]; return <article key={item.productId}><div><strong>{item.productName}</strong><small>{candidate ? `${candidate.platform === 'instagram' ? 'Instagram' : 'Facebook'} · Nama atau SKU jelas` : 'Tiada cadangan yakin'}</small><span className="confidence-badge strong">Jelas</span></div>{candidate ? <><img src={candidate.imageUrl} alt="Meta post suggestion"/><button className="button primary small" onClick={() => confirmImage(item.productId, candidate.postId)}>Sahkan gambar</button></> : null}</article>})}</div> : <p className="settings-copy">{imageSuggestions.length ? 'Tiada padanan nama atau SKU yang jelas dalam post yang sudah disync.' : 'Tekan “Cari padanan Meta” untuk scan semua caption Meta yang sudah disync.'}</p>}</section> : null}
      <div className="product-browse">
      {SHOW_PRODUCT_PHOTO_NOTE ? <p className="settings-copy">Kad tanpa gambar akan paparkan foto daripada post Facebook atau Instagram yang sudah disync, hanya jika kapsyen menyebut nama produk atau SKU dengan jelas. Padanan yang tidak jelas kekal placeholder.</p> : null}
        <div className="product-grid">{visible.map((product,index) => { const savedImage = product.imageDataUrl || confirmedImages[product.id] || ''; return <AppErrorBoundary key={product.id || product.name || index} fallback={<article className="product-card"><div className="product-card-body"><h3>{product.name || 'Product'}</h3><p className="settings-copy">This product card could not be shown. Your saved data is still in this browser.</p></div></article>}><article className="product-card" data-photo-override={product.galleryCleared || (photoOverrideFor(product) && !product.imageDataUrl && !product.sharedSnapshotRevision) ? '1' : undefined}><ProductLibraryVisual product={product} index={index} savedImage={savedImage} matches={metaPhotos}/><div className="product-card-body"><h3>{product.name}</h3>{product.syncRecoveryNeeded ? <small className="settings-copy">Older edit needs review — open and save again</small> : null}<div className="card-actions-row"><button type="button" className="button secondary small" onClick={() => setSelected(product)}>View details</button><CardEditButton label={`Edit ${product.name}`} onClick={() => editReference(product)} /></div></div></article></AppErrorBoundary> })}</div>
        {selected ? (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && setSelected(null)}>
          <div className="modal plan-modal product-modal" role="dialog" aria-modal="true" aria-label={`${selected.name} details`} data-photo-override={selected.galleryCleared || photoOverrideFor(selected) ? '1' : undefined}>
            <div className="modal-head"><div>{SHOW_PRODUCT_MODAL_EYEBROW ? <span className="eyebrow">PRODUCT LIBRARY</span> : null}<h2>{selected.name}</h2>{SHOW_PRODUCT_ID_BADGE || selected.category ? <span className="product-modal-category">{[SHOW_PRODUCT_ID_BADGE ? selected.id : '', selected.category].filter(Boolean).join(' · ')}</span> : null}</div><button type="button" className="icon-button" aria-label="Close" onClick={() => setSelected(null)}>✕</button></div>
            <div className="product-modal-visual" ref={modalVisualRef}><ProductLibraryVisual product={selected} index={selectedIndex} savedImage={selectedImage} matches={metaPhotos} fit="contain"/>{modalPhotoSrc || SHOW_PRODUCT_EDIT_BUTTON ? <div className="product-photo-actions">{modalPhotoSrc ? <><button type="button" className="button secondary small" onClick={() => { const gallery = modalVisualRef.current?.querySelector(".product-gallery"); let sources = []
              try { sources = JSON.parse(gallery?.dataset.gallerySources || '[]') } catch { sources = [] }
              if (!Array.isArray(sources) || !sources.length) sources = [modalPhotoSrc].filter(Boolean)
              setLightbox({ sources, index: Number(gallery?.dataset.galleryIndex || 0) })
            }}>View full picture</button><button type="button" className="button secondary small" onClick={() => downloadProductPhoto(modalPhotoSrc, selected, Number(modalVisualRef.current?.querySelector('.product-gallery')?.dataset.galleryIndex || 0))}>Download</button></> : null}{SHOW_PRODUCT_EDIT_BUTTON ? <button type="button" className="button secondary small" onClick={() => { const product = selected; setSelected(null); editReference(product) }}>Edit</button> : null}</div> : null}
            {(selected.dimensions || selected.material || String(selected.price || '').trim()) ? <div className="product-details-block"><button type="button" className="product-details-toggle" aria-expanded={detailsOpen} onClick={() => setDetailsOpen((open) => !open)}>Product details</button>{detailsOpen ? <div className="product-details-list">{selected.dimensions ? <div className="product-detail-row"><span>Dimensions</span><p>{selected.dimensions}</p></div> : null}{selected.material ? <div className="product-detail-row"><span>Material & Finishing</span><p>{selected.material}</p></div> : null}{String(selected.price || '').trim() ? <div className="product-detail-row"><span>Price</span><p>{selected.price}</p></div> : null}</div> : null}</div> : null}
            </div>
            <div className="product-modal-body">{SHOW_CREATE_PRODUCT_CONTENT ? <button className="text-button" type="button" onClick={() => { const product = selected; setSelected(null); onUseProduct(product) }}>Create product content <Icon name="arrow" size={15}/></button> : null}</div>
          </div>
        </div>
        ) : null}
        {lightbox?.sources?.length ? (
        <div className="product-lightbox" role="dialog" aria-modal="true" aria-label="Full picture" onMouseDown={(event) => event.target === event.currentTarget && setLightbox(null)}>
          <button type="button" className="icon-button product-lightbox-close" aria-label="Close" onClick={() => setLightbox(null)}>✕</button>
          {selected?.name ? <p className="product-lightbox-title">{selected.name}</p> : null}
          <ProductImageGallery sources={lightbox.sources.map((src, index) => ({ src, id: `lightbox-${index}` }))} initialIndex={lightbox.index} alt={selected?.name || 'Product photo'} fit="contain" className="product-lightbox-gallery" imgClassName="product-lightbox-photo" showArrows showDots plainImg/>
        </div>
        ) : null}
      {!visible.length ? <div className="empty-list">No products match this search.</div> : null}</div>
    </div>
  )
}
function AssetLibrary({ toast, workspaceActive, driveActive, onUseAsset }) {
  const fallbackAssets = ['KAANAGAN front view','KAANAGAN side view','AHTAM XL front view','AHTAM M front view','GANTUNG product view','PUSMA display view','POPO console view','SULOB shoe rack view','TOMODON organizer view','BRUTTI workshop reference'].map((name,index) => ({id:`fallback-${index}`,name,url:'',mimeType:'reference'}))
  const [driveAssets, setDriveAssets] = useState([])
  const [query, setQuery] = useState('')
  useEffect(() => { if (!workspaceActive || !driveActive) return; callMarketingApi('list_drive_assets').then((result) => setDriveAssets(result.files || [])).catch((error) => toast(error.message)) }, [workspaceActive, driveActive, toast])
  const assets = driveAssets.length ? driveAssets : fallbackAssets
  const visible = assets.filter((asset) => asset.name.toLowerCase().includes(query.toLowerCase()))
  return (
    <div className="page">
      <PageHeader eyebrow="CREATIVE SOURCE FILES" title="Asset Library" description={SHOW_GOOGLE_WORKSPACE_PROMPTS ? "Choose an approved Drive visual and send it directly into Content Studio." : "Reference files for content. Upload stays in this browser."} actions={<button className="button secondary" onClick={() => toast(SHOW_GOOGLE_WORKSPACE_PROMPTS ? 'Upload new assets through the controlled Google Drive folder.' : 'Add a file from this device.')}><Icon name="plus"/>Add asset</button>} />
      <div className="asset-summary"><article><strong>{assets.length}</strong><span>{driveAssets.length ? 'Drive assets loaded' : 'Confirmed references'}</span></article>{SHOW_GOOGLE_WORKSPACE_PROMPTS ? <article><strong>{driveAssets.length}</strong><span>Direct Drive files connected</span></article> : null}{SHOW_GOOGLE_WORKSPACE_PROMPTS ? <article><strong>{driveActive ? 'Ready' : 'Pending'}</strong><span>Secure Drive connection</span></article> : null}</div>
      <section className="panel asset-panel"><div className="library-toolbar"><SearchField icon={<Icon name="search"/>} value={query} onChange={setQuery} placeholder="Search assets…" aria-label="Search assets"/>{SHOW_GOOGLE_WORKSPACE_PROMPTS ? <span className={`status-chip ${driveActive ? 'connected' : 'pending'}`}><span/>{driveActive ? 'Drive connected' : 'Drive sync pending'}</span> : null}</div><div className="asset-grid">{visible.map((asset,index) => <article key={asset.id || asset.name}><div className={`asset-preview asset-${index%4}`}><Icon name="image" size={28}/><span>{String(index+1).padStart(2,'0')}</span></div><div><strong>{asset.name}</strong><p>{driveAssets.length ? asset.mimeType || 'Google Drive asset' : 'Reference record · product asset'}</p><div><StatusPill>{driveAssets.length ? 'Connected' : 'Verified name'}</StatusPill>{driveAssets.length ? <button className="asset-use-button" onClick={() => onUseAsset(asset)} aria-label={`Use ${asset.name} in content`}><Icon name="arrow"/></button> : (SHOW_GOOGLE_WORKSPACE_PROMPTS ? <button onClick={() => toast('Connect Google Drive to attach this visual.')}><Icon name="chevron"/></button> : null)}</div></div></article>)}</div></section>
    </div>
  )
}

function AITools({ onUsePrompt }) {
  return (
    <div className="page">
      <PageHeader eyebrow="PROMPT LIBRARY" title="AI Tools" description="Reusable, brand-aware prompt starters for writing, video, service and creative work." />
      <section className="ai-banner"><div><Icon name="wand" size={26}/><span className="eyebrow light">BRUTTI AI ASSISTANT</span><h2>Start with a task.<br/>Finish with human review.</h2><p>Every output follows BRUTTI’s voice and blocks unsupported facts from being treated as publish-ready.</p></div><div className="assistant-rules"><span><Icon name="check"/>Verified inputs</span><span><Icon name="check"/>Brand voice</span><span><Icon name="check"/>One clear CTA</span><span><Icon name="alert"/>Review required</span></div></section>
      <div className="prompt-sections">{promptLibrary.map((group, groupIndex) => <section key={group.category}><div className="prompt-section-head"><span>{String(groupIndex+1).padStart(2,'0')}</span><div><h3>{group.category}</h3><p>{group.items.length} prompt starters</p></div></div><div className="prompt-grid">{group.items.map((item) => <article key={item.title}><div className="prompt-icon"><Icon name={group.category === 'Video' ? 'image' : group.category === 'Creative' ? 'wand' : group.category === 'Customer Service' ? 'users' : 'file'}/></div><h4>{item.title}</h4><p>{item.description}</p><button className="text-button" onClick={() => onUsePrompt(item)}>Use prompt <Icon name="arrow" size={15}/></button></article>)}</div></section>)}</div>
    </div>
  )
}

function performanceIdeasFromInsights(insights) {
  const posts = [...(insights?.facebook?.topPosts || []), ...(insights?.instagram?.topPosts || [])].filter((post) => post && (post.views !== null || post.reach !== null || post.reactions !== null || post.comments !== null || post.engagement !== null))
  const metricValue = (post) => Number(post.engagement ?? post.reactions ?? post.views ?? post.reach ?? post.comments ?? 0)
  // Prefer posts with a real caption when ranking recommendations. Meta can
  // return high-engagement media rows without message text; using those first
  // produces the unhelpful generic "post BRUTTI" label.
  const captioned = posts.filter((post) => String(post.message || post.caption || '').trim())
  const ranked = [...(captioned.length >= 3 ? captioned : posts)].sort((a, b) => metricValue(b) - metricValue(a))
  if (!ranked.length) return []
  const angles = ['before/after atau transformasi ruang', 'soalan pilihan yang mengundang komen', 'tip praktikal yang boleh disimpan dan dikongsi']
  // Rotate through the historical winners by calendar day so the daily panel
  // does not repeat the same three posts every time it is refreshed.
  const daySeed = Number(localDateKey().replace(/-/g, ''))
  const start = ranked.length > angles.length ? daySeed % ranked.length : 0
  const selected = angles.map((_, index) => ranked[(start + index) % ranked.length])
  return angles.map((angle, index) => {
    const post = selected[index]
    const topic = String(post.message || '').replace(/#[^\s]+/g, '').replace(/\s+/g, ' ').trim().split(' ').slice(0, 9).join(' ') || 'post BRUTTI berprestasi tinggi'
    const value = Math.round(metricValue(post)).toLocaleString()
    const metric = post.engagement !== null ? 'engagement' : post.reach !== null ? 'reach' : post.reactions !== null ? 'reactions' : 'views'
    const platform = String(post.platform || 'facebook').toLowerCase() === 'instagram' ? 'Instagram' : 'Facebook'
    return { title: `Follow up: ${topic} — ${angle}`, format: post.format === 'video' ? 'Video pendek' : 'Facebook post', objective: 'Engagement', description: `Idea ini berpandukan post Meta ranking #${ranked.indexOf(post) + 1} yang menerima ${value} ${metric}; bina sudut baharu tanpa menyalin caption asal.`, hook: `Berpandukan pattern post #${ranked.indexOf(post) + 1}`, direction: `Gunakan topik sebenar: ${topic}. Fokus pada ${angle}.`, cta: 'Semak dan lengkapkan fakta sebelum siar.', source: `${platform} · ${value} ${metric}`, post }
  })
}

function Analytics({ content, plans, productData, integrations, workspaceActive, toast }) {
  const [metaInsights, setMetaInsights] = useState(null)
  const [syncing, setSyncing] = useState(false)
  const [metaError, setMetaError] = useState('')
  const syncInsights = useCallback(async () => {
    setSyncing(true); setMetaError('')
    try {
      if (workspaceActive && integrations.meta) await callMarketingApi('sync_meta_insights')
      const snapshot = await loadPublicMetaInsights()
      setMetaInsights(snapshot)
      toast('Insight Meta dikemas kini dan 3 idea baharu dijana.')
    } catch (error) {
      setMetaError(error.message)
    } finally { setSyncing(false) }
  }, [workspaceActive, integrations.meta, toast])
  useEffect(() => { syncInsights() }, [syncInsights])
  const facebookCount = metaInsights?.facebook?.topPosts?.length || 0
  const instagramCount = metaInsights?.instagram?.topPosts?.length || 0
  const syncTime = metaInsights?.sourceUpdatedAt ? formatDisplayDateTime(metaInsights.sourceUpdatedAt) : 'Belum ada'
  const totalSynced = metaInsights?.syncedPostCount || facebookCount + instagramCount
  const platformStatus = (count) => metaInsights?.sourceUpdatedAt && count > 0 ? 'Connected' : metaInsights?.sourceUpdatedAt ? 'No posts read' : 'Pending'
  const sources = [['Follower export','Facebook','12,001 records','Imported snapshot'],['Reaction export','Facebook','728 records','Imported snapshot'],['Media archive','Facebook','7,062 files','Reference count'],['Product source','Notion / Google',`${productData.length} loaded`,productData.length >= 88 ? 'Full product set' : 'Partial sync'],['Facebook posts','Facebook',`${facebookCount} synced`,facebookCount ? 'Connected' : 'No post snapshot'],['Instagram posts','Instagram',`${instagramCount} synced`,instagramCount ? 'Connected' : 'No post snapshot'],['Meta Insights','Facebook / Instagram',metaInsights?.sourceUpdatedAt ? `Synced · ${metaInsights.syncedPostCount || 0} posts` : 'Awaiting sync',metaInsights?.sourceUpdatedAt ? 'Verified source' : 'Sync required']]
  const stages = ['Draft','AI Generated','Review','Approved','Scheduled','Published']
  const maxCount = Math.max(1, ...stages.map((stage) => content.filter((item) => item.stage === stage).length))
  const scheduledPlans = plans.filter((plan) => String(plan.date || '') >= localDateKey()).length
  const published = content.filter((item) => item.stage === 'Published').length
  const withAssets = content.filter((item) => item.driveFileId).length
  return (
    <div className="page">
      <PageHeader eyebrow="VERIFIED ACTIVITY DATA" title="Analytics" description="Analitik operasi berdasarkan data workspace yang disahkan. Insight Meta digunakan untuk mencadangkan idea baharu." actions={<><button className="button secondary small" onClick={syncInsights} disabled={syncing}>{syncing ? 'Menyelaras…' : 'Muat semula Insight Meta'}</button><span className={`status-chip ${integrations.meta && metaInsights?.sourceUpdatedAt ? 'connected' : 'pending'}`}><span/>{integrations.meta && metaInsights?.sourceUpdatedAt ? 'Meta Insights connected' : 'Meta Insights pending'}</span></>} />
      {metaError ? <div className="analytics-notice"><Icon name="alert"/><div><strong>Insight Meta belum dapat diselaraskan</strong><p>{metaError}</p></div></div> : null}
      <section className="panel meta-sync-summary" aria-label="Meta sync summary"><div className="panel-heading"><div><span className="eyebrow">SYNC STATUS</span><h3>Data terakhir diselaraskan</h3></div><span className="verified-label"><Icon name="check"/>Read-only source</span></div><div className="meta-sync-grid"><article><span>Last sync</span><strong>{syncTime}</strong></article><article><span>Posts read</span><strong>{totalSynced.toLocaleString('en-MY')}</strong></article><article className={`platform-status ${platformStatus(facebookCount) === 'Connected' ? 'ok' : 'pending'}`}><span>Facebook Page</span><strong>{platformStatus(facebookCount)}</strong><small>{facebookCount} post{facebookCount === 1 ? '' : 's'} in snapshot</small></article><article className={`platform-status ${platformStatus(instagramCount) === 'Connected' ? 'ok' : 'pending'}`}><span>Instagram</span><strong>{platformStatus(instagramCount)}</strong><small>{instagramCount} post{instagramCount === 1 ? '' : 's'} in snapshot</small></article></div></section>
      <div className="stats-grid analytics-stats system-copy-hidden"><article className="stat-card"><div className="stat-icon file"><Icon name="file"/></div><div><span>Content records</span><strong>{content.length}</strong><small>{content.filter((item)=>item.stage==='Review').length} awaiting review</small></div></article><article className="stat-card"><div className="stat-icon calendar"><Icon name="calendar"/></div><div><span>Scheduled plans</span><strong>{scheduledPlans}</strong><small>{plans.length} total planner items</small></div></article><article className="stat-card"><div className="stat-icon image"><Icon name="image"/></div><div><span>Drafts with visual</span><strong>{withAssets}</strong><small>Drive assets attached to content</small></div></article><article className="stat-card"><div className="stat-icon check"><Icon name="check"/></div><div><span>Published records</span><strong>{published}</strong><small>Workspace publishing history</small></div></article></div>

      <div className="analytics-grid system-copy-hidden"><section className="panel activity-chart"><div className="panel-heading"><div><span className="eyebrow">CONTENT ACTIVITY</span><h3 className="system-copy-hidden">Live workflow distribution</h3></div><span className="verified-label"><Icon name="check"/>Workspace records</span></div><div className="bar-chart">{stages.map((stage) => { const count = content.filter((item) => item.stage === stage).length; return <div key={stage}><span>{stage}</span><i><b style={{width:`${Math.round((count/maxCount)*100)}%`}}/></i><strong>{count}</strong></div> })}</div></section><section className="panel insight-card system-copy-hidden"><span className="eyebrow">RULE-BASED OBSERVATION</span><h3>{content.some((item)=>item.stage==='Review') ? 'Clear the review queue before adding too many new drafts.' : 'The review queue is clear.'}</h3><p>{integrations.notion ? 'Notion planner sync is configured for shared planning records.' : 'Notion backend sync is not configured yet; Google remains the current operational source.'}</p><div className="insight-source"><Icon name="file"/><span><strong>Next data upgrade</strong><small>Verified post URL + reach + views + engagements</small></span></div></section></div>
      <section className="panel source-table-panel"><div className="panel-heading"><div><span className="eyebrow">DATA SOURCES</span><h3>Available source snapshot</h3></div></div><div className="source-table"><div className="source-row header"><span>Source</span><span>Platform</span><span>Volume</span><span>Status</span></div>{sources.map((row) => <div className="source-row" key={row[0]}>{row.map((cell,index) => <span key={`${row[0]}-${index}`}>{index===3 ? <StatusPill>{cell}</StatusPill> : cell}</span>)}</div>)}</div></section>
    </div>
  )
}

// Hidden for now (Michelle, Nov 2026). Set to true to show the Integrations list in Settings again.
const SHOW_SETTINGS_INTEGRATIONS = false
// Settings list: Access row (key icon, "Data source and review rules"). Hidden (Michelle, 26 Nov 2026). Set true to show it again. Access panel code is kept.
const SHOW_SETTINGS_ACCESS = false
// Old static Reminders card, replaced by the notifications panel (Michelle, Nov 2026). Set to true to show it again.
const SHOW_LEGACY_NOTIFICATION_PANEL = false

function Settings({ toast, resetWorkspace, workspaceActive, integrations, onRefreshIntegrations, onConnect, onDisconnect, onCollectLocalEdits }) {
  const [accessKey, setAccessKey] = useState('')
  const [rememberDevice, setRememberDevice] = useState(false)
  const [connecting, setConnecting] = useState(false)
  const [section, setSection] = useState(() => {
    try {
      if (window.sessionStorage.getItem('brutti-reopen-display') === '1') {
        window.sessionStorage.removeItem('brutti-reopen-display')
        return 'display'
      }
    } catch {
      // Storage blocked; open Settings normally.
    }
    return null
  })
  const [brightness, setBrightness] = useState(readBrightness)
  const settingsSections = [
    { id: 'display', title: 'Display', description: 'Brightness and light or dark mode', icon: 'monitor' },
    { id: 'access', title: 'Access', description: SHOW_GOOGLE_CONNECT ? 'Workspace key, connection and review rules' : 'Data source and review rules', icon: 'key' },
    { id: 'github-save', title: 'GitHub Access', description: 'Save product edits to GitHub', icon: 'file' },
    { id: 'notification', title: 'Notification', description: 'Action Center reminders', icon: 'bell' },
    { id: 'language', title: 'Language', description: 'Bahasa Melayu / English', icon: 'globe' },
  ]
  const activeSection = settingsSections.find((item) => item.id === section)
  const connections = [
    { name:'Google Sheets', detail:'Content Library, Daily Planner and Integration Log', status:integrations.sheets ? 'Connected' : 'Not connected', icon:'file' },
    { name:'Google Drive', detail:'BRUTTI AI MARKETING SYSTEM and approved assets', status:integrations.drive ? 'Connected' : 'Not connected', icon:'image' },
    { name:'Notion', detail:'Product Database and BRUTTI DAILY CONTENT PLANNER sync through Apps Script', status:integrations.notion ? 'Connected' : 'Not connected', icon:'file' },
    { name:'Free AI Assist Mode', detail:'No-cost templates, ChatGPT prompt copy/paste and rule-based checks', status:'Ready', icon:'sparkles' },
    { name:'Meta / Facebook', detail:'Approved publishing; insights remain empty until data exists', status:integrations.meta ? 'Connected' : 'Not connected', icon:'chart' },
  ]
  const connect = async (event) => {
    event.preventDefault()
    setConnecting(true)
    try {
      await onConnect(accessKey, rememberDevice)
      setAccessKey('')
    } catch (error) {
      toast(error.message)
    } finally {
      setConnecting(false)
    }
  }
  return (
    <div className="page settings-page">
      <PageHeader title="Settings" description={activeSection ? activeSection.description : 'Choose a setting to review or update.'} />
      {section ? (
        <div className="settings-subhead">
          <button type="button" className="settings-back" onClick={() => setSection(null)} aria-label="Back"><Icon name="chevron" size={18}/><span>Back</span></button>
          <h2 className="settings-section-title">{activeSection?.title}</h2>
        </div>
      ) : null}
      {!section ? (
        <nav className="settings-list" aria-label="Settings">
          {settingsSections.filter((item) => (item.id !== 'access' || SHOW_SETTINGS_ACCESS) && (item.id !== 'github-save' || USE_GITHUB_AUTOSAVE)).map((item) => (
            <button type="button" className="settings-list-row" key={item.id} onClick={() => setSection(item.id)}>
              <span className="settings-list-icon"><Icon name={item.icon} size={22}/></span>
              <span className="settings-list-copy"><strong>{item.title}</strong><small>{item.description}</small></span>
              <Icon name="chevron" size={18}/>
            </button>
          ))}
        </nav>
      ) : null}
      <div className="settings-section-display" hidden={section !== 'display'}>
        <div className="settings-display-list">
          <div className="settings-display-row">
            <span className="settings-list-icon"><Icon name="sun" size={22}/></span>
            <span className="settings-list-copy"><strong>Brightness</strong><small>Adjust brightness of the app display</small></span>
            <label className="settings-brightness-control">
              <span className="settings-brightness-value">{brightness}</span>
              <input type="range" min={BRIGHTNESS_MIN} max={BRIGHTNESS_MAX} step="1" value={brightness} aria-label="Brightness" onChange={(event) => setBrightness(saveBrightness(event.target.value))} />
            </label>
          </div>
          <div className="settings-display-row">
            <span className="settings-list-icon"><Icon name="moon" size={22}/></span>
            <span className="settings-list-copy"><strong>Mode</strong><small>Choose light or dark appearance</small></span>
            <div className="settings-theme-slot" />
          </div>
        </div>
      </div>
      <div className="settings-section-access" hidden={section !== 'access' || !SHOW_SETTINGS_ACCESS}>
        {SHOW_GOOGLE_CONNECT ? <section className="panel cloud-access-panel">
        <div className="panel-heading"><div><span className="eyebrow">INTERNAL ACCESS</span><h3 className="system-copy-hidden">{workspaceActive ? 'Google workspace connected' : googleConfigured ? 'Enter the BRUTTI workspace key' : 'Apps Script deployment required'}</h3></div><span className={`status-chip ${workspaceActive ? 'connected' : 'pending'}`}><span/>{workspaceActive ? 'Connected' : 'Setup required'}</span></div>
        {workspaceActive ? <div className="cloud-session"><div><strong>BRUTTI Google operations</strong><p>Shared content, planner records, Drive assets and Free Assist tools are available.</p></div><div><button className="button secondary" onClick={onRefreshIntegrations}>Refresh status</button><button className="button danger-subtle" onClick={onDisconnect}>Disconnect</button></div></div> : googleConfigured ? <form className="cloud-login-form" onSubmit={connect}><label>Internal workspace key<input type="password" required value={accessKey} onChange={(event) => setAccessKey(event.target.value)} autoComplete="off" placeholder="Enter key for this session"/></label><label className="remember-device"><input type="checkbox" checked={rememberDevice} onChange={(event) => setRememberDevice(event.target.checked)} /> Remember this device</label><small className="settings-copy">Use this only on your own device. The workspace key will stay saved here until you disconnect.</small><button className="button primary" disabled={connecting}>{connecting ? 'Connecting…' : 'Connect Google workspace'}</button></form> : <p className="settings-copy">Deploy the included Apps Script and add its public deployment URL as VITE_APPS_SCRIPT_URL. No paid AI credential is required; Meta credentials remain optional in Apps Script Properties.</p>}
      </section> : <section className="panel cloud-access-panel"><div className="panel-heading"><div><span className="eyebrow">DATA</span><h3>Sumber data</h3></div><span className="status-chip connected"><span/>GitHub</span></div><p className="settings-copy">Data Meta, produk, KOL dan Marketing Tools dibaca daripada repo GitHub Brutti (brutti-hub-data) dan dikemas kini secara automatik setiap 6 jam. Nota planner dan content disimpan dalam peranti ini sahaja.</p></section>}
        <div className="settings-grid">
        <section className="panel"><div className="panel-heading"><div><span className="eyebrow">WORKFLOW RULES</span><h3>Review-first controls</h3></div></div><div className="setting-row"><div><strong>Human approval required</strong><p>Content must be approved before scheduling or publishing.</p></div><span className="switch on"><i/></span></div><div className="setting-row"><div><strong>Block unsupported facts</strong><p>Flag prices, promotions, delivery dates and KPI without sources.</p></div><span className="switch on"><i/></span></div><div className="setting-row"><div><strong>Facebook-only operations</strong><p>Other platforms remain disabled until data and connections exist.</p></div><span className="switch on"><i/></span></div></section>
        <section className="panel"><div className="panel-heading"><div><span className="eyebrow">{workspaceActive ? 'GOOGLE DATA' : 'LOCAL DATA'}</span><h3>{workspaceActive ? 'Shared internal workspace' : 'Browser workspace'}</h3></div></div><p className="settings-copy">{workspaceActive ? 'Content and planner edits are stored in BRUTTI Google Sheets. Assets remain in the existing Google Drive structure.' : 'Until Apps Script is connected, content and planner edits stay in this browser only.'}</p>{!workspaceActive ? <button className="button danger" onClick={resetWorkspace}><Icon name="trash"/>Reset local demo data</button> : null}<div className="logo-pending"><div className="logo-mark brutti-logo-forced" data-brutti-static-logo="true" data-brutti-official-logo="true" style={{ padding: 0, overflow: 'hidden', background: '#fff' }}><img className="brutti-static-brand-logo" src={`${import.meta.env.BASE_URL}icons/brutti-official-logo.svg`} alt="BRUTTI" style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} /></div><div><strong>Drive-first assets</strong><p>Official logo and product files remain in their approved BRUTTI Drive folders.</p></div></div></section>
      </div>
        <div className="settings-access-slot"></div>
      </div>
      <div className="settings-section-github-save" hidden={section !== 'github-save' || !USE_GITHUB_AUTOSAVE}>
        <GithubSaveSettings toast={toast} onCollectLocalEdits={onCollectLocalEdits} />
      </div>
      <div className="settings-section-notification" hidden={section !== 'notification'}>
        {SHOW_LEGACY_NOTIFICATION_PANEL ? <section className="panel settings-notification-panel"><div className="panel-heading"><div><span className="eyebrow">ACTION CENTER</span><h3>Reminders</h3></div></div><p className="settings-copy">Reminders for review, today’s plan and workspace connection appear in the bell at the top of the app.</p></section> : null}
        <NotificationSettingsCard />
      </div>
      <div className="settings-section-language" hidden={section !== 'language'}>
        <div className="settings-language-slot"></div>
      </div>
      <div className="settings-section-integrations" hidden={!SHOW_SETTINGS_INTEGRATIONS}>
        <section className="panel settings-panel"><div className="panel-heading"><div><span className="eyebrow">INTEGRATIONS</span><h3 className="system-copy-hidden">Connection status</h3></div><span className={`status-chip ${workspaceActive ? 'connected' : 'local'}`}><span/>{workspaceActive ? 'Google mode' : 'Local fallback'}</span></div><div className="connections-list">{connections.map((connection) => <article key={connection.name}><div className="connection-icon"><Icon name={connection.icon}/></div><div><strong>{connection.name}</strong><p className="system-copy-hidden">{connection.detail}</p></div><StatusPill>{connection.status}</StatusPill><button className="button secondary small" onClick={() => toast(connection.status === 'Connected' || connection.status === 'Ready' ? `${connection.name} is ready.` : `${connection.name} still needs configuration in Apps Script Properties.`)}>Check</button></article>)}</div></section>
      </div>
    </div>
  )
}

function ContentEditor({ item, onClose, onSave, toast, workspaceActive }) {
  const [draft, setDraft] = useState(item)
  const update = (field) => (event) => setDraft((current) => ({ ...current, [field]: event.target.value }))
  const act = (stage, message) => { const next = { ...draft, stage, aiReview: stage === 'Approved' || stage === 'Published' ? 'Rule Check Passed' : 'Human Review Required', updatedAt:formatTimestamp() }; setDraft(next); onSave(next); toast(message) }
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal content-modal" role="dialog" aria-modal="true" aria-label="Edit content">
        <div className="modal-head"><div><span className="eyebrow">CONTENT REVIEW</span><h2>{draft.title}</h2></div><button className="icon-button" onClick={onClose}><Icon name="close"/></button></div>
        <div className="content-meta"><StatusPill>{draft.stage}</StatusPill><span>{draft.platform}</span><span>{draft.product}</span>{draft.assetName ? <span>Visual: {draft.assetName}</span> : null}</div>
        <label>Title<input value={draft.title} onChange={update('title')}/></label>
        <div className="two-fields"><label>Content type<select value={draft.type} onChange={update('type')}><option>Brand Awareness</option><option>Product Highlight</option><option>Educational</option><option>Behind the Scenes</option></select></label><label>Workflow stage<select value={draft.stage} onChange={update('stage')}>{[...pipelineStages,'Rejected'].map((stage) => <option key={stage}>{stage}</option>)}</select></label></div>
        <label>Content<textarea rows="12" value={draft.copy} onChange={update('copy')}/></label>
        <div className="modal-guardrail"><Icon name="alert"/><span>Check price, availability, delivery dates, dimensions and claims before approval.</span></div>
        <div className="modal-action-groups"><div><button className="button danger-subtle" onClick={() => act('Rejected','Content rejected and returned for revision.')}>Reject</button><button className="button secondary" onClick={() => { onSave({...draft, updatedAt:formatTimestamp()}); toast('Edits saved.') }}>Save edits</button></div><div><button className="button secondary" onClick={() => act('Approved','Content approved for scheduling.')}>Approve</button><button className="button secondary" type="button" disabled title="Facebook publishing is currently deferred">Facebook publishing deferred</button></div></div>
      </div>
    </div>
  )
}

// Hidden (Michelle, 26 Nov): Content type, Channel and Product fields in the plan form. Set to true to show them again.
const SHOW_PLAN_TYPE_CHANNEL_PRODUCT = false

function PlanEditor({ item, onClose, onSave, onDelete, productOptions }) {
  const [draft, setDraft] = useState(item)
  const [parts, setParts] = useState(() => parsePlanObjective(item.objective))
  const update = (field) => (event) => setDraft((current) => ({ ...current, [field]: event.target.value }))
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <form className="modal plan-modal" onSubmit={(event) => { event.preventDefault(); const type = normalizePlanItemType(draft.status) || draft.status || DEFAULT_PLAN_ITEM_TYPE; onSave(withPlanItemType({ ...draft, objective: buildPlanObjective({ ...parts, kind: type }) }, type)) }}>
        <div className="modal-head"><div><span className="eyebrow">CAMPAIGN PLANNER</span><h2>{draft.id ? 'Edit content plan' : 'Add content plan'}</h2></div><button type="button" className="icon-button" onClick={onClose}><Icon name="close"/></button></div>
        <label>Plan title<input required value={draft.title} onChange={update('title')} placeholder="e.g. AHTAM XL product highlight"/></label>
        <div className="two-fields"><label>Date<HubDatePicker required value={draft.date} onChange={(next) => setDraft((current) => ({ ...current, date: next }))}/></label><label>Type<select aria-label="Type" value={normalizePlanItemType(draft.status) || draft.status || DEFAULT_PLAN_ITEM_TYPE} onChange={update('status')}>{planTypeSelectOptions(draft.status).map((type) => <option key={type}>{type}</option>)}</select></label></div>
        {SHOW_PLAN_TYPE_CHANNEL_PRODUCT ? <><div className="two-fields"><label>Content type<select value={draft.type} onChange={update('type')}><option>Brand Awareness</option><option>Product Highlight</option><option>Educational</option><option>Behind the Scenes</option><option>Customer Story</option></select></label><label>Channel<select value={draft.channel} onChange={update('channel')}><option>Facebook</option></select></label></div>
        <label>Product<select value={draft.product} onChange={update('product')}><option>General / No Product</option>{productOptions.map((product) => <option key={product.id || product.name} value={product.name}>{product.name}</option>)}</select></label></> : null}
        {!SHOW_PLAN_TYPE_CHANNEL_PRODUCT ? <><label>Notes<textarea rows="4" value={parts.note} onChange={(event) => setParts((current) => ({ ...current, note: event.target.value }))} data-user-content/></label><PlannerChecklist items={parts.items} onChange={(items) => setParts((current) => ({ ...current, items }))}/></> : null}
        <div className="modal-actions"><div>{draft.id ? <button type="button" className="button danger-subtle" onClick={() => onDelete(draft.id)}>Delete</button> : null}</div><div><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button className="button primary" type="submit">Save plan</button></div></div>
      </form>
    </div>
  )
}

function App() {
  // Warm secondary tools after the initial render so previously visited/PWA
  // sessions can retain these chunks offline without delaying the Dashboard.
  useEffect(() => {
    if (navigator.onLine === false || navigator.connection?.saveData) return
    const warm = () => {
      void Promise.allSettled([
        loadBmCaptionStudio(), loadKolSabahDirectory(),
        loadBuntingBillboardDirectory(), loadFilesHub(),
      ])
    }
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warm, { timeout: 3000 })
      return () => window.cancelIdleCallback(id)
    }
    const id = window.setTimeout(warm, 1800)
    return () => window.clearTimeout(id)
  }, [])

  const [page, setCurrentPage] = useState(() => {
    const requested = new URLSearchParams(window.location.search).get('page')
    return navigation.some((item) => item.id === requested) ? requested : 'dashboard'
  })
  const setPage = useCallback((id) => {
    if (!navigation.some((item) => item.id === id)) return
    // Remember this tab's current page in the URL before rendering it.
    // Preserve unrelated query parameters and the existing deployment path.
    const url = new URL(window.location.href)
    url.searchParams.set('page', id)
    window.history.replaceState(window.history.state, '', url.href)
    setCurrentPage(id)
  }, [])
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [content, setContent] = useStoredState('brutti-content-v2', initialContent)
  const [plans, setPlans] = useStoredState('brutti-plans-v2', initialPlans)
  const [activeContent, setActiveContent] = useState(null)
  const [activePlan, setActivePlan] = useState(null)
  const [openPlanId, setOpenPlanId] = useState(null)
  const [openCampaignId, setOpenCampaignId] = useState(null)
  const studioContentRef = useRef(content)
  studioContentRef.current = content
  const [toastMessage, setToastMessage] = useState('')
  const toastTimer = useRef(null)
  const [generator, setGenerator] = useState({ title:'', platform:'Facebook', type:'Behind the Scenes', product:'General / No Product', language:'Bahasa Melayu', tone:'Brutti Sabahan Casual', length:'short', brief:'', includeHashtags:true, driveFileId:'', assetName:'', driveLink:'' })
  const [productData, setProductData] = useState(products)
  const [productSnapshot, setProductSnapshot] = useState(null)
  const [productSyncMetadata, setProductSyncMetadata] = useState({ pending: [], receipts: [] })
  const [customProducts, setCustomProducts, productDraftError] = useProductDraftState('brutti-product-references-v1')
  const [deletedProductIds, setDeletedProductIds, deletedDraftError] = useProductDraftState('brutti-product-deleted-v1')
  const [sharedProductReferences, setSharedProductReferences] = useState([])
  const [syncingProducts, setSyncingProducts] = useState(false)
  const [output, setOutput] = useState('')
  const [workspaceActive, setWorkspaceActive] = useState(false)
  const [integrations, setIntegrations] = useState({ appsScript:false, sheets:false, drive:false, notion:false, meta:false })
  // Checked before the first save so a device that already has notes is never overwritten.
  const [seedNeeded] = useState(() => (USE_GITHUB_DATA ? { plans: deviceListNeedsSeed('brutti-plans-v2', initialPlans), content: deviceListNeedsSeed('brutti-content-v2', initialContent) } : { plans: false, content: false }))
  // Phone push: send the small reminder snapshot after planner saves/deletes and on app open.
  useEffect(() => { schedulePlannerSync() }, [plans])
  // Shared Calendar Planner: same tasks on every device (Worker KV, workspace key).
  const plansRef = useRef(plans)
  useEffect(() => { plansRef.current = plans; plannerSync(initialPlans).noteLocalChange(plans) }, [plans])
  useEffect(() => plannerSync(initialPlans).start({ getPlans: () => plansRef.current, applyPlans: (update) => setPlans(update) }), [setPlans])
  // Shared Content Studio: same content records on laptop and phone (Worker KV).
  const sharedStudioContentRef = useRef(content)
  useEffect(() => { sharedStudioContentRef.current = content; contentSync(initialContent).noteLocalChange(content) }, [content])
  useEffect(() => contentSync(initialContent).start({
    // Read the saved list so edits written straight to localStorage are picked up too.
    getItems: () => {
      try {
        const stored = JSON.parse(window.localStorage.getItem('brutti-content-v2') || 'null')
        if (Array.isArray(stored)) return stored
      } catch { /* fall back to the in-memory list */ }
      return sharedStudioContentRef.current
    },
    applyItems: (payload) => setContent((current) => {
      let base = current
      try {
        const stored = JSON.parse(window.localStorage.getItem('brutti-content-v2') || 'null')
        if (Array.isArray(stored)) base = stored
      } catch { /* use state */ }
      const next = mergeSharedIntoLocal(base, payload)
      return next.length === current.length && next.every((row, index) => row === current[index]) ? current : next
    }),
  }), [setContent])
  // Shared Idea Vault: same saved ideas on laptop and phone (Worker KV).
  useEffect(() => {
    const sync = ideaSync()
    const stop = sync.start({ getItems: () => readLocalIdeas(), applyItems: (payload) => applyIdeaShared(payload) })
    const onLocal = (event) => { if (event.detail?.source !== 'sync') sync.noteLocalChange(readLocalIdeas()) }
    window.addEventListener(IDEAS_CHANGED_EVENT, onLocal)
    return () => { stop(); window.removeEventListener(IDEAS_CHANGED_EVENT, onLocal) }
  }, [])
  // Shared workspace notes (Content Direction, KOL approach picks, Asset Library metadata).
  useEffect(() => {
    const sync = workspaceNotesSync()
    const stop = sync.start({ getItems: () => readLocalWorkspaceNotes(), applyItems: (payload) => applyWorkspaceNotesShared(payload) })
    const onLocal = (event) => { if (event.detail?.source !== 'sync') sync.noteLocalChange(readLocalWorkspaceNotes()) }
    window.addEventListener(WORKSPACE_NOTES_CHANGED_EVENT, onLocal)
    return () => { stop(); window.removeEventListener(WORKSPACE_NOTES_CHANGED_EVENT, onLocal) }
  }, [])
  // Shared Files Hub: start on any page so laptop folders upload even if Files is not open.
  useEffect(() => filesSync().start({
    getItems: () => listHubMeta(),
    applyShared: (payload) => applyHubShared(payload),
    readBlob: hubFileDataUrl,
  }), [])
  useEffect(() => campaignSync().start({
    getItems: () => loadMarketingCampaigns(),
    applyShared: applyCampaignShared,
    readPhotos: readCampaignPhotos,
  }), [])

  const toast = useCallback((message) => {
    setToastMessage(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToastMessage(''), 3200)
  }, [])
  // Surface a planner share failure once (401/network). 404 retries quietly after a short wait.
  useEffect(() => {
    let last = ''
    const onSync = () => {
      const error = plannerSync(initialPlans).state().lastError || ''
      if (error && error !== last) toast('Calendar planner belum dapat sync sekarang. Hub akan cuba lagi sendiri.')
      last = error
    }
    window.addEventListener(PLANNER_SYNC_EVENT, onSync)
    return () => window.removeEventListener(PLANNER_SYNC_EVENT, onSync)
  }, [toast])
  useEffect(() => {
    let last = ''
    const onSync = () => {
      const error = filesSync().state().lastError || ''
      if (error && error !== last) toast('Files belum dapat sync sekarang. Hub akan cuba lagi sendiri.')
      last = error
    }
    window.addEventListener(FILES_SYNC_EVENT, onSync)
    return () => window.removeEventListener(FILES_SYNC_EVENT, onSync)
  }, [toast])

  useEffect(() => () => window.clearTimeout(toastTimer.current), [])
  useEffect(() => {
    const onOpen = (event) => {
      const target = event.detail || {}
      if (target.page) {
        setPage(target.page)
        window.scrollTo({ top: 0 })
      }
      if (target.kind === 'plan' && target.id != null) {
        setActiveContent(null)
        setActivePlan(null)
        setOpenPlanId(target.id)
      } else if (target.kind === 'content' && target.id != null) {
        const item = studioContentRef.current.find((entry) => String(entry.id) === String(target.id))
        setActivePlan(null)
        if (item) setActiveContent(item)
      } else if (target.kind === 'campaign' && target.id != null) {
        setActiveContent(null)
        setActivePlan(null)
        setOpenCampaignId(target.id)
      }
    }
    window.addEventListener(OPEN_HUB_ITEM_EVENT, onOpen)
    return () => window.removeEventListener(OPEN_HUB_ITEM_EVENT, onOpen)
  }, [setPage])
  // Phone notification tap: open the exact planner item once the planner has it (waits a few
  // seconds for the shared planner to sync, then says so instead of failing silently).
  const [notificationItem, setNotificationItem] = useState(null)
  useEffect(() => startNotificationDeepLink((id) => setNotificationItem({ id, at: Date.now() })), [])
  useEffect(() => {
    if (!notificationItem) return undefined
    if (plans.some((plan) => String(plan.id) === String(notificationItem.id))) {
      openHubItem({ page: 'planner', kind: 'plan', id: notificationItem.id })
      setNotificationItem(null)
      return undefined
    }
    const timer = window.setTimeout(() => {
      toast('Task dari notification tu ndak jumpa. Mungkin sudah dipadam, atau belum sempat sync.')
      setNotificationItem(null)
    }, Math.max(0, notificationItem.at + NOT_FOUND_WAIT_MS - Date.now()))
    return () => window.clearTimeout(timer)
  }, [notificationItem, plans, toast])
  useEffect(() => {
    if (productDraftError || deletedDraftError) toast(productDraftError || deletedDraftError)
  }, [productDraftError, deletedDraftError, toast])

  useEffect(() => {
    const run = () => {
      flushGithubSaveQueue().then((result) => {
        if (result?.ok && result.flushed) toast('Saved to GitHub')
      })
    }
    run()
    const onOnline = () => run()
    window.addEventListener('online', onOnline)
    window.addEventListener('focus', onOnline)
    const timer = window.setInterval(run, 60000)
    return () => {
      window.removeEventListener('online', onOnline)
      window.removeEventListener('focus', onOnline)
      window.clearInterval(timer)
    }
  }, [toast])

  // Pull the shared catalog while open, on focus, after writes, and on reconnect.
  useEffect(() => {
    if (!USE_GITHUB_DATA || workspaceActive) return undefined
    let cancelled = false
    let refreshing = false
    const pull = async () => {
      if (refreshing || cancelled) return
      refreshing = true
      try {
        const snapshot = await loadLiveProductSnapshot()
        if (!cancelled) setProductSnapshot(current => current?.exportedAt && snapshot.exportedAt && Date.parse(current.exportedAt) >= Date.parse(snapshot.exportedAt) ? current : snapshot)
      } catch { /* Keep last successful snapshot; never replace it with demo data. */ }
      finally { refreshing = false }
    }
    const metadata = async () => {
      try { const next = await readProductSyncMetadata(); if (!cancelled) setProductSyncMetadata(current => JSON.stringify(current) === JSON.stringify(next) ? current : next) }
      catch { /* Autosave control reports storage errors. */ }
    }
    const sync = () => { metadata(); pull() }
    const visibility = () => { if (document.visibilityState === 'visible') sync() }
    sync()
    // Poll more frequently while visible so a second device sees newly saved
    // product photos sooner. Hidden tabs rely on the immediate visibility/focus pull.
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') sync()
    }, 8000)
    window.addEventListener('focus', sync)
    window.addEventListener('online', sync)
    window.addEventListener(PRODUCT_SYNC_EVENT, sync)
    window.addEventListener(QUEUE_EVENT, metadata)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      cancelled = true
      window.clearInterval(timer)
      window.removeEventListener('focus', sync)
      window.removeEventListener('online', sync)
      window.removeEventListener(PRODUCT_SYNC_EVENT, sync)
      window.removeEventListener(QUEUE_EVENT, metadata)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [workspaceActive])

  // Planner/content retain their existing device-local behavior.
  useEffect(() => {
    if (!USE_GITHUB_DATA) return undefined
    let cancelled = false
    // When GitHub save is set up, the shared Worker planner is the source of truth.
    // Do not seed from public planner.json — that can race with the first pull.
    if (seedNeeded.plans && !isGithubAutosaveActive()) loadGitHubSeed('plans').then((list) => { if (cancelled) return; markDeviceListSeeded('brutti-plans-v2'); if (list.length) setPlans((current) => (deviceListNeedsSeedNow(current, initialPlans) ? list : current)) }).catch(() => {})
    if (seedNeeded.content) loadGitHubSeed('content').then((list) => { if (cancelled) return; markDeviceListSeeded('brutti-content-v2'); if (list.length) setContent((current) => (deviceListNeedsSeedNow(current, initialContent) ? list : current)) }).catch(() => {})
    return () => { cancelled = true }
  }, [seedNeeded, setPlans, setContent])

  const refreshIntegrations = useCallback(async () => {
    if (!hasWorkspaceKey()) {
      setIntegrations({ appsScript:false, sheets:false, drive:false, notion:false, meta:false })
      return
    }
    try {
      setIntegrations(await callMarketingApi('integration_status'))
    } catch (error) {
      toast(error.message)
    }
  }, [toast])

  useEffect(() => {
    if (!googleConfigured || !hasWorkspaceKey()) return undefined
    let mounted = true
    Promise.all([callMarketingApi('integration_status'), loadWorkspace()])
      .then(([status, workspace]) => {
        if (!mounted) return
        setIntegrations(status)
        setContent(workspace.content || [])
        setPlans(workspace.plans || [])
        setProductData(workspace.products?.length ? workspace.products : products)
        setSharedProductReferences(workspace.references || [])
        setWorkspaceActive(true)
      })
      .catch((error) => { clearWorkspaceKey(); toast(error.message) })
    return () => { mounted = false }
  }, [setContent, setPlans, toast])

  // Keep laptop and phone in step: reload Sheet data when the app comes back into view and every minute while open.
  useEffect(() => {
    if (!workspaceActive) return undefined
    let busy = false
    const refresh = async () => {
      if (busy || document.visibilityState !== 'visible' || activePlan || activeContent) return
      busy = true
      try {
        const workspace = await loadWorkspace()
        setContent(workspace.content || [])
        setPlans(workspace.plans || [])
        if (workspace.products?.length) setProductData(workspace.products)
        setSharedProductReferences(workspace.references || [])
      } catch {
        // Keep showing current data; the next refresh will try again.
      } finally {
        busy = false
      }
    }
    const onVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', refresh)
    const timer = window.setInterval(refresh, 60 * 1000)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', refresh)
      window.clearInterval(timer)
    }
  }, [workspaceActive, activePlan, activeContent, setContent, setPlans])

  const connectWorkspace = async (accessKey, rememberDevice = false) => {
    setWorkspaceKey(accessKey, rememberDevice)
    try {
      const [status, workspace] = await Promise.all([callMarketingApi('integration_status'), loadWorkspace()])
      setIntegrations(status)
      setContent(workspace.content || [])
      setPlans(workspace.plans || [])
      setProductData(workspace.products?.length ? workspace.products : products)
      setSharedProductReferences(workspace.references || [])
      setWorkspaceActive(true)
      toast('BRUTTI Google workspace connected.')
    } catch (error) {
      clearWorkspaceKey()
      throw error
    }
  }

  const disconnectWorkspace = () => {
    clearWorkspaceKey()
    clearMetaDashboardSnapshot()
    setWorkspaceActive(false)
    setIntegrations({ appsScript:false, sheets:false, drive:false, notion:false, meta:false })
    setContent(initialContent)
    setPlans(initialPlans)
    setProductData(products)
    setSharedProductReferences([])
    toast('Google workspace disconnected. Local preview mode restored.')
  }

  const generate = () => {
    if (!generator.title.trim() || !generator.brief.trim()) { toast('Add a title and verified facts first.'); return }
    setOutput(buildSmartDraft(generator))
    toast('Brutti-style caption generated. Use Smart Rewrite to refine it inside this website.')
  }

  const saveGeneratedDraft = async () => {
    if (!output) return
    const checks = getRuleChecks(output, generator.brief, generator.length)
    const passed = checks.filter((check) => !check.review).every((check) => check.pass)
    let item = { id:workspaceActive ? crypto.randomUUID() : Date.now(), title:generator.title, platform:generator.platform, type:generator.type, product:generator.product, language:generator.language, tone:generator.tone, aiReview:passed ? 'Rule Check Passed' : 'Human Review Required', stage:'Draft', updatedAt:formatTimestamp(), copy:output, driveFileId:generator.driveFileId || '', assetName:generator.assetName || '', driveLink:generator.driveLink || '' }
    try {
      if (workspaceActive) item = await saveGoogleContent(item)
      setContent((items) => [item, ...items])
      toast(SHOW_GOOGLE_WORKSPACE_PROMPTS ? (workspaceActive ? 'Draft saved to the BRUTTI Google Sheet.' : 'Draft saved in this browser.') : 'Saved successfully')
      setOutput('')
    } catch (error) {
      toast(error.message)
    }
  }

  const productView = useMemo(() => reconcileProducts({
    shared: !workspaceActive && productSnapshot ? productSnapshot.products.map(row => ({ ...row, sharedSnapshotRevision: productSnapshot.exportedAt })) : sanitizeRecordList(productData),
    drafts: [...sanitizeRecordList(sharedProductReferences), ...sanitizeRecordList(customProducts)],
    pending: productSyncMetadata.pending,
    receipts: productSyncMetadata.receipts,
    localDeleted: sanitizeIdList(deletedProductIds),
    authoritative: Boolean(!workspaceActive && productSnapshot),
    exportedAt: productSnapshot?.exportedAt,
  }), [workspaceActive, productSnapshot, productData, sharedProductReferences, customProducts, deletedProductIds, productSyncMetadata])
  const allProductData = productView.products

  const localDraftMigration = useRef(null)
  useEffect(() => {
    if (!USE_GITHUB_AUTOSAVE || workspaceActive || !productSnapshot) return undefined
    if (!isGithubAutosaveActive()) return undefined
    let cancelled = false
    const run = async () => {
      if (localDraftMigration.current) {
        try { await localDraftMigration.current } catch { /* previous pass already recorded failure */ }
      }
      if (cancelled) return
      const work = (async () => {
        const drafts = sanitizeRecordList(await updateProductDraft('brutti-product-references-v1', []))
        if (cancelled) return
        const draftIds = new Set(drafts.map((row) => String(row.id || '')).filter(Boolean))
        const result = await migrateLocalOnlyProducts({
          configured: isGithubAutosaveActive(),
          products: productView.products.filter((product) => draftIds.has(String(product.id || ''))),
          shared: productSnapshot.products,
          pending: productSyncMetadata.pending,
          receipts: productSyncMetadata.receipts,
          storage: window.localStorage,
          history: readMigrationHistory(window.localStorage),
          canonicalName: canonicalProductKey,
          loadShared: async () => {
            const snapshot = await loadLiveProductSnapshot()
            return snapshot?.products || []
          },
          rememberDraft: async (prepared) => {
            await setCustomProducts((items) => {
              const list = sanitizeRecordList(items)
              return list.some((item) => item.id === prepared.id)
                ? list.map((item) => item.id === prepared.id ? { ...item, syncDraftRevision: prepared.syncDraftRevision, syncProtected: prepared.syncProtected, syncBaseGallery: prepared.syncBaseGallery } : item)
                : list
            })
          },
          queueSave: async (product) => queueGithubProductSave(product, { flush: false, migration: true }),
        })
        if (cancelled || !result.queued) return
        const outcome = await flushGithubSaveQueue()
        window.dispatchEvent(new CustomEvent(PRODUCT_SYNC_EVENT))
        notifyGithubSaveResult(toast, outcome)
      })()
      localDraftMigration.current = work
      try { await work } finally { if (localDraftMigration.current === work) localDraftMigration.current = null }
    }
    run()
    return () => { cancelled = true }
  }, [workspaceActive, productSnapshot, productView, productSyncMetadata, setCustomProducts, toast])

  const queueProductChange = async (queue, product) => {
    const result = await queue(product, { flush: false })
    if (!result.queued) throw result.error || new Error('Could not queue the change. Please retry.')
    toast('Saved on this device, waiting for GitHub')
    flushGithubSaveQueue().then((outcome) => notifyGithubSaveResult(toast, outcome))
  }
  const deleteProductLocally = async (product) => {
    const id = String(product?.id || '')
    if (!id) return
    try {
      await setDeletedProductIds((ids) => {
        const list = sanitizeIdList(ids)
        return list.includes(id) ? list : [...list, id]
      })
      if (USE_GITHUB_AUTOSAVE) await queueProductChange(queueGithubProductDelete, product)
      else toast('Deleted successfully')
      return true
    } catch (error) { toast(error.message); return false }
  }
  const exportLocalProductEdits = () => {
    const result = downloadLocalProductEdits({
      edits: sanitizeRecordList(customProducts),
      deletedIds: sanitizeIdList(deletedProductIds),
      catalog: [...sanitizeRecordList(productData), ...catalogProductRecords],
    })
    toast(result.message)
  }
  const saveProductReference = async (reference) => {
    // Editing an existing library product (from products.json or the catalog): keep its ID and every field the form does not show,
    // and store the change as a local IndexedDB override before queuing GitHub sync.
    if (reference.baseProduct) {
      const base = reference.baseProduct
      const edited = {
        ...base,
        id: base.id || `edited-${Date.now()}`,
        name: reference.name,
        category: reference.category,
        location: reference.location || base.location || '',
        notes: reference.notes || '',
        dimensions: reference.dimensions || '',
        material: reference.material || '',
        // Price stays in this browser's edit store only. It is never written to products.json or the data repo.
        price: reference.price || '',
        isEdited: true,
        syncDraftRevision: globalThis.crypto?.randomUUID?.() || String(Date.now()),
        syncProtected: true,
        syncBaseGallery: base.syncBaseGallery && base.galleryChanged && !base.syncRecoveryNeeded ? base.syncBaseGallery : { cover: base.imageUrl || '', extras: base.extraImageUrls || [] },
        syncBaseDraftRevision: base.galleryChanged && !base.syncRecoveryNeeded ? (base.syncDraftRevision || '') : '',
        galleryChanged: Boolean(reference.galleryChanged),
      }
      // "Older edit needs review" is a display flag, never part of the saved draft.
      delete edited.syncRecoveryNeeded
      const staleParkedJobId = edited.syncRecoveryJobId
      delete edited.syncRecoveryJobId
      if (reference.galleryChanged) {
        const cover = reference.imageDataUrl || reference.existingImageUrl || ''
        const remote = reference.extraImageUrls || []
        const local = normalizeExtraImageIds(reference.extraImageIds)
        Object.assign(edited, {
          imageDataUrl: cover.startsWith('data:') ? cover : '',
          imageUrl: cover.startsWith('data:') ? '' : cover,
          imageName: reference.imageName || '',
          extraImageUrls: remote,
          extraImageIds: local,
          galleryChanged: true,
          galleryCleared: !cover && !remote.length && !local.length,
          photoConfirmed: Boolean(cover || remote.length || local.length),
        })
      }
      await setCustomProducts((items) => {
        const list = sanitizeRecordList(items)
        return list.some((item) => item.id === edited.id) ? list.map((item) => item.id === edited.id ? edited : item) : [edited, ...list]
      })
      if (USE_GITHUB_AUTOSAVE) {
        // Saving the flagged card replaces the old parked photo edit, even when nothing changed.
        // The old edit is archived on this device; nothing is written to GitHub for it.
        if (staleParkedJobId) await discardParkedGalleryJobs({ queueIds: [staleParkedJobId], reason: 'superseded-by-card-save' }).catch(() => {})
        await queueProductChange(queueGithubProductSave, edited)
      } else {
        toast('Saved successfully')
      }
      return edited
    }
    const localItem = {
      id: reference.id || `reference-${Date.now()}`,
      name: reference.name,
      category: reference.category,
      // Price is local-only; this object is written to IndexedDB, not to products.json.
      price: reference.price || '',
      material: reference.material || '',
      dimensions: reference.dimensions || '',
      notes: reference.notes || '',
      sourceStatus: 'Saved reference',
      photoConfirmed: Boolean(reference.imageDataUrl || reference.existingImageUrl),
      imageDataUrl: reference.imageDataUrl || (String(reference.existingImageUrl || '').startsWith('data:') ? reference.existingImageUrl : ''),
      imageUrl: String(reference.existingImageUrl || '').startsWith('data:') ? '' : reference.existingImageUrl || '',
      imageName: reference.imageName || '',
      extraImageIds: normalizeExtraImageIds(reference.extraImageIds),
      extraImageUrls: reference.extraImageUrls || [],
      galleryChanged: Boolean(reference.galleryChanged),
      galleryCleared: Boolean(reference.galleryChanged && !reference.imageDataUrl && !reference.existingImageUrl && !(reference.extraImageUrls || []).length && !normalizeExtraImageIds(reference.extraImageIds).length),
      driveFileId: reference.driveFileId || '',
      driveUrl: reference.driveUrl || '',
      isReference: true,
      isRemoteReference: false,
      syncDraftRevision: globalThis.crypto?.randomUUID?.() || String(Date.now()),
      syncProtected: true,
      syncBaseGallery: { cover: '', extras: [] },
    }
    try {
      if (workspaceActive) {
        const { price: _localPrice, extraImageIds: extrasToKeep, ...referenceForSheet } = reference
        const saved = await saveGoogleProductReference(referenceForSheet)
        const savedWithExtras = { ...saved, extraImageIds: normalizeExtraImageIds(extrasToKeep) }
        setSharedProductReferences((items) => reference.id ? items.map((item) => item.id === savedWithExtras.id ? savedWithExtras : item) : [savedWithExtras, ...items])
        toast(SHOW_GOOGLE_WORKSPACE_PROMPTS ? (reference.id ? 'Shared kiosk / project reference updated.' : 'Kiosk / project reference saved to Google Sheet and Drive.') : 'Saved successfully')
        return saved
      }
      await setCustomProducts((items) => {
        const list = sanitizeRecordList(items)
        return list.some((item) => item.id === localItem.id) ? list.map((item) => item.id === localItem.id ? localItem : item) : [localItem, ...list]
      })
      if (USE_GITHUB_AUTOSAVE) {
        await queueProductChange(queueGithubProductSave, localItem)
      } else {
        toast(SHOW_GOOGLE_WORKSPACE_PROMPTS ? 'Reference saved in this browser. Connect Google Workspace to share it with the team.' : 'Saved successfully')
      }
      return localItem
    } catch (error) {
      toast(error.message)
      throw error
    }
  }
  const newContent = () => { setPage('studio'); setOutput(''); window.scrollTo(0, 0) }
  const openNewPlan = (date = localDateKey(), idea) => setActivePlan({ id:null, title:idea?.title || '', date:date || localDateKey(), channel:'Facebook', type:idea?.pillar?.includes('Educational') ? 'Educational' : 'Brand Awareness', status:DEFAULT_PLAN_ITEM_TYPE, noteKind:DEFAULT_PLAN_ITEM_TYPE, product:'General / No Product' })
  const savePlan = async (plan) => {
    let next = withPlanItemType(plan.id ? plan : {...plan,id:workspaceActive ? crypto.randomUUID() : Date.now()})
    try {
      if (workspaceActive) next = await saveGooglePlan(next)
      setPlans((items) => plan.id ? items.map((item) => item.id === plan.id ? next : item) : [...items, next])
      setActivePlan(null)
      if (SHOW_PLANNER_SAVE_TOAST) toast(workspaceActive ? 'Planner saved to BRUTTI DAILY CONTENT PLANNER.' : 'Planner updated locally.')
      return true
    } catch (error) { toast(error.message); return false }
  }
  const deletePlan = async (id) => {
    try {
      if (workspaceActive) await deleteGooglePlan(id)
      setPlans((items) => items.filter((item) => item.id !== id))
      setActivePlan(null)
      if (SHOW_PLANNER_SAVE_TOAST) toast('Plan deleted.')
    } catch (error) { toast(error.message) }
  }
  const saveContent = async (item) => {
    try {
      const next = workspaceActive ? await saveGoogleContent(item) : item
      setContent((items) => items.map((current) => current.id === item.id ? next : current))
      setActiveContent(next)
    } catch (error) { toast(error.message) }
  }
  const deleteContent = async (id) => {
    try {
      if (workspaceActive) await deleteGoogleContent(id)
      setContent((items) => items.filter((item) => item.id !== id))
      toast('Content deleted.')
    } catch (error) { toast(error.message) }
  }
  const useProduct = (product) => {
    const details = [product.price, product.material, product.dimensions, product.colour].filter(Boolean).join('; ')
    const visualUrl = preferRepoWebp(primaryLibraryPhoto(product, '', null).src || product.existingImageUrl || '', product)
    const visualName = visualUrl ? `${product.name} · Product Library visual` : ''
    setGenerator((form) => ({
      ...form,
      product: product.name,
      title: `${product.name} – Product Highlight`,
      type: 'Product Highlight',
      brief: details || form.brief,
      assetName: visualName || form.assetName,
      driveLink: visualUrl || form.driveLink,
    }))
    setPage('studio')
    setOutput('')
    window.scrollTo({top:0})
    toast(visualUrl ? `${product.name} dan visual Product Library sudah disambungkan.` : `${product.name} sudah dipilih untuk draft.`)
  }
  const useAsset = (asset) => { setGenerator((form) => ({...form, driveFileId:asset.id || '', assetName:asset.name || '', driveLink:asset.url || ''})); setPage('studio'); setOutput(''); window.scrollTo({top:0}); toast(`${asset.name} attached to the next content draft.`) }
  const usePerformanceIdea = (idea) => { const sourceCaption = String(idea.post?.message || '').trim(); const sourceBrief = [`CONTENT DIRECTION: ${idea.direction}`, `OBJECTIVE: ${idea.objective}`, `SOURCE PERFORMANCE: ${idea.source}`, `FORMAT: ${idea.format}`, sourceCaption ? `SOURCE CAPTION (preserve verified facts, improve wording; do not invent details): ${sourceCaption}` : 'SOURCE CAPTION: No caption returned; use only the verified direction above.', 'VOICE LOCK: Brutti Soul — natural Sabah Malay, warm, human, lightly conversational, never generic or over-selling.']; setGenerator((form) => ({ ...form, title: idea.title, type: idea.format.includes('pendidikan') ? 'Educational' : 'Brand Awareness', tone: 'Brutti Sabahan Casual', brief: sourceBrief.join('\n') })); setPage('studio'); setOutput(''); window.scrollTo(0, 0); toast('Idea + caption asal dimuatkan ke Content Studio untuk diolah ikut Brutti Soul.'); }
  const syncProducts = async () => { setSyncingProducts(true); try { const result = await syncNotionProducts(); setProductData(result.products?.length ? result.products : productData); toast(`${result.products?.length || 0} verified products synced from Notion.`) } catch (error) { toast(error.message) } finally { setSyncingProducts(false) } }
  const usePrompt = (item) => { setGenerator((form) => ({...form, title:item.title, type:item.type.includes('Facebook') ? 'Brand Awareness' : form.type, brief:item.description})); setPage('studio'); setOutput(''); window.scrollTo({top:0}); toast(`${item.title} prompt loaded into Content Studio.`) }
  const resetWorkspace = () => { setContent(initialContent); setPlans(initialPlans); setProductData(products); toast('Local demo data restored.') }

  const pages = useMemo(() => ({
    dashboard: <Dashboard content={content} plans={plans} navigate={setPage} openContent={setActiveContent} newContent={newContent} newPlan={() => openNewPlan()} workspaceActive={workspaceActive} integrations={integrations} onUseIdea={usePerformanceIdea} toast={toast} />,
    studio: <ContentStudio content={content} deleteContent={deleteContent} generator={generator} setGenerator={setGenerator} output={output} setOutput={setOutput} generate={generate} saveDraft={saveGeneratedDraft} openContent={setActiveContent} workspaceActive={workspaceActive} toast={toast} productOptions={allProductData} />,
    planner: <CampaignPlanner plans={plans} openPlan={setActivePlan} newPlan={openNewPlan} deletePlan={deletePlan} savePlan={savePlan} openPlanId={openPlanId} onOpenPlanHandled={() => setOpenPlanId(null)} />,
    'marketing-tools': <MarketingTools workspaceActive={workspaceActive} toast={toast} openCampaignId={openCampaignId} onOpenCampaignHandled={() => setOpenCampaignId(null)} />,
    brand: <BrandLibrary />,
    products: <ProductLibrary onUseProduct={useProduct} productData={allProductData} workspaceActive={workspaceActive} notionActive={integrations.notion} onSyncNotion={syncProducts} syncing={syncingProducts} onSaveReference={saveProductReference} onDeleteProduct={deleteProductLocally} onExportEdits={exportLocalProductEdits} deletedProductIds={productView.hiddenIds} hiddenProductNames={productView.hiddenNames} toast={toast} />,
    files: <FilesHub toast={toast} />,
    assets: <AssetLibrary toast={toast} workspaceActive={workspaceActive} driveActive={integrations.drive} onUseAsset={useAsset} />,
    'ai-tools': <AITools onUsePrompt={usePrompt} />,
    analytics: <Analytics content={content} plans={plans} productData={allProductData} integrations={integrations} workspaceActive={workspaceActive} onUseIdea={usePerformanceIdea} toast={toast} />,
    settings: <Settings toast={toast} resetWorkspace={resetWorkspace} workspaceActive={workspaceActive} integrations={integrations} onRefreshIntegrations={refreshIntegrations} onConnect={connectWorkspace} onDisconnect={disconnectWorkspace} onCollectLocalEdits={async () => {
      const metadata = await readProductSyncMetadata()
      const drafts = await updateProductDraft('brutti-product-references-v1', [])
      return { products: recoveryEdits(sanitizeRecordList(drafts), metadata.pending, metadata.receipts), deletedIds: [] }
    }} />,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [page, content, plans, generator, output, workspaceActive, integrations, allProductData, syncingProducts, productView, openPlanId, openCampaignId])

  return (
    <div className="app-shell">
      {SHOW_NAV_DRAWER ? <Sidebar page={page} setPage={setPage} open={sidebarOpen} setOpen={setSidebarOpen} workspaceActive={workspaceActive} counts={{content:content.length,products:allProductData.length}}/> : null}
      <div className="app-main"><Topbar setOpen={setSidebarOpen} workspaceActive={workspaceActive} onSetupSync={() => setPage('settings')} toast={toast}/><main data-active-page={page}><AppErrorBoundary key={page}><Suspense fallback={<div className="panel" role="status" aria-live="polite">Loading page…</div>}>{pages[page]}</Suspense></AppErrorBoundary></main>{SHOW_APP_FOOTER ? <footer><span>BRUTTI AI Marketing Hub</span><span>{workspaceActive ? 'Google workspace · Free Assist · Human-approved publishing' : 'Free Assist local mode · Connect Google to save shared records'}</span></footer> : null}</div>
      <MobileBottomNavigation page={page} setPage={setPage}/>
      {activeContent ? <ContentEditor item={activeContent} onClose={() => setActiveContent(null)} onSave={saveContent} toast={toast} workspaceActive={workspaceActive}/> : null}
      {activePlan ? <PlanEditor item={activePlan} onClose={() => setActivePlan(null)} onSave={savePlan} onDelete={deletePlan} productOptions={allProductData}/> : null}
      <div className={`toast ${toastMessage ? 'show' : ''}`}><span className="pulse-dot"/>{toastMessage}</div>
    </div>
  )
}

export default App

