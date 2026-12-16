import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { axisTicks, buildSlideModel, exportFileName, labelIndexes, periodTitle } from '../src/lib/exportSlidesModel.js'

const day = (d) => new Date(2026, 10, d).getTime()
const labels = Array.from({ length: 30 }, (_, i) => `d${i + 1}`)
const fbValues = labels.map((_, i) => (i === 5 ? 38 : i % 7))
const igValues = labels.map((_, i) => (i === 3 ? 71 : (i % 5) + 2))
const base = {
  platform: 'all', monthKey: '', days: 30, topMonthKey: '2026-12',
  labels,
  series: [{ id: 'facebook', name: 'Facebook', color: '#4f7bd8', values: fbValues }, { id: 'instagram', name: 'Instagram', color: '#d3628f', values: igValues }],
  now: { views: 58048, reach: 35504, interactions: 919, posts: 138, rate: 2.59 },
  before: { views: 137337, reach: 78976, interactions: 1156, posts: 137, rate: 1.46 },
  fb: { posts: 69, views: 26754, reach: 17645, interactions: 330 },
  ig: { posts: 69, views: 31294, reach: 17859, interactions: 589 },
  topPosts: [
    { platform: 'instagram', time: day(6), type: 'Carousel', title: 'Satu', views: 2800, reach: 1148, interactions: 64, thumbnailUrl: 'x.webp' },
    { platform: 'facebook', time: day(7), type: 'Gambar', title: 'Dua', views: 10, reach: 5, interactions: 2, thumbnailUrl: '' },
  ],
  syncedAt: '2026-12-09T09:03:39.343Z', rangeFrom: day(11), rangeTo: new Date(2026, 11, 10).getTime(),
}

const all = buildSlideModel(base)
assert.equal(all.kpis.length, 5)
assert.equal(all.kpis[0].value, '58K')
assert.equal(all.kpis[0].delta, '▼ 57.7%')
assert.equal(all.kpis[3].delta, '▲ 0.7%')
assert.equal(all.rows.length, 2)
assert.equal(all.rows[0].share, '36%')
assert.equal(all.rows[1].share, '64%')
assert.equal(all.chart.series.length, 2)
assert.equal(all.chart.series[1].total, igValues.reduce((t, v) => t + v, 0))
assert.deepEqual(all.chart.ticks, [0, 25, 50, 75, 100])
assert.equal(all.cover.period, 'Last month · 11-11-2026 to 10-12-2026')
assert.equal(all.tops.monthTitle, 'December 2026')
assert.equal(all.tops.items[0].rank, 1)
assert.equal(all.tops.items[0].title, 'Satu')
assert.equal(all.tops.items[0].meta, '06-11-2026 · Carousel · Instagram')
assert.equal(all.tops.items[1].rank, 2)
assert.equal(all.tops.items[1].title, 'Dua')
const shuffledTops = buildSlideModel({ ...base, topPosts: [base.topPosts[1], base.topPosts[0]] })
assert.equal(shuffledTops.tops.items[0].title, 'Satu')
assert.equal(shuffledTops.tops.items[0].rank, 1)
assert.equal(shuffledTops.tops.items[1].title, 'Dua')
assert.equal(shuffledTops.tops.items[1].rank, 2)
assert.equal(all.notes.length, 3)
assert.equal(all.notes[0].title, 'Instagram led interactions')
assert.equal(all.notes[1].title, 'Two strongest days')
assert.equal(all.notes[2].title, 'Views & reach down')
assert.match(all.footnote, /Last Meta sync 09-12-2026, 5:03 PM/)
assert.match(all.footnote, /10-12-2026 is still empty/)
assert.equal(all.fileName, 'Brutti-Marketing-Report-2026-11-11_2026-12-10.pptx')
assert.equal(all.kpis[0].label, 'Views')
assert.ok(!/Benua|Sdn|Laporan|Pemasaran|hingga |Karusel|Minggu lepas|Tontonan/i.test(JSON.stringify(all)))

// One platform: one line, one table row, no comparison with the other platform.
const fbOnly = buildSlideModel({ ...base, platform: 'facebook', series: [base.series[0]], ig: {}, topPosts: [] })
assert.equal(fbOnly.chart.series.length, 1)
assert.equal(fbOnly.rows.length, 1)
assert.deepEqual(fbOnly.cover.platforms, ['facebook'])
assert.equal(fbOnly.notes[0].title, 'Facebook interactions')
assert.ok(fbOnly.fileName.endsWith('-Facebook.pptx'))
assert.equal(fbOnly.tops.items.length, 0)

// A chosen month and a yearly view.
assert.equal(periodTitle({ monthKey: '2026-10', days: 30 }), 'October 2026')
assert.equal(periodTitle({ days: 7 }), 'Last week')
assert.equal(periodTitle({ days: 365 }), 'Last year')
const year = buildSlideModel({ ...base, days: 365, labels: ['Jan 2026', 'Feb 2026'], series: [{ id: 'facebook', name: 'Facebook', color: '#4f7bd8', values: [5, 9] }] , platform: 'facebook' })
assert.equal(year.notes[1].title, 'Two strongest months')

// Empty period never throws and shows no invented numbers.
const empty = buildSlideModel({ ...base, now: {}, before: {}, fb: {}, ig: {}, series: [{ id: 'facebook', name: 'Facebook', color: '#4f7bd8', values: [0, 0] }, { id: 'instagram', name: 'Instagram', color: '#d3628f', values: [0, 0] }], labels: ['a', 'b'], topPosts: [] })
assert.equal(empty.chart.top, 1)
assert.equal(empty.kpis[0].delta, null)
assert.equal(empty.notes[0].title, 'No interactions')

// Axis helpers.
assert.deepEqual(axisTicks(71).ticks, [0, 25, 50, 75, 100])
assert.ok(axisTicks(3).ticks.every(Number.isInteger))
assert.deepEqual(labelIndexes(7, 1580), [0, 1, 2, 3, 4, 5, 6])
assert.equal(labelIndexes(30, 1580).at(-1), 29)
assert.equal(exportFileName({ rangeFrom: day(1), rangeTo: day(2), platform: 'all' }), 'Brutti-Marketing-Report-2026-11-01_2026-11-02.pptx')

// The PowerPoint library loads only on click, and the slides carry no price or secret words.
const dashboard = readFileSync(new URL('../src/MetaMarketingDashboard.jsx', import.meta.url), 'utf8')
assert.ok(!/from 'pptxgenjs'/.test(dashboard) && !/from '\.\/lib\/slidesPptx/.test(dashboard), 'dashboard must not import the PowerPoint code statically')
assert.ok(dashboard.includes("import('./lib/slidesPptx.js')"))
const renderer = readFileSync(new URL('../src/lib/slidesPptx.js', import.meta.url), 'utf8')
assert.ok(!/^import .*pptxgenjs/m.test(renderer) && renderer.includes("import('pptxgenjs')"))
assert.ok(renderer.includes('cache: \'no-store\''), 'thumbs must bypass the dashboard image cache so the canvas is not tainted')
assert.ok(renderer.includes('renderSlideImages'), 'export must retry without thumbs if toDataURL is tainted')
assert.ok(!/Benua Brutti|Sdn Bhd/i.test(renderer), 'cover must not show the company name')
assert.match(renderer, /drawImage\(a\.logo, logoX, y, logoSize, logoSize\)/)
assert.match(renderer, /fillText\('Brutti', logoCx, logoCy\)/)
assert.match(renderer, /fillText\('Marketing', 96/)
assert.match(renderer, /eyebrow\(ctx, 'Performance summary', cx/)
assert.match(renderer, /spaced\(ctx, 'PLATFORM', platformMid/)
assert.match(renderer, /spaced\(ctx, label, colMid\(i \+ 1\)/)
assert.match(renderer, /eyebrow\(ctx, 'Brief notes', cx/)
assert.match(renderer, /fillText\('What stood out', cx/)
assert.ok(!/NOTA RINGKAS|Perkara yang menonjol|RINGKASAN PRESTASI|Angka utama|Laporan Pemasaran/i.test(renderer), 'slide chrome must stay English')
assert.ok(!/\b(price|harga|token|secret)\b/i.test(JSON.stringify(all)))


// PowerPoint only: no PDF library left for Export slide.
const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
assert.ok(pkg.dependencies.pptxgenjs && !pkg.dependencies.jspdf)
console.log('export-slides smoke ok')
