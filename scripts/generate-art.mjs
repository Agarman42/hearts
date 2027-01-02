/**
 * Original Card Parlour art. Draws card backs, table surfaces, and 32
 * seat portraits as SVG. Run with: node scripts/generate-art.mjs
 *
 * Every path here is drawn in this repo. No stock, scraped, or third-party art.
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

function write(rel, svg) {
  const path = join(root, rel)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, svg.trim() + '\n')
}

function cardBack({ field, field2, line, motif }) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 280" role="img" aria-label="Card back">
  <defs>
    <linearGradient id="field" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${field}"/>
      <stop offset="1" stop-color="${field2}"/>
    </linearGradient>
    <pattern id="lattice" width="14" height="14" patternUnits="userSpaceOnUse">
      <path d="M7 1 L13 7 L7 13 L1 7 Z" fill="none" stroke="${line}" stroke-opacity="0.45" stroke-width="0.8"/>
    </pattern>
  </defs>
  <rect width="200" height="280" rx="12" fill="url(#field)"/>
  <rect x="10" y="10" width="180" height="260" rx="8" fill="url(#lattice)"/>
  <rect x="8" y="8" width="184" height="264" rx="9" fill="none" stroke="${line}" stroke-width="3"/>
  <rect x="14" y="14" width="172" height="252" rx="6" fill="none" stroke="${line}" stroke-opacity="0.7" stroke-width="1"/>
  <g transform="translate(100 140)">${motif}</g>
</svg>`
}

const suitMark = `
  <circle r="36" fill="none" stroke="currentColor" stroke-width="2"/>
  <path d="M0 -22 C-8 -12 -8 -4 0 4 C8 -4 8 -12 0 -22 Z"/>
  <path d="M0 6 C-8 6 -12 12 -8 18 C-3 14 3 14 8 18 C12 12 8 6 0 6 Z"/>
  <path d="M-20 0 C-14 -6 -8 -4 -6 0 C-8 4 -14 6 -20 0 Z"/>
  <path d="M20 0 C14 -6 8 -4 6 0 C8 4 14 6 20 0 Z"/>
  <circle r="3.2"/>`

write('public/cards/back.svg', cardBack({
  field: '#1a3a6e',
  field2: '#071226',
  line: '#e8c872',
  motif: `<g fill="#f3d98a" color="#f3d98a">${suitMark}</g>`,
}))

write('public/cards/back-gold.svg', cardBack({
  field: '#c9a227',
  field2: '#5c3d0a',
  line: '#fff6d2',
  motif: `<g fill="#fff6d2" color="#fff1b8">
    <rect x="-22" y="-22" width="44" height="44" transform="rotate(45)" fill="none" stroke="currentColor" stroke-width="2"/>
    <rect x="-12" y="-12" width="24" height="24" transform="rotate(45)"/>
  </g>`,
}))

write('public/cards/back-rose.svg', cardBack({
  field: '#be123c',
  field2: '#4c0519',
  line: '#fecdd3',
  motif: `<g fill="#ffe4e6">
    <circle cx="0" cy="-16" r="12"/>
    <circle cx="-14" cy="-4" r="12"/>
    <circle cx="14" cy="-4" r="12"/>
    <circle cx="-8" cy="12" r="12"/>
    <circle cx="8" cy="12" r="12"/>
    <circle r="7" fill="#9f1239"/>
  </g>`,
}))

write('public/cards/back-navy.svg', cardBack({
  field: '#1e3a8a',
  field2: '#0f172a',
  line: '#bfdbfe',
  motif: `<g fill="none" stroke="#dbeafe" stroke-width="2">
    <path d="M0 -28 L8 -8 L0 28 L-8 -8 Z"/>
    <path d="M-28 0 H28"/>
    <circle r="6" fill="#dbeafe" stroke="none"/>
  </g>`,
}))

write('public/cards/back-emerald.svg', cardBack({
  field: '#059669',
  field2: '#022c22',
  line: '#a7f3d0',
  motif: `<g fill="#d1fae5">
    <path d="M0 -30 C16 -8 18 8 0 30 C-18 8 -16 -8 0 -30 Z"/>
    <path d="M0 -22 V22" fill="none" stroke="#065f46" stroke-width="2"/>
  </g>`,
}))

write('public/cards/back-midnight.svg', cardBack({
  field: '#312e81',
  field2: '#0c0a1a',
  line: '#c4b5fd',
  motif: `<g fill="#ddd6fe">
    <path d="M8 -24 A18 18 0 1 0 8 12 A12 12 0 1 1 8 -24 Z"/>
    <circle cx="-16" cy="-18" r="2"/>
    <circle cx="18" cy="16" r="1.6"/>
    <circle cx="-18" cy="18" r="1.4"/>
    <circle cx="16" cy="-8" r="1.2"/>
  </g>`,
}))

function wood() {
  const lines = []
  for (let i = 0; i < 28; i++) {
    const y = 6 + i * 13
    const tone = ['#c4844a', '#3a1c0c', '#8a4e28', '#5a3018'][i % 4]
    lines.push(
      `<path d="M0 ${y} C 90 ${y - 4} 180 ${y + 5} 280 ${y - 2} S 380 ${y + 3} 380 ${y}" fill="none" stroke="${tone}" stroke-opacity="0.55" stroke-width="1.4"/>`,
    )
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 380">
  <rect width="380" height="380" fill="#6b3e22"/>
  ${lines.join('\n  ')}
  <ellipse cx="90" cy="120" rx="18" ry="10" fill="#2a1408" fill-opacity="0.35"/>
  <ellipse cx="250" cy="240" rx="14" ry="8" fill="#2a1408" fill-opacity="0.28"/>
</svg>`
}

function damask() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <rect width="120" height="120" fill="#102448"/>
  <g fill="#c5d4ea" fill-opacity="0.28">
    <path d="M60 8 C72 28 72 40 60 52 C48 40 48 28 60 8 Z"/>
    <path d="M60 112 C72 92 72 80 60 68 C48 80 48 92 60 112 Z"/>
    <path d="M8 60 C28 48 40 48 52 60 C40 72 28 72 8 60 Z"/>
    <path d="M112 60 C92 48 80 48 68 60 C80 72 92 72 112 60 Z"/>
    <circle cx="60" cy="60" r="6"/>
  </g>
</svg>`
}

function baize() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
  <path d="M0 6 H24 M0 18 H24 M6 0 V24 M18 0 V24" stroke="#042616" stroke-opacity="0.55" stroke-width="0.7"/>
  <circle cx="6" cy="6" r="0.7" fill="#e7ffe8" fill-opacity="0.4"/>
  <circle cx="18" cy="18" r="0.7" fill="#e7ffe8" fill-opacity="0.4"/>
</svg>`
}

function linen() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20">
  <path d="M0 0 L20 20 M20 0 L0 20 M0 10 H20 M10 0 V20" stroke="#fff6e4" stroke-opacity="0.5" stroke-width="0.6"/>
</svg>`
}

function weave() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">
  <path d="M0 4 H16 M0 12 H16 M4 0 V16 M12 0 V16" stroke="#fff6e8" stroke-opacity="0.34" stroke-width="0.8"/>
</svg>`
}

write('public/textures/wood.svg', wood())
write('public/textures/damask.svg', damask())
write('public/textures/baize.svg', baize())
write('public/textures/linen.svg', linen())
write('public/textures/weave.svg', weave())

function portrait(inner) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" role="img">
  <defs>
    <clipPath id="c"><circle cx="64" cy="64" r="64"/></clipPath>
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#fff6d8"/>
      <stop offset="0.55" stop-color="#d4af37"/>
      <stop offset="1" stop-color="#8a6414"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#c)">${inner}</g>
  <circle cx="64" cy="64" r="61" fill="none" stroke="url(#rim)" stroke-width="4"/>
</svg>`
}

function face({ bg1, bg2, skin, cloth, hair }) {
  return `
    <rect width="128" height="128" fill="${bg2}"/>
    <circle cx="40" cy="28" r="36" fill="${bg1}"/>
    <ellipse cx="64" cy="118" rx="46" ry="28" fill="${cloth}"/>
    ${hair}
    <circle cx="64" cy="58" r="24" fill="${skin}"/>
    <circle cx="55" cy="57" r="2.3" fill="#1c140c"/>
    <circle cx="73" cy="57" r="2.3" fill="#1c140c"/>
    <circle cx="55.8" cy="56.2" r="0.7" fill="#fff"/>
    <circle cx="73.8" cy="56.2" r="0.7" fill="#fff"/>
    <path d="M56 68 Q64 75 72 68" fill="none" stroke="#c47a6a" stroke-width="1.8" stroke-linecap="round"/>`
}

const hair = {
  crop: (c) => `<path d="M40 52 C42 30 86 30 88 52 C78 42 50 42 40 52 Z" fill="${c}"/>`,
  long: (c) => `<path d="M38 56 C36 28 92 28 90 56 L96 102 C78 90 50 90 32 102 Z" fill="${c}"/>`,
  afro: (c) => `<circle cx="64" cy="52" r="34" fill="${c}"/>`,
  braids: (c) => `<circle cx="64" cy="50" r="28" fill="${c}"/>
    <rect x="36" y="62" width="8" height="36" rx="4" fill="${c}"/>
    <rect x="84" y="62" width="8" height="36" rx="4" fill="${c}"/>`,
  bandana: (c) => `<path d="M38 50 C42 30 86 30 90 50 L84 54 C74 40 54 40 44 54 Z" fill="${c}"/>`,
  wizard: (c) => `<path d="M64 16 L86 52 H42 Z" fill="${c}"/>`,
  helmet: (c) => `<path d="M40 52 C40 30 88 30 88 52 H40 Z" fill="${c}"/>`,
  bells: (c) => `<path d="M36 50 C42 30 86 30 92 50 L82 46 C74 36 54 36 46 46 Z" fill="${c}"/>
    <circle cx="34" cy="54" r="5" fill="#f0d78c"/>
    <circle cx="94" cy="54" r="5" fill="#fb7185"/>`,
}

const PEOPLE = [
  { id: 'ace', bg1: '#f6c56b', bg2: '#7a3e12', skin: '#6b3f2a', cloth: '#1e3a5f', style: 'crop', hc: '#1a120c', extra: '<path d="M64 86 L68 94 L64 102 L60 94 Z" fill="#f0d78c"/>' },
  { id: 'queen', bg1: '#f4a0c0', bg2: '#7a1848', skin: '#e7c2a4', cloth: '#9d174d', style: 'long', hc: '#2a1814', extra: '<path d="M46 40 L54 28 L64 40 L74 28 L82 40 L78 46 H50 Z" fill="#f0d78c"/><circle cx="64" cy="30" r="3" fill="#fb7185"/>' },
  { id: 'rose', bg1: '#fda4af', bg2: '#9f1239', skin: '#8d5524', cloth: '#9f1239', style: 'afro', hc: '#2a160e', extra: '<circle cx="86" cy="46" r="6" fill="#fb7185"/><circle cx="86" cy="46" r="2.4" fill="#9f1239"/>' },
  { id: 'jester', bg1: '#d8b4fe', bg2: '#5b21b6', skin: '#f0c9a0', cloth: '#5b21b6', style: 'bells', hc: '#6d28d9', extra: '' },
  { id: 'pirate', bg1: '#fcd34d', bg2: '#78350f', skin: '#c68642', cloth: '#1c1917', style: 'bandana', hc: '#b91c1c', extra: '<rect x="66" y="52" width="16" height="10" rx="2" fill="#1c1917"/>' },
  { id: 'wizard', bg1: '#c4b5fd', bg2: '#4c1d95', skin: '#d4a574', cloth: '#4c1d95', style: 'wizard', hc: '#5b21b6', extra: '<path d="M50 70 C54 84 74 84 78 70" fill="#e2e8f0"/><circle cx="64" cy="36" r="4" fill="#f0d78c"/>' },
  { id: 'knight', bg1: '#cbd5e1', bg2: '#334155', skin: '#a56b45', cloth: '#334155', style: 'helmet', hc: '#64748b', extra: '<rect x="46" y="52" width="36" height="8" rx="2" fill="#94a3b8"/>' },
  { id: 'music', bg1: '#f5d0fe', bg2: '#86198f', skin: '#3f2a22', cloth: '#701a75', style: 'braids', hc: '#1a120c', extra: '<path d="M46 54 H82" stroke="#f0abfc" stroke-width="4" stroke-linecap="round"/><circle cx="46" cy="54" r="5" fill="#f0abfc"/><circle cx="82" cy="54" r="5" fill="#f0abfc"/>' },
]

const HAIR_BEHIND = new Set(['long', 'afro', 'braids'])

for (const p of PEOPLE) {
  const drawnHair = hair[p.style](p.hc)
  const drawn = face({
    bg1: p.bg1,
    bg2: p.bg2,
    skin: p.skin,
    cloth: p.cloth,
    hair: HAIR_BEHIND.has(p.style) ? drawnHair : '',
  })
  const front = HAIR_BEHIND.has(p.style) ? '' : drawnHair
  write(`public/characters/${p.id}.svg`, portrait(drawn + front + p.extra))
}

function emblem(bg1, bg2, body) {
  return portrait(`
    <rect width="128" height="128" fill="${bg2}"/>
    <circle cx="36" cy="24" r="40" fill="${bg1}"/>
    ${body}`)
}

const EMBLEMS = {
  fox: emblem('#fdba74', '#9a3412', `
    <ellipse cx="64" cy="78" rx="36" ry="30" fill="#ea7a2a"/>
    <path d="M32 70 L40 28 L58 62 Z" fill="#ea7a2a"/>
    <path d="M96 70 L88 28 L70 62 Z" fill="#ea7a2a"/>
    <ellipse cx="64" cy="86" rx="16" ry="12" fill="#fff7ed"/>
    <circle cx="52" cy="74" r="3" fill="#1c140c"/>
    <circle cx="76" cy="74" r="3" fill="#1c140c"/>
    <path d="M58 90 Q64 96 70 90" fill="none" stroke="#9a3412" stroke-width="2" stroke-linecap="round"/>`),
  wolf: emblem('#cbd5e1', '#1e293b', `
    <ellipse cx="64" cy="78" rx="36" ry="30" fill="#64748b"/>
    <path d="M32 68 L42 26 L58 60 Z" fill="#64748b"/>
    <path d="M96 68 L86 26 L70 60 Z" fill="#64748b"/>
    <ellipse cx="64" cy="88" rx="14" ry="10" fill="#e2e8f0"/>
    <circle cx="52" cy="74" r="3" fill="#0f172a"/>
    <circle cx="76" cy="74" r="3" fill="#0f172a"/>`),
  raven: emblem('#93c5fd', '#1e3a8a', `
    <ellipse cx="58" cy="74" rx="32" ry="28" fill="#1e3a5f"/>
    <path d="M78 70 L112 78 L78 90 Z" fill="#0f2744"/>
    <path d="M78 76 L102 80 L78 84 Z" fill="#f0d78c"/>
    <circle cx="70" cy="66" r="4" fill="#fde68a"/>
    <circle cx="71" cy="66" r="2" fill="#0f172a"/>`),
  diamond: emblem('#67e8f9', '#0369a1', `
    <path d="M64 28 L100 64 L64 100 L28 64 Z" fill="#38bdf8"/>
    <path d="M64 28 L100 64 L64 64 Z" fill="#e0f2fe"/>
    <path d="M64 28 L28 64 L64 64 Z" fill="#7dd3fc"/>
    <path d="M28 64 L64 100 L64 64 Z" fill="#0284c7"/>
    <path d="M100 64 L64 100 L64 64 Z" fill="#0369a1"/>`),
  comet: emblem('#fde68a', '#c2410c', `
    <path d="M18 102 C48 88 70 70 92 46" fill="none" stroke="#fff7d6" stroke-width="8" stroke-linecap="round"/>
    <path d="M24 108 C52 90 74 74 96 50" fill="none" stroke="#fdba74" stroke-width="6" stroke-linecap="round"/>
    <circle cx="96" cy="44" r="16" fill="#fbbf24"/>
    <circle cx="90" cy="38" r="5" fill="#fff7d6"/>`),
  neon: emblem('#4ade80', '#047857', `
    <path d="M74 24 L42 68 H62 L50 104 L90 56 H68 Z" fill="#ecfdf5"/>`),
  phantom: emblem('#e2e8f0', '#475569', `
    <path d="M36 108 C36 58 46 36 64 36 C82 36 92 58 92 108 C84 98 76 108 68 98 C60 108 52 98 44 108 C40 108 36 108 36 108 Z" fill="#f8fafc"/>
    <circle cx="54" cy="66" r="4" fill="#334155"/>
    <circle cx="74" cy="66" r="4" fill="#334155"/>
    <path d="M58 80 Q64 76 70 80" fill="none" stroke="#64748b" stroke-width="2" stroke-linecap="round"/>`),
  dragon: emblem('#fca5a5', '#7f1d1d', `
    <ellipse cx="64" cy="76" rx="36" ry="30" fill="#dc2626"/>
    <path d="M30 64 L28 30 L54 58 Z" fill="#b91c1c"/>
    <path d="M98 64 L100 30 L74 58 Z" fill="#b91c1c"/>
    <path d="M48 40 L64 22 L80 40 L72 46 L64 32 L56 46 Z" fill="#f0d78c"/>
    <circle cx="52" cy="72" r="3" fill="#1c140c"/>
    <circle cx="76" cy="72" r="3" fill="#1c140c"/>
    <path d="M58 86 Q64 92 70 86" fill="none" stroke="#7f1d1d" stroke-width="2" stroke-linecap="round"/>`),
  leaf: emblem('#86efac', '#14532d', `
    <path d="M64 24 C100 48 104 84 64 108 C24 84 28 48 64 24 Z" fill="#22c55e"/>
    <path d="M64 36 V100" stroke="#14532d" stroke-width="2" fill="none"/>
    <path d="M64 56 C78 60 86 70 90 78 M64 72 C50 78 42 88 38 96" stroke="#166534" stroke-width="2" fill="none"/>`),
  heart: emblem('#fda4af', '#9f1239', `
    <path d="M64 100 C64 100 28 74 28 52 C28 38 40 30 50 30 C58 30 62 36 64 42 C66 36 70 30 78 30 C88 30 100 38 100 52 C100 74 64 100 64 100 Z" fill="#e11d48"/>`),
  spade: emblem('#e2e8f0', '#334155', `
    <path d="M64 28 C64 28 30 56 30 74 C30 88 42 96 52 88 C50 98 46 104 40 108 H88 C82 104 78 98 76 88 C86 96 98 88 98 74 C98 56 64 28 64 28 Z" fill="#0f172a"/>`),
  club: emblem('#86efac', '#14532d', `
    <circle cx="64" cy="46" r="16" fill="#166534"/>
    <circle cx="46" cy="68" r="16" fill="#166534"/>
    <circle cx="82" cy="68" r="16" fill="#166534"/>
    <path d="M58 78 H70 L74 108 H54 Z" fill="#166534"/>`),
  cat: emblem('#fdba74', '#9a3412', `
    <ellipse cx="64" cy="78" rx="32" ry="28" fill="#f59e0b"/>
    <path d="M36 66 L42 32 L58 60 Z" fill="#f59e0b"/>
    <path d="M92 66 L86 32 L70 60 Z" fill="#f59e0b"/>
    <path d="M40 62 L44 42 L54 60 Z" fill="#fecdd3"/>
    <path d="M88 62 L84 42 L74 60 Z" fill="#fecdd3"/>
    <circle cx="54" cy="74" r="3" fill="#1c140c"/>
    <circle cx="74" cy="74" r="3" fill="#1c140c"/>
    <path d="M64 82 L60 88 H68 Z" fill="#9a3412"/>
    <path d="M56 92 Q64 98 72 92" fill="none" stroke="#7c2d12" stroke-width="2" stroke-linecap="round"/>`),
  owl: emblem('#ddd6fe', '#5b21b6', `
    <ellipse cx="64" cy="76" rx="34" ry="30" fill="#7c3aed"/>
    <path d="M36 64 L44 36 L58 60 Z" fill="#6d28d9"/>
    <path d="M92 64 L84 36 L70 60 Z" fill="#6d28d9"/>
    <circle cx="52" cy="72" r="12" fill="#f5f3ff"/>
    <circle cx="76" cy="72" r="12" fill="#f5f3ff"/>
    <circle cx="52" cy="73" r="5" fill="#1e1b4b"/>
    <circle cx="76" cy="73" r="5" fill="#1e1b4b"/>
    <path d="M64 80 L58 90 H70 Z" fill="#f0d78c"/>`),
  robot: emblem('#67e8f9', '#0e7490', `
    <rect x="36" y="40" width="56" height="52" rx="10" fill="#94a3b8"/>
    <rect x="46" y="52" width="36" height="22" rx="4" fill="#0f172a"/>
    <circle cx="56" cy="63" r="4" fill="#22d3ee"/>
    <circle cx="72" cy="63" r="4" fill="#22d3ee"/>
    <rect x="58" y="26" width="12" height="14" rx="3" fill="#64748b"/>
    <circle cx="64" cy="24" r="5" fill="#f0d78c"/>`),
  skull: emblem('#e2e8f0', '#475569', `
    <ellipse cx="64" cy="58" rx="28" ry="26" fill="#f8fafc"/>
    <path d="M44 70 H84 V92 C84 100 44 100 44 92 Z" fill="#f8fafc"/>
    <ellipse cx="54" cy="58" rx="7" ry="8" fill="#1e293b"/>
    <ellipse cx="74" cy="58" rx="7" ry="8" fill="#1e293b"/>
    <path d="M64 68 L60 76 H68 Z" fill="#1e293b"/>
    <path d="M50 86 H78 M56 86 V94 M64 86 V94 M72 86 V94" stroke="#1e293b" stroke-width="2" stroke-linecap="round"/>`),
  fire: emblem('#fdba74', '#9a3412', `
    <path d="M64 22 C80 46 96 54 90 78 C86 96 76 108 64 112 C52 108 42 96 38 78 C32 54 48 46 64 22 Z" fill="#f97316"/>
    <path d="M64 48 C72 62 78 68 74 82 C70 92 66 96 64 98 C62 96 58 92 54 82 C50 68 56 62 64 48 Z" fill="#fde68a"/>`),
  star: emblem('#fde68a', '#b45309', `
    <path d="M64 24 L72 50 H100 L78 66 L86 94 L64 78 L42 94 L50 66 L28 50 H56 Z" fill="#fbbf24"/>`),
  butterfly: emblem('#f9a8d4', '#9d174d', `
    <ellipse cx="46" cy="58" rx="20" ry="26" fill="#ec4899"/>
    <ellipse cx="82" cy="58" rx="20" ry="26" fill="#ec4899"/>
    <ellipse cx="48" cy="92" rx="14" ry="16" fill="#fb7185"/>
    <ellipse cx="80" cy="92" rx="14" ry="16" fill="#fb7185"/>
    <rect x="60" y="40" width="8" height="58" rx="4" fill="#4c0519"/>
    <circle cx="64" cy="38" r="5" fill="#4c0519"/>`),
  ice: emblem('#bae6fd', '#0369a1', `
    <path d="M64 24 V104 M36 40 L92 88 M92 40 L36 88" stroke="#e0f2fe" stroke-width="6" stroke-linecap="round"/>
    <circle cx="64" cy="64" r="6" fill="#fff"/>`),
  moon: emblem('#fde68a', '#1e293b', `
    <circle cx="70" cy="64" r="28" fill="#fde68a"/>
    <circle cx="84" cy="54" r="22" fill="#1e293b"/>`),
  dice: emblem('#fecaca', '#991b1b', `
    <rect x="36" y="36" width="56" height="56" rx="10" fill="#fff"/>
    <circle cx="52" cy="52" r="4" fill="#991b1b"/>
    <circle cx="76" cy="52" r="4" fill="#991b1b"/>
    <circle cx="64" cy="64" r="4" fill="#991b1b"/>
    <circle cx="52" cy="76" r="4" fill="#991b1b"/>
    <circle cx="76" cy="76" r="4" fill="#991b1b"/>`),
  alien: emblem('#86efac', '#166534', `
    <ellipse cx="64" cy="70" rx="28" ry="32" fill="#4ade80"/>
    <ellipse cx="54" cy="66" rx="8" ry="10" fill="#052e16"/>
    <ellipse cx="74" cy="66" rx="8" ry="10" fill="#052e16"/>
    <circle cx="56" cy="64" r="2" fill="#bbf7d0"/>
    <circle cx="76" cy="64" r="2" fill="#bbf7d0"/>
    <path d="M58 84 Q64 88 70 84" fill="none" stroke="#052e16" stroke-width="2" stroke-linecap="round"/>`),
  crown: emblem('#fde047', '#a16207', `
    <path d="M28 84 L36 46 L52 68 L64 36 L76 68 L92 46 L100 84 Z" fill="#facc15"/>
    <rect x="28" y="84" width="72" height="12" rx="2" fill="#eab308"/>
    <circle cx="36" cy="46" r="4" fill="#fb7185"/>
    <circle cx="64" cy="36" r="4" fill="#fb7185"/>
    <circle cx="92" cy="46" r="4" fill="#fb7185"/>`),
}

for (const [id, svg] of Object.entries(EMBLEMS)) {
  write(`public/characters/${id}.svg`, svg)
}
