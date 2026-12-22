import { useEffect, useRef, useState } from 'react'
import './key-visibility-toggle.css'
import {
  githubSaveQueueLength,
  isGithubAutosaveActive,
  readGithubSaveSettings,
  sendAllEditsToGithub,
  subscribeGithubSaveQueue,
  writeGithubSaveSettings,
} from './lib/githubAutosave.js'
import { pullAllSharedData } from './lib/syncAll.js'

export default function GithubSaveSettings({ toast, onCollectLocalEdits }) {
  const saved = readGithubSaveSettings()
  const [url, setUrl] = useState(saved.url)
  const [key, setKey] = useState(saved.key)
  const [pending, setPending] = useState(() => githubSaveQueueLength())
  const [sending, setSending] = useState(false)
  const [showKey, setShowKey] = useState(false)
  const [feedback, setFeedback] = useState(null)
  const [verified, setVerified] = useState(() => isGithubAutosaveActive())

  const collectEditsRef = useRef(onCollectLocalEdits)
  collectEditsRef.current = onCollectLocalEdits

  useEffect(() => subscribeGithubSaveQueue(setPending), [])

  useEffect(() => {
    if (!isGithubAutosaveActive()) return undefined
    let cancelled = false
    const verify = async () => {
      try {
        const payload = collectEditsRef.current ? await collectEditsRef.current() : { products: [], deletedIds: [] }
        const result = await sendAllEditsToGithub(payload)
        if (cancelled) return
        if (result.ok || result.parkedWaiting) {
          setVerified(true)
        } else {
          setVerified(false)
          if (result.error?.message) setFeedback({ message: result.error.message, error: true })
        }
      } catch (error) {
        if (!cancelled) {
          setVerified(false)
          if (error?.message) setFeedback({ message: error.message, error: true })
        }
      }
    }
    verify()
    return () => { cancelled = true }
  }, [])

  const saveAndSync = async (event) => {
    event.preventDefault()
    if (sending) return
    const nextUrl = url.trim().replace(/\/+$/, '')
    const nextKey = key.trim()
    const report = (message, error = false) => {
      setFeedback({ message, error })
      toast?.(message)
    }
    if (!nextUrl || !nextKey) {
      report('Enter the Worker URL and workspace key first.', true)
      return
    }
    try {
      const parsed = new URL(nextUrl)
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.search || parsed.hash) throw new Error()
    } catch {
      report('Worker URL must start with https://', true)
      return
    }
    setSending(true)
    setFeedback(null)
    try {
      const stored = writeGithubSaveSettings({ url: nextUrl, key: nextKey })
      if (stored.url !== nextUrl || stored.key !== nextKey || !isGithubAutosaveActive()) {
        throw new Error('GitHub save settings could not be stored.')
      }
      const payload = onCollectLocalEdits ? await onCollectLocalEdits() : { products: [], deletedIds: [] }
      const result = await sendAllEditsToGithub({ ...payload, clearParkedIfWaiting: true })
      if (result.parkedCleared) {
        setVerified(true)
        report(result.flushed
          ? 'Saved to GitHub. Queued photos were set aside on this device.'
          : 'Queued photos were set aside on this device.')
        return
      }
      if (result.parkedWaiting) {
        setVerified(true)
        if (result.flushed) report('Saved to GitHub')
        return
      }
      if (!result.ok) throw result.error || new Error('Saved on this device, waiting for GitHub')
      setVerified(true)
      const shared = await pullAllSharedData({ force: true })
      if (!shared.ok) {
        report(shared.errors[0]?.message || 'Worker connected, but some shared data could not sync.', true)
      } else if (result.flushed) {
        report('Saved to GitHub')
      } else {
        report('Worker connected. No edits waiting.')
      }
    } catch (error) {
      report(error?.message || 'Saved on this device, waiting for GitHub', true)
    } finally {
      setSending(false)
      setPending(githubSaveQueueLength())
    }
  }

  return (
    <section className="panel github-save-panel">
      <form className="github-save-form" onSubmit={saveAndSync}>
        <label>
          Worker URL
          <input
            type="url"
            value={url}
            onChange={(event) => { setUrl(event.target.value); setFeedback(null); setVerified(false) }}
            disabled={sending}
            autoComplete="off"
            placeholder="https://brutti-github-save.brutti-ai.workers.dev"
          />
        </label>
        <label>
          Workspace key
          <span className="key-visibility-field">
            <input
              type={showKey ? 'text' : 'password'}
              value={key}
              onChange={(event) => { setKey(event.target.value); setFeedback(null); setVerified(false) }}
              disabled={sending}
              autoComplete="new-password"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Enter the workspace key"
            />
            <button
              type="button"
              className="key-visibility-toggle"
              aria-label={showKey ? 'Hide key' : 'Show key'}
              aria-pressed={showKey}
              title={showKey ? 'Hide key' : 'Show key'}
              onClick={() => setShowKey((current) => !current)}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
                {showKey ? (
                  <>
                    <path d="M3 3l18 18" />
                    <path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" />
                    <path d="M9.9 5.1A10.4 10.4 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.1" />
                    <path d="M6.6 6.6A17.6 17.6 0 0 0 2 12s3.5 7 10 7a10.4 10.4 0 0 0 5.4-1.6" />
                  </>
                ) : (
                  <>
                    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                    <circle cx="12" cy="12" r="3" />
                  </>
                )}
              </svg>
            </button>
          </span>
        </label>
        <div className="github-save-actions">
          <button className="button primary" type="submit" disabled={sending}>
            {sending ? 'Syncing…' : verified ? 'Saved' : 'Save & Sync to GitHub'}
          </button>
        </div>
      </form>
      {feedback ? (
        <p role={feedback.error ? 'alert' : 'status'} style={{ margin: '12px 0 0', fontSize: 13, lineHeight: 1.5, fontWeight: 600 }}>
          {feedback.message}
        </p>
      ) : null}
      {pending > 0 ? (
        <p className="settings-copy github-save-pending">
          {`${pending} edit${pending === 1 ? '' : 's'} waiting to be sent.`}
        </p>
      ) : null}
    </section>
  )
}
