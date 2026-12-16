import { useEffect, useMemo, useRef, useState } from 'react'
import { loadMarketingCampaigns } from './lib/marketingToolsStore.js'
import { loadGitHubMarketingTools } from './lib/dataSource.js'
import { KOL_APPROACH_FIELDS, KOL_TEMPLATE_DEFAULT_CAMPAIGN, buildKolApproachMessage, campaignTemplateFill, initialKolCampaignPick, loadKolSenderName, saveKolCampaignPick, saveKolSenderName, templateCampaignOptions } from './lib/kolApproachTemplate.js'

function fallbackCopy(text) {
  const area = document.createElement('textarea')
  area.value = text
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.left = '-9999px'
  document.body.append(area)
  area.select()
  let ok = false
  try { ok = document.execCommand('copy') } catch { ok = false }
  area.remove()
  return ok
}

/** BD-82: approach message for one KOL. Copy only; nothing is sent. Hub language translates the field labels. */
export function KolApproachTemplateModal({ kol, toast, onClose }) {
  const [fields, setFields] = useState(() => {
    const list = loadMarketingCampaigns()
    const pick = initialKolCampaignPick(kol, list)
    const fill = campaignTemplateFill(list.find((c) => c && c.id === pick))
    return { sender: loadKolSenderName(), collab: fill.collab, date: fill.date, time: fill.time, place: fill.place }
  })
  // BD-82c: activities come from the linked KOL campaign's Notes (this device's Marketing Tools list,
  // refreshed from the shared GitHub marketing-tools.json when reachable).
  const [campaigns, setCampaigns] = useState(() => loadMarketingCampaigns())
  useEffect(() => {
    let cancelled = false
    loadGitHubMarketingTools()
      .then((remote) => {
        if (cancelled || !Array.isArray(remote)) return
        const byId = new Map()
        const time = (c) => Date.parse(c?.updatedAt || c?.createdAt || '') || 0
        for (const c of [...remote, ...loadMarketingCampaigns()]) {
          const prev = byId.get(c?.id)
          if (!prev || time(c) >= time(prev)) byId.set(c?.id, c)
        }
        setCampaigns([...byId.values()])
      })
      .catch(() => { /* offline: keep this device's campaigns */ })
    return () => { cancelled = true }
  }, [])
  // BD-82d: Michelle picks the campaign herself. Remembered per KOL; otherwise the linked campaign; else default.
  const [campaignPick, setCampaignPick] = useState(() => initialKolCampaignPick(kol, loadMarketingCampaigns()))
  const [pickTouched, setPickTouched] = useState(false)
  const fieldsDirty = useRef(false)
  const campaignOptions = useMemo(() => templateCampaignOptions(campaigns), [campaigns])
  const fillFromCampaign = (campaignId, list = campaigns) => {
    const chosen = (Array.isArray(list) ? list : []).find((c) => c && c.id === campaignId)
    const fill = campaignTemplateFill(chosen)
    setFields((current) => ({ ...current, collab: fill.collab, date: fill.date, time: fill.time, place: fill.place }))
  }
  useEffect(() => {
    if (pickTouched || fieldsDirty.current) return
    const next = initialKolCampaignPick(kol, campaigns)
    setCampaignPick(next)
    fillFromCampaign(next, campaigns)
  }, [campaigns, kol, pickTouched])
  const chooseCampaign = (event) => {
    const value = event.target.value
    setPickTouched(true)
    setCampaignPick(value)
    saveKolCampaignPick(kol, value)
    fillFromCampaign(value)
  }
  const message = useMemo(() => buildKolApproachMessage(kol, fields, campaigns, campaignPick), [kol, fields, campaigns, campaignPick])
  const update = (key) => (event) => {
    const value = event.target.value
    if (key !== 'sender') fieldsDirty.current = true
    setFields((current) => ({ ...current, [key]: value }))
    if (key === 'sender') saveKolSenderName(value)
  }
  const copy = () => {
    const done = () => toast?.('Copied')
    const failed = () => toast?.('Could not copy. Select the text and copy it manually.')
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(message).then(done).catch(() => (fallbackCopy(message) ? done() : failed()))
      return
    }
    if (fallbackCopy(message)) done()
    else failed()
  }
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal plan-modal kol-modal kol-template-modal" role="dialog" aria-modal="true" aria-label={`Template mesej untuk ${kol.name}`}>
        <div className="modal-head"><div><span className="eyebrow">TEMPLATE MESEJ KOL</span><h2>{kol.name}</h2></div><button type="button" className="icon-button" aria-label="Close" onClick={onClose}>✕</button></div>
        <div className="kol-template-fields">
          {KOL_APPROACH_FIELDS.map((field) => (
            <label key={field.key} className={`kol-template-field kol-template-field-${field.key}`}>
              <span className="kol-add-label">{field.label}</span>
              <input value={fields[field.key]} onChange={update(field.key)} placeholder={field.placeholder} autoComplete="off"/>
            </label>
          ))}
        </div>
        <label className="kol-template-campaign">
          <span className="kol-add-label">Campaign</span>
          <select className="mt-select" value={campaignOptions.some((c) => c.id === campaignPick) ? campaignPick : KOL_TEMPLATE_DEFAULT_CAMPAIGN} onChange={chooseCampaign} aria-label="Campaign">
            <option value={KOL_TEMPLATE_DEFAULT_CAMPAIGN}>Tiada / default</option>
            {campaignOptions.map((c) => <option key={c.id} value={c.id}>{c.tool === 'KOL' ? c.name : `${c.name} (${c.tool})`}</option>)}
          </select>
        </label>
        <pre className="kol-template-preview" aria-label="Preview mesej" tabIndex={0}>{message}</pre>
        <div className="modal-actions kol-template-actions"><div /><div><button type="button" className="button secondary" onClick={onClose}>Close</button><button type="button" className="button primary kol-template-copy" onClick={copy}>Copy</button></div></div>
      </div>
    </div>
  )
}
