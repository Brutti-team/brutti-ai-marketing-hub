import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import AppErrorBoundary from './AppErrorBoundary.jsx'
import Core7MarketingTools from './Core7MarketingTools.jsx'
import AccessibilityThemeEnhancer from './AccessibilityThemeEnhancer.jsx'
import { applyBrightness, readBrightness } from './lib/appBrightness'
import LowRiskSafeUiEnhancer from './LowRiskSafeUiEnhancer.jsx'
import DropdownEnhancer from './DropdownEnhancer.jsx'
import './styles.css'
import './core7-marketing-tools.css'
import './box-polish.css'
import './accessibility-theme.css'
import './dark-contrast-fix.css'
import './dark-mode-contrast-pass-2.css'
import './dark-mode-readable-mint.css'
import './product-image-integration.css'
import './responsive-clarity.css'
import './dark-impact-contrast-fix.css'
import './light-mode-analytics-contrast.css'
import './meta-insights.css'
import './asset-library-upgrade.css'
import './campaign-planner-cleanup.css'
import './pwa-mobile.css'
import './laptop-bottom-nav.css'
import './interface-cleanup.css'
import './free-assist-output.css'
import './content-studio-v2.css'
import './low-risk-safe-ui.css'
import './dark-mode-contrast-pass-3.css'
import './campaign-planner-month.css'
import './planner-calendar-modern.css'
import './dropdown-style.css'
import './light-mint-theme.css'
import './navy-green-theme.css'
import './hub-date-picker.css'
import './app-error-recovery.css'
import './product-gallery.css'
import './studio-planner-viewport.css'
import './mint-accent-unify.css'
import './kol-approach-template.css'
import './notes-checklist.css'

const loadProductImage = () => import('./ProductImageEnhancer.jsx')
const loadAnalyticsCopy = () => import('./AnalyticsCopyPolish.jsx')
const loadNotificationCenter = () => import('./NotificationCenterEnhancer.jsx')
const HubSyncStatus = lazy(() => import('./HubSyncStatus.jsx'))
const loadProductCatalogQuality = () => import('./ProductCatalogQualityEnhancer.jsx')
const loadLightModeAnalyticsContrast = () => import('./LightModeAnalyticsContrastEnhancer.jsx')
const loadBrandCasing = () => import('./BrandCasingEnhancer.jsx')
const loadAssetLibrary = () => import('./AssetLibraryEnhancer.jsx')
const loadHistoricalTiming = () => import('./HistoricalPostingTimeEnhancer.jsx')
const loadContentStudioUi = () => import('./ContentStudioUiSimplifier.jsx')
const loadSoulCaption = () => import('./SoulCaptionStabilizer.jsx')
const loadAppLanguage = () => import('./AppLanguageLock.jsx')
const loadIntegrationIcons = () => import('./IntegrationBrandIconEnhancer.jsx')

const ProductImageEnhancer = lazy(loadProductImage)
const AnalyticsCopyPolish = lazy(loadAnalyticsCopy)
const NotificationCenterEnhancer = lazy(loadNotificationCenter)
const ProductCatalogQualityEnhancer = lazy(loadProductCatalogQuality)
const LightModeAnalyticsContrastEnhancer = lazy(loadLightModeAnalyticsContrast)
const BrandCasingEnhancer = lazy(loadBrandCasing)
const AssetLibraryEnhancer = lazy(loadAssetLibrary)
const HistoricalPostingTimeEnhancer = lazy(loadHistoricalTiming)
const ContentStudioUiSimplifier = lazy(loadContentStudioUi)
const SoulCaptionStabilizer = lazy(loadSoulCaption)
const AppLanguageLock = lazy(loadAppLanguage)
const IntegrationBrandIconEnhancer = lazy(loadIntegrationIcons)
const MetaInsightsEnhancer = lazy(() => import('./MetaInsightsEnhancer.jsx'))

function activePageLabel() {
  const id = document.querySelector('#root main[data-active-page]')?.dataset.activePage
  const labels = {
    dashboard: 'Dashboard', studio: 'Content Studio', planner: 'Calendar Planner',
    'marketing-tools': 'Marketing Tools', brand: 'Brand Library', products: 'Product Library',
    files: 'Files',
    analytics: 'Analytics', settings: 'Settings',
  }
  return labels[id] || document.querySelector('#root .nav-link.active span')?.textContent?.trim() || 'Dashboard'
}

function preloadForPage(label) {
  if (label === 'Dashboard') {
    loadHistoricalTiming()
  }
  if (label === 'Content Studio') {
    loadContentStudioUi()
    loadSoulCaption()
  }
  if (label === 'Calendar Planner') {
    loadHistoricalTiming()
  }
  if (label === 'Product Library') {
    loadProductImage()
    loadProductCatalogQuality()
  }
  if (label === 'Asset Library') loadAssetLibrary()
  if (label === 'Analytics') {
    loadAnalyticsCopy()
    loadLightModeAnalyticsContrast()
  }
  if (label === 'Settings') {
    loadAppLanguage()
    loadIntegrationIcons()
  }
}

export function DeferredEnhancers() {
  const [page, setPage] = useState('Dashboard')
  const [backgroundReady, setBackgroundReady] = useState(false)

  useEffect(() => {
    let pageTimer = 0
    const syncPage = () => {
      window.clearTimeout(pageTimer)
      pageTimer = window.setTimeout(() => setPage(activePageLabel()), 35)
    }

    syncPage()
    preloadForPage(activePageLabel())
    const pageObserver = new MutationObserver(syncPage)
    const main = document.querySelector('#root main[data-active-page]')
    if (main) pageObserver.observe(main, { attributes: true, attributeFilter: ['data-active-page'] })

    const onClick = (event) => {
      if (event.target.closest?.('.nav-link, .mobile-bottom-navigation button')) syncPage()
    }
    document.addEventListener('click', onClick, true)

    const onPointerOver = (event) => {
      const navButton = event.target.closest?.('.nav-link')
      const label = navButton?.querySelector('span')?.textContent?.trim()
      if (label) preloadForPage(label)
    }
    document.addEventListener('pointerover', onPointerOver, { passive: true, capture: true })

    let idleId = 0
    let fallbackTimer = 0
    if ('requestIdleCallback' in window) {
      idleId = window.requestIdleCallback(() => setBackgroundReady(true), { timeout: 1200 })
    } else {
      fallbackTimer = window.setTimeout(() => setBackgroundReady(true), 500)
    }

    return () => {
      pageObserver.disconnect()
      window.clearTimeout(pageTimer)
      window.clearTimeout(fallbackTimer)
      if (idleId && 'cancelIdleCallback' in window) window.cancelIdleCallback(idleId)
      document.removeEventListener('click', onClick, true)
      document.removeEventListener('pointerover', onPointerOver, true)
    }
  }, [])

  return (
    <Suspense fallback={null}>
      <LowRiskSafeUiEnhancer page={page} />
      <MetaInsightsEnhancer />
      {backgroundReady ? <NotificationCenterEnhancer /> : null}
      <Suspense fallback={null}><HubSyncStatus /></Suspense>
      {backgroundReady ? <BrandCasingEnhancer /> : null}

      {page === 'Dashboard' || page === 'Calendar Planner' ? <HistoricalPostingTimeEnhancer /> : null}
      {page === 'Content Studio' ? <ContentStudioUiSimplifier /> : null}
      {page === 'Content Studio' ? <SoulCaptionStabilizer /> : null}
      {page === 'Product Library' ? <ProductImageEnhancer /> : null}
      {page === 'Product Library' ? <ProductCatalogQualityEnhancer /> : null}
      {page === 'Asset Library' ? <AssetLibraryEnhancer /> : null}
      {page === 'Analytics' ? <AnalyticsCopyPolish /> : null}
      {page === 'Analytics' ? <LightModeAnalyticsContrastEnhancer /> : null}
      {backgroundReady ? <AppLanguageLock /> : null}
      {page === 'Settings' ? <IntegrationBrandIconEnhancer /> : null}
    </Suspense>
  )
}

if (typeof history !== 'undefined' && 'scrollRestoration' in history) {
  history.scrollRestoration = 'manual'
}
applyBrightness(readBrightness())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
      <Core7MarketingTools />
      <AccessibilityThemeEnhancer />
      <DropdownEnhancer />
      <DeferredEnhancers />
    </AppErrorBoundary>
  </StrictMode>,
)

if ('serviceWorker' in navigator) {
  const registerServiceWorker = () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, {
        scope: import.meta.env.BASE_URL,
        updateViaCache: 'none',
      })
      .then((registration) => registration.update())
      .catch(() => {})
  }
  if (document.readyState === 'complete') registerServiceWorker()
  else window.addEventListener('load', registerServiceWorker, { once: true })
}
