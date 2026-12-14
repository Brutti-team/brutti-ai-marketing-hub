import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const dash = readFileSync(new URL('../src/MetaMarketingDashboard.jsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/meta-marketing-dashboard.css', import.meta.url), 'utf8')
const settings = readFileSync(new URL('../src/GithubSaveSettings.jsx', import.meta.url), 'utf8')

assert.match(dash, /PlannerMonthYearPicker/)
assert.match(dash, /TOP_SORT_METRICS/)
assert.match(dash, /setSortKey\(metric\.key\)/)
const picker = readFileSync(new URL('../src/PlannerMonthCalendar.jsx', import.meta.url), 'utf8')
assert.match(picker, /YEAR_WINDOW = 7/)
assert.match(picker, /visibleYears/)
assert.doesNotMatch(dash, /Ikut interaksi/)
assert.doesNotMatch(dash, /option value="time"/)
assert.match(css, /\.mmd-sort-col/)
assert.match(css, /\.mmd-sort-chips/)
assert.match(css, /\.mmd-post b \{ text-align: center/)
assert.match(css, /\.mmd-post-head \.mmd-sort-col \{[\s\S]*?text-align: center/)
assert.match(css, /\.mmd-post-head \.mmd-sort-col\.is-active \{[\s\S]*?color: inherit/)
assert.match(css, /\.mmd-post-head \.mmd-sort-col\.is-active \{[\s\S]*?text-decoration: none/)
assert.doesNotMatch(css, /\.mmd-post-head \.mmd-sort-col\.is-active \{[\s\S]*?text-decoration: underline/)
assert.doesNotMatch(css, /\.mmd-post-head \.mmd-sort-col\.is-active \{[\s\S]*?color: var\(--forest/)
assert.doesNotMatch(css, /html\[data-theme='dark'\] \.mmd-post-head \.mmd-sort-col\.is-active/)
assert.match(settings, /isGithubAutosaveActive\(\)/)
assert.match(settings, /setVerified\(true\)/)

console.log('top-posting-month smoke ok')
