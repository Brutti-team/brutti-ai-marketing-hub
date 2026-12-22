import { useEffect, useState } from 'react'
import { generateBmCaptions, isBlankField, productDetails } from './lib/bmCaptionGenerator'
import { POST_TYPES, studioPostTypeById, studioInputState } from './lib/bmPostTypes'
import { bruttiFbCaptionPlaybook } from './lib/bruttiFbCaptionPlaybook.js'
import { buildGeminiCaptionRequest, finalizeGeminiCaptions } from './lib/bmGeminiCaption'
import { callMarketingApi } from './lib/googleWorkspace'
import { USE_GEMINI_ASSIST } from './lib/dataSource.js'
import './bm-caption-studio.css'

const NO_PRODUCT = ''

// Content Studio form chrome. Hidden for now (Michelle, 25 Nov 2026). Code kept.
const SHOW_STUDIO_STEP_HEADER = false
const SHOW_STUDIO_TIKTOK_CHECKBOX = false
const SHOW_STUDIO_GEMINI_NOTE = false
const SHOW_STUDIO_EMPTY_RESULT = false
// Product field is the same mint pill dropdown as Type of post (Michelle, 16 Dec). Set false for the old type-a-name box.
const SHOW_STUDIO_PRODUCT_DROPDOWN = true
// Hidden (Michelle, 26 Nov): the 'Generate another variation' button and the 'Choose a product first.' hint. Set true to bring them back.
const SHOW_STUDIO_VARIATION_BUTTON = false
const SHOW_STUDIO_PRODUCT_HINT = false
// Product details checklist under Note (Michelle, 26 Nov). Rows are editable; nothing is prefilled except the labels.
const SHOW_STUDIO_PRODUCT_DETAILS = true
// Include checkboxes on each Product details row. Hidden (Michelle, 26 Nov 2026). Set true to show them again. Filling a value still marks the row as included.
const SHOW_STUDIO_DETAIL_CHECKBOX = false
// Per-row × remove buttons on Product details (Dimensions, Materials & Finishing, Price).
const SHOW_STUDIO_DETAIL_REMOVE = true
// + Add item under Product details, next to Generate caption. Hidden (Michelle, 16 Dec 2026). Set true to show it again.
const SHOW_STUDIO_DETAIL_ADD = false
// Caption output (Michelle, 30 Nov 2026). Combined FB & IG, always show a short TikTok box.
const SHOW_COMBINED_FB_IG_CAPTION = true
const SHOW_TIKTOK_CAPTION = true
// Hidden helper and Gemini-unavailable status. Set true to bring them back.
const SHOW_CAPTION_HELPER_HINT = false
const SHOW_CAPTION_TEMPLATE_STATUS = false
const DEFAULT_DETAIL_ROWS = ['Dimensions', 'Materials & Finishing', 'Price']
// The prefilled row names follow the App language setting. The text sent to the caption generator always uses the English names.
const DETAIL_ROW_LABELS_BM = { Dimensions: 'Dimensi', 'Materials & Finishing': 'Bahan & Kemasan', Price: 'Harga' }
const uiLanguage = () => { try { return window.localStorage.getItem('brutti-ui-language-v1') === 'en' ? 'en' : 'bm' } catch { return 'bm' } }
const defaultRowLabel = (label, language = uiLanguage()) => (language === 'bm' ? DETAIL_ROW_LABELS_BM[label] || label : label)
const canonicalRowLabel = (label) => Object.keys(DETAIL_ROW_LABELS_BM).find((key) => DETAIL_ROW_LABELS_BM[key] === label) || label
// Empty-state text under "Ready to generate." follows the chosen post type.
const EMPTY_COPY = {
  product: 'Choose a product from the Product Library, then press Generate caption. Facebook and Instagram are generated together.',
  optional: 'Choose a product, or write a topic and key points, then press Generate caption. Facebook and Instagram are generated together.',
  topic: 'Write the topic and key points for this post (date, time, place, what to say), then press Generate caption. Facebook and Instagram are generated together.',
}
const EMPTY_FACT = "not filled, won't be included"

function clean(value = '') {
  return String(value ?? '').replace(/\s+/g, ' ').trim()
}

function optionValue(product) {
  return String(product.id || product.name)
}

function copyText(text, toast) {
  const done = () => toast('Caption copied.')
  const failed = () => toast('Could not copy. Select the text and copy it manually.')
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).then(done).catch(() => {
      if (fallbackCopy(text)) done()
      else failed()
    })
    return
  }
  if (fallbackCopy(text)) done()
  else failed()
}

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

function FactPreview({ product }) {
  if (!product) return null
  const finishing = productDetails(product).finishing
  const rows = [
    ['Price', product.price],
    ['Material', product.material],
    ['Dimensions', product.dimensions],
    ['Colour', product.colour || product.color],
    ['Finishing', finishing],
  ]
  return (
    <ul className="bm-caption-facts">
      {rows.map(([label, value]) => {
        const filled = !isBlankField(value)
        return (
          <li key={label}>
            <strong>{label}</strong>
            <span>{filled ? clean(value) : EMPTY_FACT}</span>
          </li>
        )
      })}
    </ul>
  )
}

function CaptionCard({ platform, text, onChange, onCopy, hint, rows = 16, compact = false }) {
  return (
    <article className={`bm-caption-card${compact ? ' is-compact' : ''}`}>
      <div className="bm-caption-card-head">
        <h3>{platform}</h3>
        <button type="button" className="button secondary small" onClick={onCopy} disabled={!text}>Copy {platform}</button>
      </div>
      {SHOW_CAPTION_HELPER_HINT && hint ? <p className="bm-caption-hint">{hint}</p> : null}
      <textarea
        data-user-content="true"
        readOnly={!text}
        rows={rows}
        value={text}
        onChange={onChange}
        aria-label={`Caption ${platform}`}
        placeholder="The caption will appear here."
      />
    </article>
  )
}

export default function BmCaptionStudio({ productOptions = [], toast }) {
  const [productId, setProductId] = useState(NO_PRODUCT)
  const [productText, setProductText] = useState('')
  const [topic, setTopic] = useState('')
  const [goal, setGoal] = useState('highlight')
  const [note, setNote] = useState('')
  const [actualUse, setActualUse] = useState('')
  const [detailRows, setDetailRows] = useState(() => DEFAULT_DETAIL_ROWS.map((label) => ({ label: defaultRowLabel(label), value: '', done: false })))
  const [showTikTok, setShowTikTok] = useState(false)
  const [variation, setVariation] = useState(0)
  const [result, setResult] = useState(null)
  const [busy, setBusy] = useState(false)

  const typedName = clean(productText)
  const typedMatch = productOptions.find((item) => item?.name && clean(item.name).toLowerCase() === typedName.toLowerCase()) || null
  const product = SHOW_STUDIO_PRODUCT_DROPDOWN
    ? productOptions.find((item) => optionValue(item) === productId) || null
    : typedMatch
  // A typed name that is not in the library is used as the product name (no library facts are invented for it).
  const customName = SHOW_STUDIO_PRODUCT_DROPDOWN || typedMatch ? '' : typedName
  // Post type decides which fields show (Michelle, 7 Dec 2026): Product is required for Product highlight and
  // Promotion, optional for Project, Behind the scenes and Tips, and hidden for Event, Hiring and Custom.
  const postType = studioPostTypeById(goal)
  const state = studioInputState(postType, { hasProduct: Boolean(product || customName), topic, note })
  const { topicMode, canGenerate } = state
  const productForType = state.productUsed ? product : null
  const customForType = state.productUsed ? customName : ''
  const selectedProductName = productForType?.name || customForType
  const requiresMoonPanelUse = goal === 'highlight' && /moon\s*panel/i.test(selectedProductName)
  const canGenerateNow = canGenerate && (!requiresMoonPanelUse || Boolean(actualUse.trim()))

  // Switching the App language renames only the prefilled rows that were not edited.
  useEffect(() => {
    const onLanguageChange = (event) => {
      const language = event.detail?.language === 'en' ? 'en' : 'bm'
      setDetailRows((rows) => rows.map((row) => {
        const base = canonicalRowLabel(row.label)
        return DEFAULT_DETAIL_ROWS.includes(base) ? { ...row, label: defaultRowLabel(base, language) } : row
      }))
    }
    window.addEventListener('brutti:languagechange', onLanguageChange)
    return () => window.removeEventListener('brutti:languagechange', onLanguageChange)
  }, [])

  const clearResult = () => setResult(null)
  const setRow = (index, patch) => { setDetailRows((rows) => rows.map((row, at) => (at === index ? { ...row, ...patch } : row))); clearResult() }
  // Checked rows with a value are added to the note sent to the generator: "Product details: Dimensions: ..., Price: ...".
  // Filled checklist values become product fields (never price in the caption).
  // They are not pasted into the Note, so size and material stay in Product Details only.
  const detailOverlay = {}
  if (SHOW_STUDIO_PRODUCT_DETAILS && !topicMode) {
    for (const row of detailRows) {
      if (!row.done || !clean(row.value)) continue
      const key = canonicalRowLabel(clean(row.label))
      if (key === 'Dimensions') detailOverlay.dimensions = clean(row.value)
      if (key === 'Materials & Finishing') detailOverlay.material = clean(row.value)
    }
  }
  const noteForCaption = note

  const run = async (nextVariation) => {
    if (busy) return
    if (!canGenerate) {
      toast(postType.product === 'required' ? 'Choose a product first.' : postType.product === 'hidden' ? 'Write a topic first.' : 'Choose a product or write a topic first.')
      return
    }
    if (requiresMoonPanelUse && !actualUse.trim()) {
      toast('Please specify whether the Moon Panel is for Decoration or Prop.')
      return
    }
    const productForCaption = productForType || customForType
      ? { ...(productForType || { name: customForType }), ...detailOverlay, ...(goal === 'highlight' ? { actualUse: actualUse.trim() } : {}) }
      : null
    const input = {
      product: productForCaption,
      topic: topicMode ? topic : '',
      goal: postType.id,
      note: noteForCaption,
      variation: nextVariation,
    }
    setBusy(true)
    let output = null
    try {
      // Gemini assist is off (USE_GEMINI_ASSIST): local template captions only.
      const request = USE_GEMINI_ASSIST ? buildGeminiCaptionRequest(input) : null
      if (request) {
        const data = await callMarketingApi('generate_bm_caption', { request })
        output = data && data.text ? finalizeGeminiCaptions(data.text, input) : null
        if (data && data.text && !output) {
          const retry = buildGeminiCaptionRequest({ ...input, strict: true })
          const retryData = retry ? await callMarketingApi('generate_bm_caption', { request: retry }) : null
          output = retryData && retryData.text ? finalizeGeminiCaptions(retryData.text, { ...input, allowSoft: true }) : null
        }
      }
    } catch {
      output = null
    }
    if (!output) output = { ...generateBmCaptions(input), source: 'template' }
    setVariation(output.variation)
    setResult(output)
    setBusy(false)
    if (output.source !== 'template') toast(nextVariation === 0 ? 'Caption generated.' : 'Another variation is ready.')
  }

  const updateDraft = (field) => (event) => {
    const value = event.target.value
    setResult((current) => {
      if (!current) return current
      if (SHOW_COMBINED_FB_IG_CAPTION && field === 'facebook') return { ...current, facebook: value, instagram: value }
      return { ...current, [field]: value }
    })
  }

  const emptyCopy = postType.product === 'required' ? EMPTY_COPY.product : postType.product === 'optional' ? EMPTY_COPY.optional : EMPTY_COPY.topic

  return (
    <div className="bm-caption-studio" data-caption-playbook={bruttiFbCaptionPlaybook.version} data-caption-goal={bruttiFbCaptionPlaybook.primary_goal}>
      <div className={`bm-caption-layout ${result ? 'has-output' : ''}`}>
        <form className="bm-caption-form" onSubmit={(event) => { event.preventDefault(); run(0) }}>
          {SHOW_STUDIO_STEP_HEADER ? (
          <div className="form-section-head">
            <span>01</span>
            <div>
              <strong>Free caption generator</strong>
              <p>Bahasa Malaysia, one point, and only facts that are actually filled in.</p>
            </div>
          </div>
          ) : null}

          <div className={`bm-caption-row${state.productShown ? '' : ' is-single'}`}>
          <label>
            Type of post
            <select aria-label="Type of post" value={postType.id} onChange={(event) => { setGoal(event.target.value); clearResult() }}>
              {POST_TYPES.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          {state.productShown ? (SHOW_STUDIO_PRODUCT_DROPDOWN ? (
          <label>
            {postType.product === 'optional' ? 'Product (optional)' : 'Product'}
            <select aria-label="Product" value={productId} onChange={(event) => { setProductId(event.target.value); clearResult() }}>
              <option value={NO_PRODUCT}>Choose a product</option>
              {productOptions.filter((item) => item?.name).map((item) => (
                <option key={optionValue(item)} value={optionValue(item)}>{item.name}</option>
              ))}
            </select>
          </label>
          ) : (
          <label>
            {postType.product === 'optional' ? 'Product (optional)' : 'Product'}
            <input
              type="text"
              list="bm-product-suggestions"
              value={productText}
              autoComplete="off"
              onChange={(event) => { setProductText(event.target.value); clearResult() }}
              placeholder="Type a product name or pick one"
            />
            <datalist id="bm-product-suggestions">
              {productOptions.filter((item) => item?.name).map((item) => <option key={optionValue(item)} value={item.name} />)}
            </datalist>
          </label>
          )) : null}
          </div>
          <FactPreview product={productForType} />

          {topicMode ? (
            <label>
              {postType.product === 'optional' ? 'Topic (if no product)' : 'Topic'}
              <input
                type="text"
                value={topic}
                autoComplete="off"
                onChange={(event) => { setTopic(event.target.value); clearResult() }}
                placeholder={postType.topicPlaceholder || 'What is this post about?'}
              />
            </label>
          ) : null}

          {!topicMode && goal === 'highlight' && (productForType || customForType) ? (
            <label>
              Actual Use (function, decoration or prop)
              <input
                type="text"
                value={actualUse}
                onChange={(event) => { setActualUse(event.target.value); clearResult() }}
                placeholder="e.g. Decoration, Prop, or its daily function"
                aria-label="Actual Use (function, decoration or prop)"
              />
            </label>
          ) : null}

          <label>
            {topicMode ? 'Key points' : 'Note'}
            <textarea
              rows="4"
              value={note}
              onChange={(event) => { setNote(event.target.value); clearResult() }}
              placeholder={topicMode ? (postType.pointsPlaceholder || 'Facts to include, one per line') : 'example: steel legs, wood top, open concept'}
            />
          </label>

          {SHOW_STUDIO_PRODUCT_DETAILS && !topicMode ? (
          <div className={`bm-details${SHOW_STUDIO_DETAIL_REMOVE ? '' : ' no-remove'}`}>
            <span className="bm-details-title">Product details</span>
            {detailRows.map((row, index) => (
              <div className={`bm-details-row ${row.done ? 'is-done' : ''}`} key={index}>
                {SHOW_STUDIO_DETAIL_CHECKBOX ? <input type="checkbox" checked={row.done} onChange={(event) => setRow(index, { done: event.target.checked })} aria-label="Include" /> : null}
                <input type="text" className="bm-details-label" value={row.label} onChange={(event) => setRow(index, { label: event.target.value })} aria-label="Detail name" />
                <input type="text" className="bm-details-value" value={row.value} placeholder="Fill in" onChange={(event) => setRow(index, { value: event.target.value, done: event.target.value.trim() ? true : row.done })} aria-label="Detail value" />
                {SHOW_STUDIO_DETAIL_REMOVE ? <button type="button" className="bm-details-remove" aria-label="Remove item" title="Remove item" onClick={() => { setDetailRows((rows) => rows.filter((_, at) => at !== index)); clearResult() }}>×</button> : null}
              </div>
            ))}
            {SHOW_STUDIO_DETAIL_ADD ? <button type="button" className="button secondary small bm-details-add" onClick={() => { setDetailRows((rows) => [...rows, { label: '', value: '', done: false }]); clearResult() }}>+ Add item</button> : null}
          </div>
          ) : null}

          {SHOW_STUDIO_TIKTOK_CHECKBOX ? (
          <label className="checkbox-row bm-caption-check">
            <input type="checkbox" checked={showTikTok} onChange={(event) => setShowTikTok(event.target.checked)} />
            <span>Show a short TikTok caption (optional)</span>
          </label>
          ) : null}

          <div className={`bm-caption-actions ${SHOW_STUDIO_VARIATION_BUTTON ? '' : 'is-single'}`}>
            <button className="button primary" type="submit" disabled={busy || !canGenerateNow}>{busy ? 'Generating…' : 'Generate caption'}</button>
            {SHOW_STUDIO_VARIATION_BUTTON ? <button className="button secondary" type="button" disabled={busy || !canGenerate} onClick={() => run(result ? variation + 1 : 1)}>Generate another variation</button> : null}
          </div>
          {SHOW_STUDIO_PRODUCT_HINT && postType.product === 'required' && !productForType && !customForType ? <p className="bm-caption-disclaimer">Choose a product first.</p> : null}
          {SHOW_STUDIO_GEMINI_NOTE ? <p className="bm-caption-disclaimer">The generator tries free Gemini first. If Gemini is unavailable, the in-browser template is used. Check the caption before posting. Empty fields are not filled with new numbers or claims.</p> : null}
        </form>

        {result || SHOW_STUDIO_EMPTY_RESULT ? (
        <section className="bm-caption-results" aria-live="polite">
          <div className="bm-caption-results-head">
            <span className="eyebrow">BAHASA MALAYSIA RESULT</span>
            <strong>{result ? `Variation ${result.variation + 1}` : 'Not generated yet'}</strong>
            {SHOW_CAPTION_TEMPLATE_STATUS && result?.source === 'template' ? <p className="bm-caption-fallback">Using template (Gemini unavailable)</p> : null}
          </div>
          {result ? (
            <>
              {SHOW_COMBINED_FB_IG_CAPTION ? (
                <CaptionCard platform="Facebook & Instagram" text={result.facebook} onChange={updateDraft('facebook')} onCopy={() => copyText(result.facebook, toast)} hint="4 short lines (Reach playbook: 1–4, Studio keeps 4–5). Story or scene hook. Product details below when present. No hashtags, no POV." rows={8} />
              ) : (
                <>
                  <CaptionCard platform="Facebook" text={result.facebook} onChange={updateDraft('facebook')} onCopy={() => copyText(result.facebook, toast)} />
                  <CaptionCard platform="Instagram" text={result.instagram} onChange={updateDraft('instagram')} onCopy={() => copyText(result.instagram, toast)} hint="4 short lines (Reach playbook: 1–4, Studio keeps 4–5). Story or scene hook. Product details below when present. No hashtags, no POV." />
                </>
              )}
              {SHOW_TIKTOK_CAPTION || showTikTok ? (
                <CaptionCard platform="TikTok" text={result.tiktok} onChange={updateDraft('tiktok')} onCopy={() => copyText(result.tiktok, toast)} hint="4 to 5 caption lines. Product details below when present. No hashtags or analytics." rows={5} compact />
              ) : null}
            </>
          ) : (
            <div className="bm-caption-empty">
              <h3>Ready to generate.</h3>
              <p>{emptyCopy}</p>
            </div>
          )}
        </section>
        ) : null}
      </div>
    </div>
  )
}
