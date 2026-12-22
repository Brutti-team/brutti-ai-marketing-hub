import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { calendarAlerts, fireDueSystemNotifications } from './lib/calendarReminders'
import { campaignAlerts, contentAlerts, openHubItem } from './lib/hubReminders'
import { noteNotificationRead, READ_SYNC_EVENT, startNotificationReadSync } from './lib/notificationReadSync'
import { pullAllSharedData, SYNC_PULL_EVENT } from './lib/syncAll'
import { PLANNER_SYNC_EVENT } from './lib/plannerSync'
import { CAMPAIGN_SYNC_EVENT } from './lib/campaignSync'
import { CONTENT_SYNC_EVENT } from './lib/recordListSync'
import { ALERT_PREF_BY_ID, NOTIFICATION_PREFS_EVENT, readNotificationPrefs } from './lib/notificationPrefs'

const READ_KEY = 'brutti-action-center-read-v1'

function alertKey(alert) {
  return [alert.id, alert.title, alert.detail].join('|')
}

function readAlerts() {
  try {
    const value = JSON.parse(window.localStorage.getItem(READ_KEY) || '[]')
    return new Set(Array.isArray(value) ? value : [])
  } catch {
    return new Set()
  }
}

function BellIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
      <path d="M13.7 21a2 2 0 0 1-3.4 0" />
    </svg>
  )
}

function navTo(label) {
  const target = Array.from(document.querySelectorAll('.nav-link')).find((button) =>
    button.textContent?.toLowerCase().includes(label.toLowerCase()),
  )
  target?.click()
}

function readDashboardSignals() {
  return []
}

function alertsMatch(current, next) {
  if (current.length !== next.length) return false
  return current.every((alert, index) => {
    const candidate = next[index]
    return candidate
      && alert.id === candidate.id
      && alert.level === candidate.level
      && alert.title === candidate.title
      && alert.detail === candidate.detail
      && alert.action === candidate.action
      && alert.button === candidate.button
      && JSON.stringify(alert.target || null) === JSON.stringify(candidate.target || null)
  })
}

function NotificationItem({ alert, onSelect, onRead }) {
  return (
    <div
      className={`brutti-notification-item ${alert.level === 'overdue' ? 'is-overdue' : alert.level === 'alert' ? 'is-alert' : ''}`}
      role="button"
      tabIndex={0}
      onClick={() => onSelect(alert)}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onSelect(alert)
        }
      }}
    >
      <span className="brutti-notification-dot" />
      <span className="brutti-notification-copy">
        <strong>{alert.title}</strong>
        <small>{alert.detail}</small>
      </span>
      <button
        type="button"
        className="brutti-notification-read"
        onClick={(event) => {
          event.stopPropagation()
          onRead(alert)
        }}
      >
        Mark read
      </button>
    </div>
  )
}

export default function NotificationCenterEnhancer() {
  const [alerts, setAlerts] = useState([])
  const [readKeys, setReadKeys] = useState(() => readAlerts())
  const [open, setOpen] = useState(false)
  const [prefs, setPrefs] = useState(readNotificationPrefs)
  const [topbarTarget, setTopbarTarget] = useState(null)
  const [_BANNER_TARGET, setBannerTarget] = useState(null)

  useEffect(() => {
    let cancelled = false

    const refresh = () => {
      if (cancelled) return
      const nextTopbar = document.querySelector('.topbar-status')
      if (nextTopbar) setTopbarTarget((current) => current === nextTopbar ? current : nextTopbar)

      const dashboard = document.querySelector('.dashboard-page')
      const header = dashboard?.querySelector('.page-header')
      if (dashboard && header) {
        // The header can sit one level below .dashboard-page (Meta dashboard), so look
        // under the header's own parent and keep only one mount.
        const mounts = header.parentElement.querySelectorAll(':scope > .brutti-notification-banner-mount')
        mounts.forEach((extra, index) => { if (index > 0) extra.remove() })
        let mount = mounts[0]
        if (!mount) {
          mount = document.createElement('div')
          mount.className = 'brutti-notification-banner-mount'
          header.insertAdjacentElement('afterend', mount)
        }
        setBannerTarget((current) => current === mount ? current : mount)
      } else {
        setBannerTarget((current) => current === null ? current : null)
      }

      // Master switch and per-type checkboxes from Settings → Notification.
      const nextAlerts = prefs.enabled
        ? [...readDashboardSignals(), ...calendarAlerts(), ...contentAlerts(), ...campaignAlerts()].filter((alert) => !readKeys.has(alertKey(alert)) && prefs[ALERT_PREF_BY_ID[alert.id] || (alert.id.startsWith('cal-') ? 'calendar' : alert.id.startsWith('content-') ? 'review' : alert.id.startsWith('campaign-') ? 'plan' : '')] !== false)
        : []
      setAlerts((current) => alertsMatch(current, nextAlerts) ? current : nextAlerts)
    }

    refresh()
    const syncEvents = [PLANNER_SYNC_EVENT, CAMPAIGN_SYNC_EVENT, CONTENT_SYNC_EVENT, READ_SYNC_EVENT, SYNC_PULL_EVENT, 'storage']
    syncEvents.forEach((name) => window.addEventListener(name, refresh))
    const timer = window.setInterval(refresh, 1200)
    return () => {
      cancelled = true
      syncEvents.forEach((name) => window.removeEventListener(name, refresh))
      window.clearInterval(timer)
    }
  }, [readKeys, prefs])

  // System notifications for Calendar Planner notes (only after the user allowed them in Settings → Notifikasi).
  useEffect(() => {
    const run = () => fireDueSystemNotifications(prefs)
    run()
    const timer = window.setInterval(run, 20000)
    document.addEventListener('visibilitychange', run)
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', run) }
  }, [prefs])

  // "Mark read" is shared with the other device: pull on open / focus / every minute.
  useEffect(() => {
    const onShared = () => setReadKeys(readAlerts())
    window.addEventListener(READ_SYNC_EVENT, onShared)
    const stop = startNotificationReadSync()
    return () => { window.removeEventListener(READ_SYNC_EVENT, onShared); stop() }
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

  useEffect(() => {
    const close = (event) => {
      if (!event.target.closest?.('.brutti-notification-center')) setOpen(false)
    }
    document.addEventListener('click', close)
    return () => document.removeEventListener('click', close)
  }, [])

  const _PRIMARY_ALERT = useMemo(() => alerts.find((alert) => alert.level === 'alert') || alerts[0] || null, [alerts])

  const markRead = (alert) => {
    const next = new Set(readKeys)
    next.add(alertKey(alert))
    window.localStorage.setItem(READ_KEY, JSON.stringify([...next]))
    setReadKeys(next)
    noteNotificationRead([alertKey(alert)]).catch(() => {})
  }

  const markAllRead = () => {
    const next = new Set(readKeys)
    alerts.forEach((alert) => next.add(alertKey(alert)))
    window.localStorage.setItem(READ_KEY, JSON.stringify([...next]))
    setReadKeys(next)
    noteNotificationRead(alerts.map(alertKey)).catch(() => {})
    setOpen(false)
  }

  const handleSelect = (alert) => {
    setOpen(false)
    if (alert.target) {
      openHubItem(alert.target)
      return
    }
    navTo(alert.action)
  }

  const topbarPortal = topbarTarget && prefs.showBell
    ? createPortal(
        <div className="brutti-notification-center">
          <button
            type="button"
            className="brutti-notification-trigger"
            aria-label={alerts.length && !prefs.dnd ? `${alerts.length} reminders need attention` : 'Notifications'}
            aria-expanded={open}
            onClick={(event) => {
              event.stopPropagation()
              // Opening the bell pulls the latest shared data from the other device now.
              if (!open) pullAllSharedData({ force: true }).catch(() => {})
              setOpen((value) => !value)
            }}
          >
            <BellIcon />
            {alerts.length && !prefs.dnd ? <span className={`brutti-notification-count${alerts.some((alert) => alert.level === 'overdue') ? ' is-overdue' : ''}`}>{alerts.length}</span> : null}
          </button>
          {open ? (
            <div className="brutti-notification-popover" role="dialog" aria-label="Marketing reminders" onClick={(event) => event.stopPropagation()}>
              <div className="brutti-notification-heading"><strong>Notifications</strong>{alerts.length ? <button type="button" onClick={markAllRead}>Mark all read</button> : null}</div>
              {alerts.length
                ? alerts.map((alert) => <NotificationItem key={alert.id} alert={alert} onSelect={handleSelect} onRead={markRead} />)
                : <div className="brutti-notification-item is-empty"><span className="brutti-notification-dot" /><span><strong>No reminder</strong><small className={prefs.enabled ? 'brutti-empty-hint' : undefined}>{prefs.enabled ? 'Action Center akan highlight review, posting hari ini dan connection yang perlukan perhatian.' : 'Notifikasi dimatikan dalam Tetapan.'}</small></span></div>}
            </div>
          ) : null}
        </div>,
        topbarTarget,
      )
    : null

  return <>{topbarPortal}</>
}
