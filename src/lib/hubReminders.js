// Shared helpers so the notification bell can jump to the real planner note,
// Content Studio record, or Marketing Tools campaign (Michelle, 3 Dec 2026).
import { formatDisplayDateFromKey } from './formatDate'
import { loadMarketingCampaigns } from './marketingToolsStore'

export const OPEN_HUB_ITEM_EVENT = 'brutti:open-hub-item'
export const CONTENT_KEY = 'brutti-content-v2'

export function openHubItem(target) {
  if (!target || typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent(OPEN_HUB_ITEM_EVENT, { detail: target }))
}

function readList(key) {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) || '[]')
    return Array.isArray(value) ? value : []
  } catch {
    return []
  }
}

const pad = (n) => String(n).padStart(2, '0')
const dayKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

export function contentAlerts() {
  const alerts = []
  readList(CONTENT_KEY).forEach((item) => {
    if (!item?.title || item.id == null) return
    const stage = String(item.stage || '')
    if (stage !== 'Review' && stage !== 'Scheduled') return
    const detail = [stage, item.updatedAt].filter(Boolean).join(' · ')
    alerts.push({
      id: `content-${item.id}-${stage.toLowerCase()}`,
      level: stage === 'Review' ? 'alert' : 'reminder',
      title: item.title,
      detail,
      action: 'Content Studio',
      button: 'Open Content',
      target: { page: 'studio', kind: 'content', id: item.id },
      order: stage === 'Review' ? 1 : 2,
    })
  })
  return alerts.slice(0, 8)
}

export function campaignAlerts(now = new Date()) {
  const today = dayKey(now)
  const tomorrow = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))
  const alerts = []
  loadMarketingCampaigns().forEach((campaign) => {
    if (!campaign?.name || campaign.id == null || campaign.status === 'Hidden') return
    const start = String(campaign.startDate || '')
    const end = String(campaign.endDate || '')
    const hasDate = /^\d{4}-\d{2}-\d{2}$/.test(start) || /^\d{4}-\d{2}-\d{2}$/.test(end)
    if (!hasDate) return
    let stamp = start || end
    if (start === today || end === today) stamp = today
    else if (start === tomorrow || end === tomorrow) stamp = tomorrow
    else if (start && end && start <= today && today <= end) stamp = today
    else return
    const range = [formatDisplayDateFromKey(start), end && end !== start ? formatDisplayDateFromKey(end) : ''].filter(Boolean).join(' – ')
    alerts.push({
      id: `campaign-${campaign.id}-${stamp}`,
      level: start === today || end === today ? 'alert' : 'reminder',
      title: campaign.name,
      detail: [campaign.tool, range].filter(Boolean).join(' · '),
      action: 'Marketing Tools',
      button: 'Open Campaign',
      target: { page: 'marketing-tools', kind: 'campaign', id: campaign.id },
      order: (() => { const [y, m, d] = String(stamp).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1).getTime() })(),
    })
  })
  return alerts.sort((a, b) => a.order - b.order).slice(0, 8)
}

