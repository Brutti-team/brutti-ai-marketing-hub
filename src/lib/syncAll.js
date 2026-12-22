// Pull every shared list right now (22 Dec 2026): used when the notification bell opens,
// so the bell shows what the other device saved without waiting for the next timer.
import { plannerSync } from './plannerSync.js'
import { campaignSync } from './campaignSync.js'
import { filesSync } from './filesSync.js'
import { contentSync, ideaSync } from './recordListSync.js'
import { syncNotificationRead } from './notificationReadSync.js'

export const SYNC_PULL_EVENT = 'brutti:sync-pull-done'

export async function pullAllSharedData() {
  const jobs = [
    () => plannerSync().sync(),
    () => campaignSync().sync(),
    () => filesSync().sync(),
    () => contentSync().sync(),
    () => ideaSync().sync(),
    () => syncNotificationRead(),
  ]
  const results = await Promise.allSettled(jobs.map((job) => Promise.resolve().then(job)))
  try { window.dispatchEvent(new CustomEvent(SYNC_PULL_EVENT)) } catch { /* no window */ }
  return results
}
