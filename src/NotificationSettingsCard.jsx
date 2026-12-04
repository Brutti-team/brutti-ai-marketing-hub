import { useEffect, useState } from 'react'
import { notificationPermission, requestNotificationPermission } from './lib/calendarReminders'
import {
  NOTIFICATION_PREFS_EVENT,
  readNotificationPrefs,
  saveNotificationPrefs,
} from './lib/notificationPrefs'
import { PUSH_STATUS_EVENT, disablePush, enablePush, pushStatus, schedulePlannerSync, sendTestPush } from './lib/pushReminders'

const OPTIONS = [
  { key: 'review', label: 'Content waiting for review' },
  { key: 'plan', label: 'Today’s posting plan' },
  { key: 'workspace', label: 'Google workspace not connected' },
  { key: 'calendar', label: 'Reminder Calendar Planner' },
  { key: 'showBell', label: 'Show notification bell icon' },
]

function BellGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    </svg>
  )
}

function PhoneGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
      <path d="M10.5 18.5h3" />
    </svg>
  )
}

const PUSH_COPY = {
  unsupported: 'On iPhone, add the app to the Home Screen and open it from the icon (iOS 16.4 or newer).',
  'needs-setup': 'Set up GitHub save below first, then turn this on.',
  off: 'Get Calendar Planner reminders on your phone even when the app is closed.',
  on: 'On. Reminders arrive at each task time (08:00 if no time).',
}

function Moon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
    </svg>
  )
}

function Toggle({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} className={`notif-switch ${checked ? 'is-on' : ''}`} onClick={() => onChange(!checked)}>
      <i />
    </button>
  )
}

export default function NotificationSettingsCard() {
  const [prefs, setPrefs] = useState(readNotificationPrefs)
  // Collapsed on every page load (Michelle, 26 Nov 2026); the sub-list opens only from the chevron.
  const [expanded, setExpanded] = useState(false)
  const [permission, setPermission] = useState(notificationPermission)
  const [push, setPush] = useState(pushStatus)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushError, setPushError] = useState('')
  const [pushNote, setPushNote] = useState('')
  const onPush = async (value) => {
    setPushBusy(true)
    setPushError('')
    setPushNote('')
    try {
      if (value) {
        let current = permission
        if (current !== 'granted') { current = await requestNotificationPermission(); setPermission(current) }
        if (current !== 'granted') throw new Error('Allow notifications first.')
        if (prefs.systemOptOut) setPrefs(saveNotificationPrefs({ systemOptOut: false }))
        await enablePush()
      } else {
        await disablePush()
      }
    } catch (error) {
      setPushError(error.message || 'Could not turn on phone push.')
    } finally {
      setPush(pushStatus())
      setPushBusy(false)
    }
  }
  const onTestPush = async () => {
    setPushBusy(true)
    setPushError('')
    try { const result = await sendTestPush(); setPushNote(result.sent ? 'Test sent.' : 'No phone is subscribed yet.') }
    catch (error) { setPushError(error.message || 'Test failed.') }
    finally { setPushBusy(false) }
  }
  const systemChoice = prefs.systemOptOut || permission !== 'granted' ? 'deny' : 'allow'
  const onSystemChoice = async (event) => {
    const value = event.target.value
    if (value === 'deny') {
      setPrefs(saveNotificationPrefs({ systemOptOut: true }))
      if (push === 'on') { await disablePush(); setPush(pushStatus()) }
      return
    }
    setPrefs(saveNotificationPrefs({ systemOptOut: false }))
    if (permission !== 'granted' && permission !== 'unsupported') {
      setPermission(await requestNotificationPermission())
    }
  }

  useEffect(() => {
    const sync = () => setPush(pushStatus())
    window.addEventListener(PUSH_STATUS_EVENT, sync)
    window.addEventListener('storage', sync)
    window.addEventListener('brutti-github-sync-status', sync)
    return () => {
      window.removeEventListener(PUSH_STATUS_EVENT, sync)
      window.removeEventListener('storage', sync)
      window.removeEventListener('brutti-github-sync-status', sync)
    }
  }, [])

  useEffect(() => {
    const sync = () => setPrefs(readNotificationPrefs())
    window.addEventListener(NOTIFICATION_PREFS_EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(NOTIFICATION_PREFS_EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])

  const update = (patch) => { setPrefs(saveNotificationPrefs(patch)); schedulePlannerSync() }

  return (
    <div className="notif-settings">
      <section className="notif-card">
        <div className="notif-row notif-main">
          <span className="settings-list-icon"><BellGlyph /></span>
          <span className="settings-list-copy">
            <strong>Notifications</strong>
            <small>Get reminders for review, today’s plan and workspace connection</small>
          </span>
          <span className="notif-controls">
            <span className="notif-state">{prefs.enabled ? 'On' : 'Off'}</span>
            <Toggle checked={prefs.enabled} onChange={(value) => update({ enabled: value })} label="Notifications" />
            <button type="button" className={`notif-chevron ${expanded ? 'is-open' : ''}`} aria-expanded={expanded} aria-label="Notifications options" onClick={() => setExpanded((value) => !value)}>
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
            </button>
          </span>
        </div>
        {expanded ? (
          <div className={`notif-options ${prefs.enabled ? '' : 'is-disabled'}`}>
            {OPTIONS.map((option) => (
              <label className="notif-option" key={option.key}>
                <input type="checkbox" checked={prefs[option.key]} disabled={!prefs.enabled} onChange={(event) => update({ [option.key]: event.target.checked })} />
                <span>{option.label}</span>
              </label>
            ))}
          </div>
        ) : null}
      </section>
      <section className="notif-card">
        <div className="notif-row notif-main">
          <span className="settings-list-icon"><BellGlyph /></span>
          <span className="settings-list-copy">
            <strong>System notifications</strong>
            <small>{prefs.systemOptOut ? 'Pop-up reminders are turned off in the app.' : permission === 'granted' ? 'Calendar Planner reminders pop up on this device while the app is open.' : permission === 'denied' ? 'Blocked in the browser settings. Allow notifications for this site there.' : permission === 'unsupported' ? 'This browser does not support notifications. On iPhone, add the app to the Home Screen first.' : 'Allow pop-up reminders for Calendar Planner notes on this device.'}</small>
          </span>
          <span className="notif-controls">
            {permission === 'unsupported' ? <span className="notif-state">Not supported</span> : (
              <select className="notif-allow-select" aria-label="System notifications" value={systemChoice} onChange={onSystemChoice}>
                <option value="allow">Allow</option>
                <option value="deny">Don't allow</option>
              </select>
            )}
          </span>
        </div>
      </section>
      <section className="notif-card notif-push-card">
        <div className="notif-row notif-main">
          <span className="settings-list-icon"><PhoneGlyph /></span>
          <span className="settings-list-copy">
            <strong>Phone push reminders</strong>
            <small>{PUSH_COPY[push]}</small>
            {pushError ? <small className="notif-push-error" role="alert">{pushError}</small> : null}
            {pushNote ? <small className="notif-push-note" role="status">{pushNote}</small> : null}
          </span>
          <span className="notif-controls">
            {push === 'unsupported' || push === 'needs-setup' ? <span className="notif-state">{push === 'unsupported' ? 'Not supported' : 'Setup needed'}</span> : (
              <>
                <span className="notif-state">{pushBusy ? '…' : push === 'on' ? 'On' : 'Off'}</span>
                <Toggle checked={push === 'on'} onChange={(value) => { if (!pushBusy) onPush(value) }} label="Phone push reminders" />
              </>
            )}
          </span>
        </div>
        {push === 'on' ? <div className="notif-push-actions"><button type="button" className="button secondary small" disabled={pushBusy} onClick={onTestPush}>Send test</button></div> : null}
      </section>
      <section className="notif-card">
        <div className="notif-row notif-main">
          <span className="settings-list-icon"><Moon /></span>
          <span className="settings-list-copy">
            <strong>Do not disturb</strong>
            <small>Hide the red count on the bell, reminders stay in the list</small>
          </span>
          <span className="notif-controls">
            <span className="notif-state">{prefs.dnd ? 'On' : 'Off'}</span>
            <Toggle checked={prefs.dnd} onChange={(value) => update({ dnd: value })} label="Do not disturb" />
          </span>
        </div>
      </section>
    </div>
  )
}
