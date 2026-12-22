// Sync back-off (22 Dec 2026): when the shared storage refuses requests (for example the
// Cloudflare free daily limit is used up, HTTP 5xx / 429), stop retrying every 15 s.
// Offline / network errors do not back off, so syncing resumes as soon as the internet is back. Each failure in a row
// doubles the wait: 30 s, 1 min, 2 min ... up to 15 min. A success clears it, and a manual
// Sync / Try again (force) always tries straight away.
export const BACKOFF_BASE_MS = 30 * 1000
export const BACKOFF_MAX_MS = 15 * 60 * 1000

export function createSyncBackoff({ now = () => Date.now() } = {}) {
  let failures = 0
  let until = 0
  return {
    blocked: (force = false) => !force && failures > 0 && now() < until,
    fail: (error) => {
      const status = Number(error?.status) || 0
      if (status !== 429 && status < 500) return
      failures += 1
      until = now() + Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (failures - 1))
    },
    ok: () => { failures = 0; until = 0 },
    info: () => ({ failures, until }),
  }
}
