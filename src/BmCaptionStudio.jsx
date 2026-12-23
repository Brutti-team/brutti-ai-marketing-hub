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
// One general caption is used across all publishing platforms.
// Hidden helper and Gemini-unavailable status. Set true to bring them back.
const SHOW_CAPTION_HELPER_HINT = false
const SHOW_CAPTION_TEMPLATE_STATUS = false
// Empty-state text under "Ready to generate." follows the chosen post type.
const EMPTY_COPY = {
  product: 'Choose a product from the Product Library, then press Generate caption. One caption will be ready for all platforms.',
  optional: 'Choose a product, or write a topic and key points, then press Generate caption. One caption will be ready for all platforms.',
  topic: 'Write the topic and key points for this post (date, time, place, what to say), then press Generate caption. One caption will be ready for all platforms.',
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
  const [keyFeatures, setKeyFeatures] = useState('')
  const [actualUse, setActualUse] = useState('')
  const [category, setCategory] = useState('')
  const [size, setSize] = useState('')
  const [materials, setMaterials] = useState('')
  const [finishing, setFinishing] = useState('')
  const [specialMotif, setSpecialMotif] = useState('')
  const [motifName, setMotifName] = useState('')
  const [captionLanguage, setCaptionLanguage] = useState('default')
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

  useEffect(() => {
    if (!product) return
    const savedDetails = productDetails(product)
    setCategory(product.sourceStatus === 'Verified name' ? '' : clean(product.category))
    setSize(savedDetails.dimensions)
    setMaterials(savedDetails.materials)
    setFinishing(savedDetails.finishing)
    setActualUse(clean(product.actualUse))
    setSpecialMotif(clean(product.specialMotif))
    setMotifName(clean(product.motifName))
  }, [productId, product])

  const clearResult = () => setResult(null)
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
      ? { ...(productForType || { name: customForType }), category: clean(category), dimensions: clean(size), materials: clean(materials), finishing: clean(finishing), keyFeatures: clean(keyFeatures), actualUse: clean(actualUse), specialMotif: clean(specialMotif), motifName: clean(motifName), captionLanguage }
      : null
    const input = {
      product: productForCaption,
      topic: topicMode ? topic : '',
      goal: postType.id,
      note: noteForCaption,
      keyFeatures: clean(keyFeatures),
      extraNote: topicMode ? '' : clean(note),
      captionLanguage,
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
    const generalCaption = String(output.facebook || output.instagram || '').trim()
    output = { ...output, facebook: generalCaption, instagram: generalCaption, tiktok: generalCaption }
    setVariation(output.variation)
    setResult(output)
    setBusy(false)
    if (output.source !== 'template') toast(nextVariation === 0 ? 'Caption generated.' : 'Another variation is ready.')
  }

  const updateDraft = (field) => (event) => {
    const value = event.target.value
    setResult((current) => {
      if (!current) return current
      if (field === 'facebook') return { ...current, facebook: value, instagram: value, tiktok: value }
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
            <select aria-label="Product" value={productId} onChange={(event) => { setProductId(event.target.value); setCategory(''); setSize(''); setMaterials(''); setFinishing(''); setKeyFeatures(''); setActualUse(''); setSpecialMotif(''); setMotifName(''); clearResult() }}>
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

          {!topicMode && (productForType || customForType) ? (
            <>
              <label>Category<input type="text" value={category} onChange={(event) => { setCategory(event.target.value); clearResult() }} placeholder="e.g. Kiosks, Panels, Racks & Shelves" /></label>
              <label>Key Features (optional)<textarea rows="3" value={keyFeatures} onChange={(event) => { setKeyFeatures(event.target.value); clearResult() }} placeholder="List only confirmed features" /></label>
              <label>Actual Use (function, decoration or prop)<input type="text" value={actualUse} onChange={(event) => { setActualUse(event.target.value); clearResult() }} placeholder="e.g. Decoration, Prop, or its daily function" /></label>
              {SHOW_STUDIO_PRODUCT_DETAILS && !topicMode ? (
              <div className="bm-details">
                <span className="bm-details-title">Product details</span>
                <label>Size<input type="text" value={size} onChange={(event) => { setSize(event.target.value); clearResult() }} placeholder="Fill in size" /></label>
                <label>Materials<input type="text" value={materials} onChange={(event) => { setMaterials(event.target.value); clearResult() }} placeholder="Fill in materials" /></label>
                <label>Finishing<input type="text" value={finishing} onChange={(event) => { setFinishing(event.target.value); clearResult() }} placeholder="Fill in finishing / colour" /></label>
                {SHOW_STUDIO_DETAIL_ADD ? <button type="button" className="button secondary small bm-details-add">+ Add item</button> : null}
              </div>
              ) : null}
              <label>Special Motif<select value={specialMotif} onChange={(event) => { setSpecialMotif(event.target.value); clearResult() }}><option value="">Choose if applicable</option><option value="Islamic">Islamic</option><option value="Traditional">Traditional</option><option value="None">None</option></select></label>
              <label>Motif Name (optional)<input type="text" value={motifName} onChange={(event) => { setMotifName(event.target.value); clearResult() }} placeholder="Enter the confirmed motif name" /></label>
              <label>Caption Language<select value={captionLanguage} onChange={(event) => { setCaptionLanguage(event.target.value); clearResult() }}><option value="default">Default</option><option value="simple-english">Simple English</option></select></label>
              <label>Extra Note (optional)<textarea rows="3" value={note} onChange={(event) => { setNote(event.target.value); clearResult() }} placeholder="Any additional confirmed context" /></label>
            </>
          ) : null}

          {topicMode ? (
            <label>
              Key points
              <textarea rows="4" value={note} onChange={(event) => { setNote(event.target.value); clearResult() }} placeholder={postType.pointsPlaceholder || 'Facts to include, one per line'} />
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
              <CaptionCard platform="General caption" text={result.facebook} onChange={updateDraft('facebook')} onCopy={() => copyText(result.facebook, toast)} hint="One caption for Facebook, Instagram, TikTok and other platforms. Product details appear below when available. No hashtags or POV." rows={8} />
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
