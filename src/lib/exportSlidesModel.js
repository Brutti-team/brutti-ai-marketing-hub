// Export slide (BD-89): turns the dashboard's current numbers into the text and
// figures of the 5-slide PowerPoint (.pptx). Pure functions only, so they can be tested without a browser.
// Only public post numbers and captions go in. No prices, tokens or other secrets.

const EN_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const pad2 = (value) => String(value).padStart(2, '0')

export const SLIDE_FOOTER = 'Brutti · Facebook & Instagram Marketing Report'

export function fmtNum(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
  const n = Number(value)
  if (Math.abs(n) >= 10000) return new Intl.NumberFormat('en-MY', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
  return new Intl.NumberFormat('en-MY').format(Math.round(n))
}
export function fmtFull(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
  return new Intl.NumberFormat('en-MY').format(Math.round(Number(value)))
}
export function fmtPct(value) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `${value.toFixed(value >= 10 ? 1 : 2)}%`
}
export function fmtChange(current, previous) {
  if (current === null || current === undefined || previous === null || previous === undefined || previous === 0) return null
  return ((current - previous) / previous) * 100
}

export function dateText(time) {
  const d = new Date(time)
  return `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`
}
export function isoDay(time) {
  const d = new Date(time)
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`
}
export function bmMonthYear(key) {
  const year = String(key).slice(0, 4)
  const month = Number(String(key).slice(5, 7))
  return `${EN_MONTHS[month - 1] || ''} ${year}`.trim()
}
export function periodTitle({ monthKey, days }) {
  if (monthKey) return bmMonthYear(monthKey)
  if (Number(days) === 7) return 'Last week'
  if (Number(days) === 365) return 'Last year'
  return 'Last month'
}
export function postTypeLabel(type) {
  if (type === 'Gambar') return 'Picture'
  return type || 'Post'
}

// Axis: top value plus evenly spaced whole-number ticks (e.g. 0, 25, 50, 75, 100).
export function niceTop(value) {
  if (!(value > 0)) return 1
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= value) || 10
  return step * power
}
export function axisTicks(maxValue) {
  let top = niceTop(maxValue)
  if (!Number.isInteger(top)) top = Math.ceil(top)
  const parts = [4, 5, 2, 3, 1].find((d) => top % d === 0 && Number.isInteger(top / d)) || 1
  return { top, ticks: Array.from({ length: parts + 1 }, (_, i) => (top / parts) * i) }
}
// Which x-axis labels to draw: every Nth, always the last, never one squeezed against the last.
export function labelIndexes(count, width) {
  if (count <= 0) return []
  const perLabel = 105
  const fit = Math.max(2, Math.floor(width / perLabel))
  const step = Math.max(1, Math.ceil(count / fit))
  const list = []
  for (let i = 0; i < count; i += step) if (count - 1 - i >= step || i === count - 1) list.push(i)
  if (!list.includes(count - 1)) list.push(count - 1)
  return list
}

export function exportFileName({ rangeFrom, rangeTo, platform }) {
  const suffix = platform === 'facebook' ? '-Facebook' : platform === 'instagram' ? '-Instagram' : ''
  return `Brutti-Marketing-Report-${isoDay(rangeFrom)}_${isoDay(rangeTo)}${suffix}.pptx`
}

const NAMES = { facebook: 'Facebook', instagram: 'Instagram' }

// input: { platform, monthKey, days, topMonthKey, labels[], dayTimes[], series[{id,name,color,values}],
//          now, before, fb, ig (each { posts, views, reach, interactions, rate }), topPosts[], syncedAt, rangeFrom, rangeTo }
export function buildSlideModel(input) {
  const platform = input.platform || 'all'
  const showFb = platform !== 'instagram'
  const showIg = platform !== 'facebook'
  const title = periodTitle(input)
  const rangeText = `${dateText(input.rangeFrom)} to ${dateText(input.rangeTo)}`
  const now = input.now || {}
  const before = input.before || {}

  const kpi = (label, value, current, previous, note, tone) => {
    const delta = fmtChange(current, previous)
    return { label, value, delta: delta === null ? null : `${delta >= 0 ? '▲' : '▼'} ${Math.abs(delta).toFixed(1)}%`, up: delta !== null && delta >= 0, note, tone }
  }
  const kpis = [
    kpi('Views', fmtNum(now.views), now.views, before.views, 'vs previous period', '#dff3e7'),
    kpi('Reach', fmtNum(now.reach), now.reach, before.reach, 'total across posts', '#dde9fb'),
    kpi('Interactions', fmtNum(now.interactions), now.interactions, before.interactions, 'vs previous period', '#fbe3d6'),
    kpi('Posts published', fmtNum(now.posts), now.posts, before.posts, 'vs previous period', '#e9e2fa'),
    kpi('Engagement rate', fmtPct(now.rate), now.rate, before.rate, 'interactions ÷ reach', '#f8efc9'),
  ]
  const fbInter = input.fb?.interactions || 0
  const igInter = input.ig?.interactions || 0
  const totalInter = fbInter + igInter
  const share = (value) => (totalInter ? `${Math.round((value / totalInter) * 100)}%` : '')
  const rows = []
  if (showFb) rows.push({ id: 'facebook', name: 'Facebook', posts: fmtFull(input.fb?.posts || 0), views: fmtFull(input.fb?.views || 0), reach: fmtFull(input.fb?.reach || 0), inter: fmtFull(fbInter), share: platform === 'all' ? share(fbInter) : '' })
  if (showIg) rows.push({ id: 'instagram', name: 'Instagram', posts: fmtFull(input.ig?.posts || 0), views: fmtFull(input.ig?.views || 0), reach: fmtFull(input.ig?.reach || 0), inter: fmtFull(igInter), share: platform === 'all' ? share(igInter) : '' })

  const series = (input.series || []).map((line) => ({ ...line, total: line.values.reduce((t, v) => t + v, 0) }))
  const maxValue = Math.max(0, ...series.flatMap((line) => line.values))

  const rankedTops = [...(input.topPosts || [])].sort((a, b) => (Number(b?.interactions) || -1) - (Number(a?.interactions) || -1))
  const tops = rankedTops.slice(0, 4).map((post, index) => ({
    rank: index + 1,
    platform: post.platform,
    platformName: NAMES[post.platform] || 'Facebook',
    title: post.title,
    meta: `${dateText(post.time)} · ${postTypeLabel(post.type)} · ${NAMES[post.platform] || 'Facebook'}`,
    views: fmtFull(post.views ?? 0), reach: fmtFull(post.reach ?? 0), inter: fmtFull(post.interactions ?? 0),
    thumbnailUrl: post.thumbnailUrl || '',
  }))

  return {
    platform, showFb, showIg, periodTitle: title, rangeText,
    cover: { period: `${title} · ${rangeText}`, platforms: [showFb ? 'facebook' : null, showIg ? 'instagram' : null].filter(Boolean) },
    kpis, rows,
    chart: { labels: input.labels || [], series, maxValue, ...axisTicks(maxValue) },
    tops: { monthTitle: bmMonthYear(input.topMonthKey || ''), items: tops },
    notes: buildNotes(input, series),
    footnote: buildFootnote(input),
    fileName: exportFileName(input),
  }
}

function buildNotes(input, series) {
  const platform = input.platform || 'all'
  const list = []
  const fb = input.fb || {}
  const ig = input.ig || {}
  const fbI = fb.interactions || 0
  const igI = ig.interactions || 0
  if (platform === 'all') {
    if (fbI + igI === 0) {
      list.push({ title: 'No interactions', body: [{ t: 'No interactions were recorded in this period.' }] })
    } else if (fbI === igI) {
      list.push({ title: 'Facebook and Instagram tied', body: [{ t: 'Both recorded ' }, { t: fmtFull(fbI), b: true }, { t: ' interactions.' }] })
    } else {
      const lead = igI > fbI ? ['Instagram', ig, igI, 'Facebook', fb, fbI] : ['Facebook', fb, fbI, 'Instagram', ig, igI]
      const total = fbI + igI
      const tail = (fb.posts || 0) === (ig.posts || 0)
        ? `, even though both published ${fmtFull(fb.posts || 0)} posts.`
        : `. ${lead[0]} published ${fmtFull(lead[1].posts || 0)} posts, ${lead[3]} ${fmtFull(lead[4].posts || 0)} posts.`
      list.push({
        title: `${lead[0]} led interactions`,
        body: [{ t: `${lead[0]} recorded ` }, { t: fmtFull(lead[2]), b: true }, { t: ` interactions (${Math.round((lead[2] / total) * 100)}%), ${lead[3]} ` }, { t: fmtFull(lead[5]), b: true }, { t: ` (${Math.round((lead[5] / total) * 100)}%)${tail}` }],
      })
    }
  } else {
    const name = NAMES[platform]
    const own = platform === 'facebook' ? fb : ig
    list.push({ title: `${name} interactions`, body: [{ t: `${name} recorded ` }, { t: fmtFull(own.interactions || 0), b: true }, { t: ` interactions from ${fmtFull(own.posts || 0)} posts.` }] })
  }

  const labels = input.labels || []
  const monthly = Number(input.days) > 31 && !input.monthKey
  const unit = monthly ? 'months' : 'days'
  const totals = labels.map((label, i) => ({ label, i, sum: series.reduce((t, line) => t + (line.values[i] || 0), 0) })).filter((x) => x.sum > 0)
  totals.sort((a, b) => b.sum - a.sum || a.i - b.i)
  const picks = totals.slice(0, 2)
  if (picks.length) {
    const body = []
    picks.forEach((pick, index) => {
      if (index) body.push({ t: ' ' })
      body.push({ t: pick.label, b: true })
      const parts = series.map((line) => ({ name: line.name, v: line.values[pick.i] || 0 })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v)
      body.push({ t: `: ${parts.map((x) => `${x.name} ${fmtFull(x.v)}`).join(' and ')} interactions.` })
    })
    list.push({ title: picks.length > 1 ? `Two strongest ${unit}` : `Strongest ${monthly ? 'month' : 'day'}`, body })
  } else {
    list.push({ title: `No standout ${unit}`, body: [{ t: 'No interactions were recorded in this period.' }] })
  }

  const now = input.now || {}
  const before = input.before || {}
  const vc = fmtChange(now.views, before.views)
  const rc = fmtChange(now.reach, before.reach)
  if (vc === null || rc === null) {
    list.push({ title: 'Views & reach', body: [{ t: 'No previous-period data to compare.' }] })
  } else {
    const word = (v) => (v >= 0 ? 'up' : 'down')
    const title = vc >= 0 && rc >= 0 ? 'Views & reach up' : vc < 0 && rc < 0 ? 'Views & reach down' : 'Views & reach mixed'
    const body = [{ t: `Views ${word(vc)} ` }, { t: `${Math.abs(vc).toFixed(1)}%`, b: true }, { t: ` and reach ${word(rc)} ` }, { t: `${Math.abs(rc).toFixed(1)}%`, b: true }, { t: ' vs the previous period' }]
    const ec = fmtChange(now.rate, before.rate)
    if (ec !== null && now.rate !== null && now.rate !== undefined) {
      body.push({ t: `, ${(ec >= 0) !== (vc >= 0) ? 'but' : 'and'} engagement rate ${word(ec)} to ` }, { t: fmtPct(now.rate), b: true }, { t: '.' })
    } else body.push({ t: '.' })
    list.push({ title, body })
  }
  return list
}

function buildFootnote(input) {
  let text = 'Notes are taken straight from the dashboard figures.'
  const synced = input.syncedAt ? new Date(input.syncedAt) : null
  if (synced && Number.isFinite(synced.getTime())) {
    const day = synced.toLocaleDateString('en-GB', { timeZone: 'Asia/Kuching', day: '2-digit', month: '2-digit', year: 'numeric' }).replaceAll('/', '-')
    const time = synced.toLocaleTimeString('en-US', { timeZone: 'Asia/Kuching', hour: 'numeric', minute: '2-digit', hour12: true })
    text += ` Last Meta sync ${day}, ${time}`
    const syncDay = new Date(synced.toLocaleDateString('en-CA', { timeZone: 'Asia/Kuching' }) + 'T00:00:00').getTime()
    const gap = Math.round((input.rangeTo - syncDay) / 86400000)
    if (gap === 1) text += `, so ${dateText(input.rangeTo)} is still empty.`
    else if (gap > 1) text += ', so later days are still empty.'
    else text += '.'
  }
  return text
}
