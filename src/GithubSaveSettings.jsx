import { useEffect, useState } from 'react'
import {
  githubSaveQueueLength,
  isGithubAutosaveActive,
  readGithubSaveSettings,
  sendAllEditsToGithub,
  subscribeGithubSaveQueue,
  writeGithubSaveSettings,
} from './lib/githubAutosave.js'

export default function GithubSaveSettings({ toast, onCollectLocalEdits }) {
  const saved = readGithubSaveSettings()
  const [url, setUrl] = useState(saved.url)
  const [key, setKey] = useState(saved.key)
  const [pending, setPending] = useState(() => githubSaveQueueLength())
  const [sending, setSending] = useState(false)
  const [feedback, setFeedback] = useState(null)

  useEffect(() => subscribeGithubSaveQueue(setPending), [])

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
      const result = await sendAllEditsToGithub(payload)
      if (!result.ok) throw result.error || new Error('Saved on this device, waiting for GitHub')
      if (result.flushed) report('Saved to GitHub')
      else report('Worker connected. No edits waiting.')
    } catch (error) {
      report(error?.message || 'Saved on this device, waiting for GitHub', true)
    } finally {
      setSending(false)
      setPending(githubSaveQueueLength())
    }
  }

  return (
    <section className="panel github-save-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">GITHUB</span>
          <h3>Save edits to GitHub</h3>
        </div>
      </div>
      <form className="github-save-form" onSubmit={saveAndSync}>
        <label>
          Worker URL
          <input
            type="url"
            value={url}
            onChange={(event) => { setUrl(event.target.value); setFeedback(null) }}
            disabled={sending}
            autoComplete="off"
            placeholder="https://brutti-github-save.brutti-ai.workers.dev"
          />
        </label>
        <label>
          Workspace key
          <input
            type="password"
            value={key}
            onChange={(event) => { setKey(event.target.value); setFeedback(null) }}
            disabled={sending}
            autoComplete="new-password"
            placeholder="Enter the workspace key"
          />
        </label>
        <div className="github-save-actions">
          <button className="button primary" type="submit" disabled={sending}>
            {sending ? 'Syncing…' : 'Save & Sync to GitHub'}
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
