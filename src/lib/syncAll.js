// Pull every shared list right now (22 Dec 2026): used by the top-right Sync button,
// Settings Save, and opening the notification bell so every page stays in step across
// laptop and phone without waiting for the next timer.
import { plannerSync } from './plannerSync.js'
import { campaignSync } from './campaignSync.js'
import { filesSync } from './filesSync.js'
import { contentSync, ideaSync } from './recordListSync.js'
import { workspaceNotesSync } from './workspaceNotesSync.js'
import { syncNotificationRead } from './notificationReadSync.js'

export const SYNC_PULL_EVENT = 'brutti:sync-pull-done'
export const KOL_REFRESH_EVENT = 'brutti:kol-refresh'

export async function pullAllSharedData({ force = false } = {}) {
  const options = force ? { force: true } : undefined
  const jobs = [
    ['planner', () => plannerSync().sync(options)],
    ['campaigns', () => campaignSync().sync(options)],
    ['files', () => filesSync().sync(options)],
    ['content', () => contentSync().sync(options)],
    ['idea-vault', () => ideaSync().sync(options)],
    ['workspace-notes', () => workspaceNotesSync().sync(options)],
    ['notification-read', () => syncNotificationRead(options)],
  ]
  const settled = await Promise.allSettled(jobs.map(([, job]) => Promise.resolve().then(job)))
  const errors = []
  settled.forEach((entry, index) => {
    const name = jobs[index][0]
    if (entry.status === 'rejected') {
      errors.push({ name, message: entry.reason?.message || `${name} sync failed.` })
    } else if (entry.value?.error) {
      errors.push({ name, message: String(entry.value.error) })
    }
  })
  try { window.dispatchEvent(new CustomEvent(KOL_REFRESH_EVENT)) } catch { /* no window */ }
  try { window.dispatchEvent(new CustomEvent(SYNC_PULL_EVENT, { detail: { ok: errors.length === 0, errors } })) } catch { /* no window */ }
  return { ok: errors.length === 0, failed: errors.length, errors, results: settled }
}
