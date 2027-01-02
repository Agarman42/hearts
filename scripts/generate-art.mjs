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

/** Fine cloth. Short irregular threads, no grid and no large motif. */
function feltCloth(stroke) {
  const marks = []
  for (let i = 0; i < 84; i++) {
    const n = (Math.imul(i + 1, 1103515245) + 12345) >>> 0
    const x = n % 128
    const y = (n >>> 8) % 128
    const len = 3 + (n % 4)
    const bend = ((n >>> 16) % 5) - 2
    const angle = (n >>> 4) % 180
    marks.push(
      `<path d="M${x} ${y} q ${len / 2} ${bend} ${len} 0" fill="none" stroke="${stroke}" stroke-opacity="0.14" stroke-width="0.65" stroke-linecap="round" transform="rotate(${angle} ${x} ${y})"/>`,
    )
    if (i % 6 === 0) {
      marks.push(
        `<circle cx="${(x + 17) % 128}" cy="${(y + 11) % 128}" r="0.4" fill="${stroke}" fill-opacity="0.1"/>`,
      )
    }
  }
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  ${marks.join('\n  ')}
</svg>`
}

function damask() {
  return feltCloth('#d5e4f6')
}

function baize() {
  return feltCloth('#02150c')
}

function linen() {
  return feltCloth('#6a4b30')
}

function weave() {
  return feltCloth('#f3efe6')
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

function backdrop(bg, glow) {
  return `<rect width="128" height="128" fill="${bg}"/><circle cx="38" cy="26" r="42" fill="${glow}"/>`
}

function shoulders(cloth, skin) {
  return `<ellipse cx="64" cy="124" rx="52" ry="32" fill="${cloth}"/>
    <path d="M46 96 Q64 108 82 96 L86 118 H42 Z" fill="${skin}"/>`
}

function humanHead(skin, shape) {
  const ears = `<ellipse cx="34" cy="68" rx="5.5" ry="7" fill="${skin}"/>
    <ellipse cx="94" cy="68" rx="5.5" ry="7" fill="${skin}"/>`
  if (shape === 'round') return `${ears}<circle cx="64" cy="68" r="34" fill="${skin}"/>`
  if (shape === 'square') return `${ears}<rect x="32" y="34" width="64" height="66" rx="12" fill="${skin}"/>`
  if (shape === 'long') return `${ears}<ellipse cx="64" cy="68" rx="22" ry="40" fill="${skin}"/>`
  if (shape === 'wide') return `${ears}<ellipse cx="64" cy="70" rx="38" ry="26" fill="${skin}"/>`
  return `${ears}<ellipse cx="64" cy="66" rx="28" ry="34" fill="${skin}"/>`
}

function eyes({ y = 62, gap = 12, iris = '#3a2418', look = 0, wink = false, scale = 1 }) {
  const spots = [
    [64 - gap, false],
    [64 + gap, wink],
  ]
  return spots
    .map(([x, closed]) => {
      if (closed) {
        return `<path d="M${x - 5 * scale} ${y} Q${x} ${y + 2.2 * scale} ${x + 5 * scale} ${y}" fill="none" stroke="#2a160e" stroke-width="1.7" stroke-linecap="round"/>`
      }
      const px = x + look * 1.1 * scale
      return `<ellipse cx="${x}" cy="${y}" rx="${4.4 * scale}" ry="${2.4 * scale}" fill="#fff"/>
        <circle cx="${px}" cy="${y + 0.2 * scale}" r="${1.85 * scale}" fill="${iris}"/>
        <circle cx="${px}" cy="${y + 0.35 * scale}" r="${0.8 * scale}" fill="#140e0a"/>
        <circle cx="${px - 0.55 * scale}" cy="${y - 0.45 * scale}" r="${0.4 * scale}" fill="#fff"/>`
    })
    .join('')
}

function brows(y, mood) {
  const paths = {
    calm: `M46 ${y} Q54 ${y - 3} 62 ${y} M66 ${y} Q74 ${y - 3} 82 ${y}`,
    lift: `M46 ${y + 2} Q54 ${y - 4} 62 ${y} M66 ${y - 1} Q74 ${y - 5} 82 ${y - 1}`,
    stern: `M46 ${y} Q54 ${y + 3} 62 ${y + 1} M66 ${y + 1} Q74 ${y + 3} 82 ${y}`,
    soft: `M47 ${y + 1} Q55 ${y - 2} 61 ${y + 1} M67 ${y + 1} Q73 ${y - 2} 81 ${y + 1}`,
  }
  return `<path d="${paths[mood] || paths.calm}" fill="none" stroke="#2a160e" stroke-width="2.3" stroke-linecap="round"/>`
}

function mouth(y, kind, color) {
  const ink = color || '#7a3040'
  if (kind === 'grin') {
    return `<path d="M50 ${y} Q64 ${y + 14} 78 ${y}" fill="#fff" stroke="${ink}" stroke-width="2"/>
      <path d="M54 ${y + 2} Q64 ${y + 8} 74 ${y + 2}" fill="${ink}"/>`
  }
  if (kind === 'smirk') {
    return `<path d="M54 ${y} Q66 ${y + 8} 80 ${y - 1}" fill="none" stroke="${ink}" stroke-width="2.4" stroke-linecap="round"/>`
  }
  if (kind === 'open') {
    return `<ellipse cx="64" cy="${y + 4}" rx="8" ry="7" fill="${ink}"/>
      <ellipse cx="64" cy="${y + 2}" rx="5" ry="2.4" fill="#fff"/>`
  }
  if (kind === 'cat') {
    return `<path d="M56 ${y} Q64 ${y + 6} 72 ${y}" fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>`
  }
  return `<path d="M52 ${y} Q64 ${y + 10} 76 ${y}" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round"/>`
}

function blush() {
  return `<ellipse cx="44" cy="74" rx="7" ry="3.4" fill="#e11d48" fill-opacity="0.28"/>
    <ellipse cx="84" cy="74" rx="7" ry="3.4" fill="#e11d48" fill-opacity="0.28"/>`
}

function hairBack(style, color) {
  if (style === 'long') {
    return `<path d="M30 70 C28 28 100 28 98 70 L104 120 H24 Z" fill="${color}"/>`
  }
  if (style === 'afro') return `<circle cx="64" cy="58" r="40" fill="${color}"/>`
  if (style === 'braids') {
    return `<circle cx="64" cy="52" r="32" fill="${color}"/>
      <rect x="30" y="70" width="10" height="48" rx="5" fill="${color}"/>
      <rect x="88" y="70" width="10" height="48" rx="5" fill="${color}"/>`
  }
  if (style === 'bob') {
    return `<path d="M28 86 C26 36 102 36 100 86 C90 70 38 70 28 86 Z" fill="${color}"/>`
  }
  if (style === 'ponytail') {
    return `<path d="M84 50 C102 44 112 78 96 112" fill="none" stroke="${color}" stroke-width="11" stroke-linecap="round"/>`
  }
  if (style === 'locs') {
    return `<rect x="32" y="58" width="8" height="52" rx="4" fill="${color}"/>
      <rect x="46" y="62" width="8" height="46" rx="4" fill="${color}"/>
      <rect x="74" y="60" width="8" height="50" rx="4" fill="${color}"/>
      <rect x="88" y="56" width="8" height="42" rx="4" fill="${color}"/>`
  }
  if (style === 'curls') {
    return `<circle cx="30" cy="78" r="13" fill="${color}"/>
      <circle cx="98" cy="78" r="13" fill="${color}"/>
      <circle cx="40" cy="96" r="11" fill="${color}"/>
      <circle cx="88" cy="96" r="11" fill="${color}"/>`
  }
  return ''
}

function hairFront(style, color) {
  if (style === 'crop') return `<path d="M34 50 C38 26 90 26 94 50 C78 40 50 40 34 50 Z" fill="${color}"/>`
  if (style === 'bangs') return `<path d="M32 52 C36 24 92 24 96 50 C76 42 50 40 32 52 Z" fill="${color}"/>`
  if (style === 'bandana') return `<path d="M32 50 C38 28 90 28 96 50 L88 54 C74 40 54 40 40 54 Z" fill="${color}"/>`
  if (style === 'wizard') return `<path d="M64 6 L94 46 H34 Z" fill="${color}"/>`
  if (style === 'helmet') {
    return `<path d="M34 50 C34 22 94 22 94 50 C78 38 50 38 34 50 Z" fill="${color}"/>
      <path d="M38 46 H90" stroke="#f0d78c" stroke-width="3" stroke-linecap="round"/>`
  }
  if (style === 'bells') {
    return `<path d="M30 50 C36 26 92 26 98 50 L84 44 C72 34 56 34 44 44 Z" fill="${color}"/>
      <circle cx="28" cy="52" r="6" fill="#f0d78c"/>
      <circle cx="100" cy="52" r="6" fill="#fb7185"/>`
  }
  if (style === 'flame') {
    return `<path d="M64 6 C76 24 90 22 84 40 C96 30 100 46 86 48 C78 32 70 30 64 16 C58 30 50 32 42 48 C28 46 32 30 44 40 C38 22 52 24 64 6 Z" fill="${color}"/>`
  }
  if (style === 'moon') {
    return `<path d="M88 14 A14 14 0 1 0 88 46 A9 9 0 1 1 88 14 Z" fill="${color}"/>`
  }
  if (style === 'bob' || style === 'ponytail' || style === 'locs' || style === 'curls') {
    return `<path d="M34 54 C40 26 88 26 94 52 C74 42 54 42 34 54 Z" fill="${color}"/>`
  }
  if (style === 'bun') {
    return `<circle cx="64" cy="28" r="12" fill="${color}"/>
      <path d="M36 52 C40 28 88 28 92 52 C76 40 52 40 36 52 Z" fill="${color}"/>`
  }
  if (style === 'cap') {
    return `<path d="M30 52 C36 28 92 28 98 50 L104 56 H28 Z" fill="${color}"/>
      <path d="M28 54 H104" stroke="#f0d78c" stroke-width="3" stroke-linecap="round"/>`
  }
  if (style === 'side') return `<path d="M32 58 C28 24 96 22 98 48 C70 28 40 36 32 58 Z" fill="${color}"/>`
  return ''
}

function person(p) {
  const behind = hairBack(p.hair, p.hc)
  const front = hairFront(p.hair, p.hc)
  return portrait(`
    ${backdrop(p.bg, p.glow)}
    ${behind}
    ${shoulders(p.cloth, p.skin)}
    ${humanHead(p.skin, p.shape)}
    ${eyes(p.eyes || {})}
    ${brows(p.browY || 50, p.brows || 'calm')}
    <ellipse cx="64" cy="72" rx="${p.nose === 'wide' ? 3.4 : 2}" ry="${p.nose === 'wide' ? 2.4 : 2.8}" fill="#000" fill-opacity="0.16"/>
    ${mouth(p.mouthY || 80, p.mouth || 'smile', p.mouthColor)}
    ${p.blush === false ? '' : blush()}
    ${front}
    ${p.extra || ''}`)
}

const PEOPLE = [
  { id: 'ace', shape: 'square', nose: 'wide', bg: '#7a3e12', glow: '#f6c56b', skin: '#6b3f2a', cloth: '#1e3a5f', hair: 'side', hc: '#1a120c', brows: 'lift', mouth: 'smirk', eyes: { iris: '#3a2418', look: 1 }, extra: '<path d="M46 86 Q64 92 82 86 Q78 98 64 100 Q50 98 46 86 Z" fill="#3a2414"/><path d="M58 96 L64 90 L70 96 L64 108 Z" fill="#f0d78c"/>' },
  { id: 'queen', shape: 'long', bg: '#7a1848', glow: '#f4a0c0', skin: '#e7c2a4', cloth: '#9d174d', hair: 'long', hc: '#2a1814', brows: 'soft', mouth: 'smile', eyes: { iris: '#5b3a29', gap: 11, y: 64 }, extra: '<path d="M42 40 L52 26 L64 42 L76 26 L86 40 L80 48 H48 Z" fill="#f0d78c"/><circle cx="64" cy="28" r="3.5" fill="#fb7185"/><circle cx="28" cy="78" r="3" fill="#f0d78c"/><circle cx="100" cy="78" r="3" fill="#f0d78c"/>' },
  { id: 'rose', shape: 'round', bg: '#9f1239', glow: '#fda4af', skin: '#8d5524', cloth: '#9f1239', hair: 'afro', hc: '#2a160e', brows: 'soft', mouth: 'grin', eyes: { iris: '#3f2414', look: -1 }, extra: '<circle cx="96" cy="48" r="8" fill="#fb7185"/><circle cx="96" cy="48" r="3" fill="#9f1239"/>' },
  { id: 'jester', shape: 'wide', bg: '#5b21b6', glow: '#d8b4fe', skin: '#f0c9a0', cloth: '#6d28d9', hair: 'bells', hc: '#7c3aed', brows: 'lift', mouth: 'grin', eyes: { iris: '#3a6ea5', wink: true }, extra: '' },
  { id: 'pirate', shape: 'square', nose: 'wide', bg: '#78350f', glow: '#fcd34d', skin: '#c68642', cloth: '#1c1917', hair: 'bandana', hc: '#b91c1c', brows: 'stern', mouth: 'smirk', eyes: { iris: '#3a2418', y: 62 }, extra: '<ellipse cx="78" cy="62" rx="10" ry="7" fill="#1c1917"/><circle cx="34" cy="78" r="3" fill="#f0d78c"/><path d="M48 88 Q64 94 70 86" fill="#5c3a28"/>' },
  { id: 'wizard', shape: 'long', bg: '#4c1d95', glow: '#c4b5fd', skin: '#d4a574', cloth: '#4c1d95', hair: 'wizard', hc: '#5b21b6', brows: 'soft', mouth: 'smile', eyes: { iris: '#1d4ed8' }, extra: '<circle cx="52" cy="62" r="7" fill="none" stroke="#e2e8f0" stroke-width="1.6"/><circle cx="76" cy="62" r="7" fill="none" stroke="#e2e8f0" stroke-width="1.6"/><path d="M45 62 H83" stroke="#e2e8f0" stroke-width="1.6"/><path d="M48 90 Q64 102 80 90" fill="#f8fafc"/><circle cx="64" cy="22" r="5" fill="#f0d78c"/>' },
  { id: 'knight', shape: 'square', bg: '#475569', glow: '#e2e8f0', skin: '#c68642', cloth: '#334155', hair: 'helmet', hc: '#e2e8f0', brows: 'stern', mouth: 'smile', blush: false, eyes: { iris: '#3a2418', look: 1 }, extra: '<path d="M40 86 H88 L82 102 H46 Z" fill="#cbd5e1"/><path d="M58 90 H70 L64 100 Z" fill="#f0d78c"/>' },
  { id: 'music', shape: 'oval', bg: '#86198f', glow: '#f5d0fe', skin: '#3f2a22', cloth: '#701a75', hair: 'locs', hc: '#1a120c', brows: 'soft', mouth: 'open', mouthColor: '#f0b0a0', eyes: { iris: '#3a2418' }, extra: '<circle cx="30" cy="76" r="3.2" fill="#f0abfc"/><circle cx="98" cy="74" r="3.2" fill="#f0abfc"/>' },
  { id: 'diamond', shape: 'oval', bg: '#0e7490', glow: '#67e8f9', skin: '#f0c9a0', cloth: '#155e75', hair: 'bob', hc: '#e0f2fe', brows: 'lift', mouth: 'smirk', eyes: { iris: '#0e7490', gap: 13, look: -1 }, extra: '<path d="M96 70 L108 82 L96 94 L84 82 Z" fill="#e0f2fe"/><circle cx="30" cy="80" r="2.4" fill="#e0f2fe"/>' },
  { id: 'comet', shape: 'round', bg: '#c2410c', glow: '#fde68a', skin: '#e0ac7a', cloth: '#9a3412', hair: 'flame', hc: '#fbbf24', brows: 'lift', mouth: 'grin', eyes: { iris: '#7c2d12', look: 1 }, extra: '' },
  { id: 'neon', shape: 'wide', bg: '#047857', glow: '#4ade80', skin: '#d4a574', cloth: '#064e3b', hair: 'cap', hc: '#bbf7d0', brows: 'lift', mouth: 'smirk', eyes: { iris: '#14532d' }, extra: '<path d="M92 78 L100 70 H106 L98 86 Z" fill="#ecfdf5"/>' },
  { id: 'leaf', shape: 'round', bg: '#166534', glow: '#86efac', skin: '#8d5524', cloth: '#14532d', hair: 'curls', hc: '#166534', brows: 'soft', mouth: 'smile', eyes: { iris: '#3f2a16' }, extra: '<path d="M96 34 C108 46 104 62 92 56 C100 48 98 38 96 34 Z" fill="#4ade80"/>' },
  { id: 'heart', shape: 'oval', bg: '#9f1239', glow: '#fda4af', skin: '#f3d2b3', cloth: '#be123c', hair: 'ponytail', hc: '#4c0519', brows: 'soft', mouth: 'grin', eyes: { iris: '#7f1d1d', gap: 10, y: 60 }, extra: '<path d="M96 78 C96 78 88 70 88 66 C88 62 92 60 95 62 C96 60 100 62 100 66 C100 70 96 78 96 78 Z" fill="#fb7185"/>' },
  { id: 'spade', shape: 'long', bg: '#334155', glow: '#cbd5e1', skin: '#f6e2cf', cloth: '#1e293b', hair: 'side', hc: '#0f172a', brows: 'stern', mouth: 'smirk', blush: false, eyes: { iris: '#1e293b' }, extra: '<path d="M92 86 C92 86 84 78 84 72 C84 68 88 66 90 70 C92 66 98 68 98 72 C98 78 92 86 92 86 Z" fill="#0f172a"/>' },
  { id: 'club', shape: 'round', bg: '#3f6212', glow: '#bef264', skin: '#e7c2a4', cloth: '#365314', hair: 'bun', hc: '#14532d', brows: 'soft', mouth: 'grin', eyes: { iris: '#3f2a16' }, extra: '<circle cx="90" cy="78" r="6" fill="#4ade80"/><circle cx="102" cy="86" r="6" fill="#4ade80"/><circle cx="80" cy="86" r="6" fill="#4ade80"/>' },
  { id: 'fire', shape: 'square', bg: '#9a3412', glow: '#fdba74', skin: '#a15c38', cloth: '#7c2d12', hair: 'flame', hc: '#f97316', brows: 'lift', mouth: 'open', eyes: { iris: '#7c2d12' }, extra: '<circle cx="48" cy="74" r="1.1" fill="#7c2d12"/><circle cx="56" cy="70" r="1" fill="#7c2d12"/><circle cx="74" cy="72" r="1.1" fill="#7c2d12"/>' },
  { id: 'star', shape: 'round', bg: '#b45309', glow: '#fde68a', skin: '#f3d2b3', cloth: '#a16207', hair: 'bob', hc: '#fbbf24', brows: 'soft', mouth: 'grin', eyes: { iris: '#92400e', look: -1 }, extra: '<path d="M98 40 L101 48 H110 L103 53 L106 62 L98 57 L90 62 L93 53 L86 48 H95 Z" fill="#fde68a"/>' },
  { id: 'ice', shape: 'oval', bg: '#0369a1', glow: '#bae6fd', skin: '#f6e2cf', cloth: '#0c4a6e', hair: 'bangs', hc: '#e0f2fe', brows: 'soft', mouth: 'smile', eyes: { iris: '#0369a1' }, extra: '<path d="M96 70 L108 82 M102 70 L108 76" stroke="#e0f2fe" stroke-width="2" stroke-linecap="round"/>' },
  { id: 'moon', shape: 'long', bg: '#1e293b', glow: '#94a3b8', skin: '#d4a574', cloth: '#312e81', hair: 'moon', hc: '#fde68a', brows: 'soft', mouth: 'smirk', eyes: { iris: '#1e1b4b', look: -1, gap: 14, y: 64 }, extra: '' },
  { id: 'dice', shape: 'wide', bg: '#991b1b', glow: '#fecaca', skin: '#e0ac7a', cloth: '#7f1d1d', hair: 'cap', hc: '#450a0a', brows: 'lift', mouth: 'grin', eyes: { iris: '#7f1d1d', wink: true }, extra: '<rect x="88" y="28" width="22" height="22" rx="4" fill="#fff"/><circle cx="94" cy="34" r="1.6" fill="#991b1b"/><circle cx="104" cy="44" r="1.6" fill="#991b1b"/>' },
  { id: 'crown', shape: 'square', nose: 'wide', bg: '#a16207', glow: '#fde047', skin: '#5c3317', cloth: '#854d0e', hair: 'curls', hc: '#422006', brows: 'calm', mouth: 'smile', eyes: { iris: '#3f2a16' }, extra: '<path d="M36 36 L44 18 L56 34 L64 14 L72 34 L84 18 L92 36 Z" fill="#facc15"/><circle cx="44" cy="18" r="3" fill="#fb7185"/><circle cx="64" cy="14" r="3" fill="#fb7185"/><circle cx="84" cy="18" r="3" fill="#fb7185"/>' },
  { id: 'skull', shape: 'round', bg: '#475569', glow: '#e2e8f0', skin: '#f8fafc', cloth: '#334155', hair: 'crop', hc: '#1e293b', brows: 'lift', mouth: 'grin', blush: false, mouthColor: '#1e293b', eyes: { iris: '#0f172a', scale: 1.05 }, extra: '<circle cx="28" cy="40" r="5" fill="#fb7185"/><circle cx="100" cy="36" r="4" fill="#f0d78c"/>' },
]

for (const p of PEOPLE) write(`public/characters/${p.id}.svg`, person(p))

function animal(bg, glow, body) {
  return portrait(`${backdrop(bg, glow)}${body}`)
}

const ANIMALS = {
  fox: animal('#9a3412', '#fdba74', `
    <ellipse cx="64" cy="118" rx="46" ry="28" fill="#c2410c"/>
    <path d="M28 72 L40 22 L58 64 Z" fill="#ea7a2a"/>
    <path d="M100 72 L88 22 L70 64 Z" fill="#ea7a2a"/>
    <path d="M34 66 L42 34 L54 62 Z" fill="#fecdd3"/>
    <path d="M94 66 L86 34 L74 62 Z" fill="#fecdd3"/>
    <ellipse cx="64" cy="72" rx="32" ry="30" fill="#ea7a2a"/>
    <ellipse cx="64" cy="86" rx="16" ry="12" fill="#fff7ed"/>
    ${eyes({ y: 68, gap: 12, iris: '#7c2d12' })}
    <ellipse cx="64" cy="82" rx="3" ry="2.2" fill="#9a3412"/>
    ${mouth(90, 'smile', '#9a3412')}
    ${blush()}`),
  wolf: animal('#1e293b', '#cbd5e1', `
    <ellipse cx="64" cy="118" rx="46" ry="28" fill="#334155"/>
    <path d="M30 70 L42 20 L58 62 Z" fill="#64748b"/>
    <path d="M98 70 L86 20 L70 62 Z" fill="#64748b"/>
    <ellipse cx="64" cy="74" rx="32" ry="30" fill="#64748b"/>
    <ellipse cx="64" cy="88" rx="14" ry="11" fill="#e2e8f0"/>
    ${eyes({ y: 68, gap: 12, iris: '#fbbf24', look: 1 })}
    <ellipse cx="64" cy="84" rx="3.2" ry="2.4" fill="#0f172a"/>
    ${mouth(92, 'smile', '#334155')}`),
  raven: animal('#1e3a8a', '#93c5fd', `
    <ellipse cx="64" cy="120" rx="40" ry="26" fill="#1e3a5f"/>
    <ellipse cx="64" cy="72" rx="32" ry="30" fill="#1e293b"/>
    ${eyes({ y: 64, gap: 11, iris: '#fde68a', scale: 0.9 })}
    <path d="M64 78 L56 90 H72 Z" fill="#f0d78c"/>
    <path d="M60 84 H68" stroke="#0f172a" stroke-width="1.4" stroke-linecap="round"/>`),
  cat: animal('#9a3412', '#fdba74', `
    <ellipse cx="64" cy="120" rx="44" ry="26" fill="#b45309"/>
    <path d="M34 64 L40 24 L58 58 Z" fill="#f59e0b"/>
    <path d="M94 64 L88 24 L70 58 Z" fill="#f59e0b"/>
    <path d="M38 58 L44 34 L54 56 Z" fill="#fecdd3"/>
    <path d="M90 58 L84 34 L74 56 Z" fill="#fecdd3"/>
    <ellipse cx="64" cy="74" rx="32" ry="30" fill="#f59e0b"/>
    ${eyes({ y: 68, gap: 12, iris: '#14532d' })}
    <path d="M64 80 L60 86 H68 Z" fill="#9a3412"/>
    ${mouth(90, 'cat', '#7c2d12')}
    <path d="M28 78 H48 M80 78 H100" stroke="#7c2d12" stroke-width="1.6" stroke-linecap="round"/>`),
  owl: animal('#5b21b6', '#ddd6fe', `
    <ellipse cx="64" cy="118" rx="40" ry="26" fill="#4c1d95"/>
    <path d="M30 66 L42 28 L58 60 Z" fill="#6d28d9"/>
    <path d="M98 66 L86 28 L70 60 Z" fill="#6d28d9"/>
    <ellipse cx="64" cy="74" rx="34" ry="32" fill="#7c3aed"/>
    <circle cx="50" cy="70" r="14" fill="#f5f3ff"/>
    <circle cx="78" cy="70" r="14" fill="#f5f3ff"/>
    <circle cx="50" cy="72" r="6" fill="#1e1b4b"/>
    <circle cx="78" cy="72" r="6" fill="#1e1b4b"/>
    <circle cx="48" cy="70" r="2" fill="#fff"/>
    <circle cx="76" cy="70" r="2" fill="#fff"/>
    <path d="M64 82 L58 92 H70 Z" fill="#f0d78c"/>`),
  dragon: animal('#7f1d1d', '#fca5a5', `
    <ellipse cx="64" cy="120" rx="46" ry="26" fill="#991b1b"/>
    <path d="M26 68 L22 24 L54 60 Z" fill="#b91c1c"/>
    <path d="M102 68 L106 24 L74 60 Z" fill="#b91c1c"/>
    <ellipse cx="64" cy="74" rx="34" ry="32" fill="#dc2626"/>
    <ellipse cx="64" cy="88" rx="14" ry="10" fill="#fecaca"/>
    <path d="M46 40 L64 18 L82 40 L72 46 L64 30 L56 46 Z" fill="#f0d78c"/>
    ${eyes({ y: 68, gap: 13, iris: '#fde68a' })}
    ${mouth(90, 'smile', '#7f1d1d')}`),
  butterfly: animal('#9d174d', '#f9a8d4', `
    <ellipse cx="36" cy="58" rx="24" ry="28" fill="#ec4899"/>
    <ellipse cx="92" cy="58" rx="24" ry="28" fill="#ec4899"/>
    <ellipse cx="40" cy="96" rx="16" ry="18" fill="#fb7185"/>
    <ellipse cx="88" cy="96" rx="16" ry="18" fill="#fb7185"/>
    <ellipse cx="64" cy="78" rx="16" ry="28" fill="#4c0519"/>
    <circle cx="64" cy="52" r="16" fill="#fbcfe8"/>
    ${eyes({ y: 52, gap: 6, iris: '#4c0519', scale: 1 })}
    ${mouth(60, 'smile', '#9d174d')}`),
  alien: animal('#166534', '#86efac', `
    <ellipse cx="64" cy="118" rx="36" ry="22" fill="#14532d"/>
    <ellipse cx="64" cy="68" rx="30" ry="36" fill="#4ade80"/>
    ${eyes({ y: 64, gap: 12, iris: '#052e16', scale: 1.35 })}
    ${mouth(88, 'smile', '#052e16')}
    <circle cx="28" cy="40" r="3" fill="#bbf7d0"/>
    <circle cx="104" cy="48" r="2" fill="#bbf7d0"/>`),
  phantom: animal('#475569', '#e2e8f0', `
    <path d="M28 118 C28 52 40 28 64 28 C88 28 100 52 100 118 C90 104 82 118 72 104 C64 118 56 104 46 118 C38 104 32 118 28 118 Z" fill="#f8fafc"/>
    ${eyes({ y: 64, gap: 12, iris: '#334155' })}
    ${mouth(82, 'smile', '#64748b')}
    ${blush()}`),
  robot: animal('#0e7490', '#67e8f9', `
    <rect x="34" y="96" width="60" height="28" rx="10" fill="#334155"/>
    <rect x="36" y="40" width="56" height="58" rx="14" fill="#cbd5e1"/>
    <rect x="46" y="52" width="36" height="28" rx="6" fill="#0f172a"/>
    ${eyes({ y: 64, gap: 8, iris: '#22d3ee', scale: 1.05 })}
    <path d="M52 74 H76" stroke="#22d3ee" stroke-width="2" stroke-linecap="round"/>
    <rect x="58" y="24" width="12" height="16" rx="4" fill="#64748b"/>
    <circle cx="64" cy="22" r="6" fill="#f0d78c"/>`),
}

for (const [id, svg] of Object.entries(ANIMALS)) {
  write(`public/characters/${id}.svg`, svg)
}
