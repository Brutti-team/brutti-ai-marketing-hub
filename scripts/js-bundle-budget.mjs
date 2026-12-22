import { readdirSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import assert from 'node:assert/strict'

// Vite's default 500 kB warning is now a real budget, not a hidden warning.
const assets = fileURLToPath(new URL('../dist/assets/', import.meta.url))
const chunks = readdirSync(assets).filter((name) => name.endsWith('.js'))
  .map((name) => ({ name, bytes: statSync(path.join(assets, name)).size }))
  .sort((a, b) => b.bytes - a.bytes)
assert.ok(chunks.length > 0, 'No production JavaScript chunks built.')
assert.ok(chunks.every(({ bytes }) => bytes <= 500_000),
  'JavaScript chunk budget exceeded: ' + chunks.filter(({ bytes }) => bytes > 500_000)
    .map(({ name, bytes }) => name + ': ' + bytes + ' bytes').join(', '))
console.log('PASS: JavaScript chunk budget — largest is ' + chunks[0].name + ' (' + chunks[0].bytes + ' bytes).')
