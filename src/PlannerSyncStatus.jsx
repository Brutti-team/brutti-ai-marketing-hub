import { useCallback, useEffect, useState } from 'react'
import { plannerSync, PLANNER_SYNC_EVENT } from './lib/plannerSync.js'
import { isGithubAutosaveActive } from './lib/githubAutosave.js'
import './planner-sync-status.css'

// Calendar Planner sync warning (18 Dec 2026): shown ONLY when this device is not sharing
// the calendar (workspace key missing, or the last sync failed). Hidden while sync is healthy.
const LANGUAGE_KEY = 'brutti-ui-language-v1'
const LANGUAGE_EVENT = 'brutti:languagechange'
const readLanguage = () => { try { return window.localStorage.getItem(LANGUAGE_KEY) === 'en' ? 'en' : 'bm' } catch { return 'bm' } }

const TEXT = {
  bm: {
    noKey: 'Calendar belum dikongsi ke device lain. Workspace key belum diisi di device ini.',
    unauthorized: 'Calendar belum dikongsi ke device lain. Workspace key di device ini tidak sah.',
    failed: 'Calendar belum dapat sync dengan device lain. Semak internet, lepas tu cuba semula.',
    retry: 'Cuba semula',
    settings: 'Buka Settings',
  },
  en: {
    noKey: 'Calendar is not shared with your other devices. The workspace key is not set on this device.',
    unauthorized: 'Calendar is not shared with your other devices. The workspace key on this device is not valid.',
    failed: 'Calendar could not sync with your other devices. Check your internet, then try again.',
    retry: 'Try again',
    settings: 'Open Settings',
  },
}

function plannerSyncProblem(sync = plannerSync(), configured = isGithubAutosaveActive()) {
  if (!configured) return 'noKey'
  const state = sync.state()
  const error = String(state.lastError || '')
  if (!error) return ''
  return /unauthori[sz]ed|\(401\)|workspace key/i.test(error) ? 'unauthorized' : 'failed'
}

export default function PlannerSyncStatus() {
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [language, setLanguage] = useState(readLanguage)
  const refresh = useCallback(() => { try { setProblem(plannerSyncProblem()) } catch { setProblem('') } }, [])
  useEffect(() => {
    refresh()
    const onLanguage = (event) => setLanguage(event.detail?.language === 'en' ? 'en' : readLanguage())
    window.addEventListener(PLANNER_SYNC_EVENT, refresh)
    window.addEventListener(LANGUAGE_EVENT, onLanguage)
    window.addEventListener('online', refresh)
    return () => {
      window.removeEventListener(PLANNER_SYNC_EVENT, refresh)
      window.removeEventListener(LANGUAGE_EVENT, onLanguage)
      window.removeEventListener('online', refresh)
    }
  }, [refresh])
  if (!problem) return null
  const t = TEXT[language] || TEXT.bm
  const retry = async () => {
    setBusy(true)
    try { await plannerSync().sync() } catch { /* status shows the error */ }
    setBusy(false)
    refresh()
  }
  const openSettings = () => { document.querySelector('button[aria-label="Settings"]')?.click() }
  return (
    <div className="planner-sync-warning" role="status" data-problem={problem} data-lock-keep>
      <span className="planner-sync-warning-text">{t[problem]}</span>
      <span className="planner-sync-warning-actions">
        {problem !== 'noKey' ? <button type="button" className="button secondary small" onClick={retry} disabled={busy}>{t.retry}</button> : null}
        {problem !== 'failed' ? <button type="button" className="button secondary small" onClick={openSettings}>{t.settings}</button> : null}
      </span>
    </div>
  )
}
