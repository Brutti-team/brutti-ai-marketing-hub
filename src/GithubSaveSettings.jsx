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
  const [configured, setConfigured] = useState(() => isGithubAutosaveActive())

  useEffect(() => subscribeGithubSaveQueue(setPending), [])

  const saveSettings = (event) => {
    event.preventDefault()
    const nextUrl = url.trim().replace(/\/+$/, '')
    if (nextUrl && !/^https:\/\//i.test(nextUrl)) {
      toast?.('Worker URL must start with https://')
      return
    }
    writeGithubSaveSettings({ url: nextUrl, key })
    setConfigured(isGithubAutosaveActive())
    toast?.('Saved successfully')
  }

  const sendAll = async () => {
    if (!isGithubAutosaveActive()) {
      toast?.('Enter the Worker URL and workspace key first.')
      return
    }
    setSending(true)
    try {
      const payload = onCollectLocalEdits ? await onCollectLocalEdits() : { products: [], deletedIds: [] }
      const result = await sendAllEditsToGithub(payload)
      const hasWork = Boolean((payload.products && payload.products.length) || (payload.deletedIds && payload.deletedIds.length) || result.flushed)
      if (result.ok && result.flushed) toast?.('Saved to GitHub')
      else if (result.ok && !hasWork) toast?.('No edits waiting.')
      else toast?.('Saved on this device, waiting for GitHub')
    } catch (error) {
      toast?.(error.message || 'Saved on this device, waiting for GitHub')
    } finally {
      setSending(false)
      setPending(githubSaveQueueLength())
    }
  }

  const ready = Boolean(url.trim() && key.trim())

  return (
    <section className="panel github-save-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">GITHUB</span>
          <h3>Save edits to GitHub</h3>
        </div>
        <span className={`status-chip ${configured ? 'connected' : 'pending'}`}>
          <span />
          {configured ? 'Ready to save to GitHub' : 'Not set up yet'}
        </span>
      </div>
      <p className="settings-copy">
        Saves stay on this device first, then go to GitHub through a private Worker. The workspace key is kept in this browser only. Price is never sent.
      </p>
      <form className="github-save-form" onSubmit={saveSettings}>
        <label>
          Worker URL
          <input
            type="url"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            autoComplete="off"
            placeholder="https://brutti-github-save.brutti-ai.workers.dev"
          />
        </label>
        <label>
          Workspace key
          <input
            type="password"
            value={key}
            onChange={(event) => setKey(event.target.value)}
            autoComplete="new-password"
            placeholder="Enter the workspace key"
          />
        </label>
        <div className="github-save-actions">
          <button className="button primary" type="submit">Save settings</button>
          <button className="button secondary" type="button" onClick={sendAll} disabled={!ready || sending}>
            {sending ? 'Sending…' : 'Send my edits to GitHub'}
          </button>
        </div>
      </form>
      <p className="settings-copy github-save-pending">
        {pending ? `${pending} edit${pending === 1 ? '' : 's'} waiting to be sent.` : 'No edits waiting.'}
      </p>
    </section>
  )
}
