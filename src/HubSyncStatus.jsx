import { useCallback, useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { plannerSync, PLANNER_SYNC_EVENT } from './lib/plannerSync.js'
import { campaignSync, CAMPAIGN_SYNC_EVENT } from './lib/campaignSync.js'
import { filesSync, FILES_SYNC_EVENT } from './lib/filesSync.js'
import { contentSync, ideaSync, CONTENT_SYNC_EVENT, IDEA_SYNC_EVENT } from './lib/recordListSync.js'
import { isGithubAutosaveActive } from './lib/githubAutosave.js'
import { workspaceNotesSync, WORKSPACE_NOTES_SYNC_EVENT } from './lib/workspaceNotesSync.js'
import { pullAllSharedData, SYNC_PULL_EVENT } from './lib/syncAll.js'
import './hub-sync-status.css'

// Hub-wide sync warning (22 Dec 2026): shown on every page ONLY when this device is not
// sharing its data with the other device (workspace key missing/invalid, or a sync failed).
// Hidden while sync is healthy.
const LANGUAGE_KEY = 'brutti-ui-language-v1'
const LANGUAGE_EVENT = 'brutti:languagechange'
const readLanguage = () => { try { return window.localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'en' : 'bm' } catch { return 'bm' } }

const HUB_SYNC_TEXT = {
  bm: {
    noKey: 'Data belum dikongsi ke device lain. Workspace key belum diisi di device ini (Settings → Save edits to GitHub).',
    unauthorized: 'Data belum dikongsi ke device lain. Workspace key di device ini tidak sah.',
    failed: 'Sebahagian data belum dapat sync dengan device lain. Semak internet, lepas tu cuba semula.',
    retry: 'Cuba semula',
    settings: 'Buka Settings',
  },
  en: {
    noKey: 'Data is not shared with your other devices. The workspace key is not set on this device (Settings → Save edits to GitHub).',
    unauthorized: 'Data is not shared with your other devices. The workspace key on this device is not valid.',
    failed: 'Some data could not sync with your other devices. Check your internet, then try again.',
    retry: 'Try again',
    settings: 'Open Settings',
  },
}

function modules() {
  return [plannerSync(), campaignSync(), filesSync(), contentSync(), ideaSync(), workspaceNotesSync()]
}

function hubSyncProblem(configured = isGithubAutosaveActive()) {
  if (!configured) return 'noKey'
  const errors = modules().map((sync) => String(sync.state().lastError || '')).filter(Boolean)
  if (!errors.length) return ''
  return errors.some((error) => /unauthori[sz]ed|\(401\)|workspace key/i.test(error)) ? 'unauthorized' : 'failed'
}

export default function HubSyncStatus() {
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [language, setLanguage] = useState(readLanguage)
  const [target, setTarget] = useState(null)
  const refresh = useCallback(() => {
    try { setProblem(hubSyncProblem()) } catch { setProblem('') }
    const main = document.querySelector('#root .app-main > main') || document.querySelector('#root main')
    setTarget((current) => (current === main ? current : main))
  }, [])
  useEffect(() => {
    refresh()
    const onLanguage = (event) => setLanguage(event.detail?.language === 'en' ? 'en' : readLanguage())
    const events = [PLANNER_SYNC_EVENT, CAMPAIGN_SYNC_EVENT, FILES_SYNC_EVENT, CONTENT_SYNC_EVENT, IDEA_SYNC_EVENT, WORKSPACE_NOTES_SYNC_EVENT, SYNC_PULL_EVENT, 'online', 'offline', 'storage', 'focus']
    events.forEach((name) => window.addEventListener(name, refresh))
    window.addEventListener(LANGUAGE_EVENT, onLanguage)
    const timer = window.setInterval(refresh, 5000)
    return () => {
      events.forEach((name) => window.removeEventListener(name, refresh))
      window.removeEventListener(LANGUAGE_EVENT, onLanguage)
      window.clearInterval(timer)
    }
  }, [refresh])
  if (!problem || !target) return null
  // The Calendar page already shows its own planner warning.
  if (target.querySelector('.planner-sync-warning')) return null
  const t = HUB_SYNC_TEXT[language] || HUB_SYNC_TEXT.bm
  const retry = async () => {
    setBusy(true)
    try { await pullAllSharedData({ force: true }) } catch { /* status shows the error */ }
    setBusy(false)
    refresh()
  }
  const openSettings = () => { document.querySelector('button[aria-label="Settings"]')?.click() }
  return createPortal(
    <div ref={(node) => { if (node && node.parentElement && node.parentElement.firstElementChild !== node) node.parentElement.prepend(node) }} className="hub-sync-warning" role="status" data-problem={problem} data-lock-keep>
      <span className="hub-sync-warning-text">{t[problem]}</span>
      <span className="hub-sync-warning-actions">
        {problem !== 'noKey' ? <button type="button" className="button secondary small" onClick={retry} disabled={busy}>{t.retry}</button> : null}
        {problem !== 'failed' ? <button type="button" className="button secondary small" onClick={openSettings}>{t.settings}</button> : null}
      </span>
    </div>,
    target,
  )
}
