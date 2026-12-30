/**
 * Original Card Parlour art. Draws the card back, table surfaces, and 32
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

function cardBack() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300" role="img" aria-label="Card back">
  <defs>
    <linearGradient id="navy" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1a3a6e"/>
      <stop offset="0.45" stop-color="#10264c"/>
      <stop offset="1" stop-color="#071226"/>
    </linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f8e7b0"/>
      <stop offset="0.45" stop-color="#d4af37"/>
      <stop offset="1" stop-color="#8a6414"/>
    </linearGradient>
    <radialGradient id="glow" cx="50%" cy="42%" r="55%">
      <stop offset="0" stop-color="#f0d78c" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#f0d78c" stop-opacity="0"/>
    </radialGradient>
    <pattern id="lattice" width="16" height="16" patternUnits="userSpaceOnUse">
      <path d="M8 1.5 L14.5 8 L8 14.5 L1.5 8 Z" fill="none" stroke="#d4af37" stroke-opacity="0.28" stroke-width="0.7"/>
      <circle cx="8" cy="8" r="1.05" fill="#f0d78c" fill-opacity="0.35"/>
    </pattern>
  </defs>
  <rect width="200" height="300" rx="10" fill="url(#navy)"/>
  <rect x="10" y="10" width="180" height="280" rx="6" fill="url(#lattice)"/>
  <rect width="200" height="300" rx="10" fill="url(#glow)"/>
  <rect x="7" y="7" width="186" height="286" rx="8" fill="none" stroke="url(#gold)" stroke-width="3.2"/>
  <rect x="13" y="13" width="174" height="274" rx="5" fill="none" stroke="#f8e7b0" stroke-opacity="0.55" stroke-width="1.1"/>
  <g fill="none" stroke="url(#gold)" stroke-width="1.4" stroke-linecap="round">
    <path d="M22 28 C28 22 36 22 40 28"/>
    <path d="M178 28 C172 22 164 22 160 28"/>
    <path d="M22 272 C28 278 36 278 40 272"/>
    <path d="M178 272 C172 278 164 278 160 272"/>
  </g>
  <g transform="translate(100 150)">
    <circle r="52" fill="#0b1c38" stroke="url(#gold)" stroke-width="2.4"/>
    <circle r="44" fill="none" stroke="#f8e7b0" stroke-opacity="0.35" stroke-width="1"/>
    <path d="M0 -34 L28 0 L0 34 L-28 0 Z" fill="none" stroke="url(#gold)" stroke-width="1.6"/>
    <g fill="#f3d98a">
      <path d="M0 -22 C-7 -14 -7 -6 0 2 C7 -6 7 -14 0 -22 Z"/>
      <path d="M0 8 C-8 8 -12 14 -8 20 C-4 16 4 16 8 20 C12 14 8 8 0 8 Z"/>
      <path d="M-22 0 C-16 -6 -10 -4 -8 0 C-10 4 -16 6 -22 0 Z"/>
      <path d="M22 0 C16 -6 10 -4 8 0 C10 4 16 6 22 0 Z"/>
    </g>
    <circle r="5.5" fill="#10264c" stroke="#f3d98a" stroke-width="1.4"/>
    <circle r="2.2" fill="#f3d98a"/>
  </g>
</svg>`
}

function wood() {
  const lines = []
  for (let i = 0; i < 46; i++) {
    const y = 4 + i * 8.2
    const amp = 4.4 + (i % 6) * 0.9
    const phase = i * 0.41
    let d = `M 0 ${y.toFixed(1)}`
    for (let x = 0; x <= 380; x += 8) {
      const yy =
        y +
        Math.sin((x / 380) * Math.PI * 4 + phase) * amp +
        Math.sin((x / 380) * Math.PI * 10 + phase * 1.7) * 1.4
      d += ` L ${x} ${yy.toFixed(2)}`
    }
    const tone = i % 4 === 0 ? '#c4844a' : i % 4 === 1 ? '#3a1c0c' : i % 4 === 2 ? '#8a4e28' : '#5a3018'
    const op = i % 3 === 0 ? 0.55 : 0.32
    lines.push(
      `<path d="${d}" fill="none" stroke="${tone}" stroke-opacity="${op}" stroke-width="${0.9 + (i % 4) * 0.45}"/>`,
    )
  }
  const fibers = []
  for (let i = 0; i < 18; i++) {
    const x = 10 + i * 21
    fibers.push(
      `<path d="M ${x} 0 C ${x + 6} 90 ${x - 5} 200 ${x + 4} 380" fill="none" stroke="#2a1408" stroke-opacity="0.12" stroke-width="1.2"/>`,
    )
  }
  const knots = [
    [70, 90, 22],
    [210, 160, 16],
    [300, 70, 14],
    [140, 280, 20],
    [320, 300, 15],
    [40, 240, 12],
  ]
    .map(
      ([cx, cy, r]) =>
        `<ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${(r * 0.58).toFixed(1)}" fill="#2a1408" fill-opacity="0.22"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${r}" ry="${(r * 0.58).toFixed(1)}" fill="none" stroke="#1a0c06" stroke-opacity="0.45" stroke-width="1.6"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${(r * 0.42).toFixed(1)}" ry="${(r * 0.24).toFixed(1)}" fill="#1a0c06" fill-opacity="0.28"/>`,
    )
    .join('\n    ')
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 380 380" width="380" height="380">
  <defs>
    <linearGradient id="base" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#8a5230"/>
      <stop offset="0.45" stop-color="#5c341c"/>
      <stop offset="1" stop-color="#6e4024"/>
    </linearGradient>
    <radialGradient id="sheen" cx="30%" cy="18%" r="70%">
      <stop offset="0" stop-color="#d4a06a" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#d4a06a" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="380" height="380" fill="url(#base)"/>
  ${lines.join('\n  ')}
  ${fibers.join('\n  ')}
  ${knots}
  <rect width="380" height="380" fill="url(#sheen)"/>
</svg>`
}

function damask() {
  const motif = (tx, ty, scale = 1) => `
    <g transform="translate(${tx} ${ty}) scale(${scale})">
      <path d="M0 -52 C14 -40 16 -20 0 -6 C-16 -20 -14 -40 0 -52 Z" fill="#b7c9e4" fill-opacity="0.34"/>
      <path d="M0 52 C14 40 16 20 0 6 C-16 20 -14 40 0 52 Z" fill="#b7c9e4" fill-opacity="0.34"/>
      <path d="M-52 0 C-40 -14 -20 -16 -6 0 C-20 16 -40 14 -52 0 Z" fill="#b7c9e4" fill-opacity="0.34"/>
      <path d="M52 0 C40 -14 20 -16 6 0 C20 16 40 14 52 0 Z" fill="#b7c9e4" fill-opacity="0.34"/>
      <path d="M-34 -34 C-18 -42 -6 -30 -10 -16 C-24 -12 -40 -22 -34 -34 Z" fill="#d5e2f2" fill-opacity="0.26"/>
      <path d="M34 -34 C18 -42 6 -30 10 -16 C24 -12 40 -22 34 -34 Z" fill="#d5e2f2" fill-opacity="0.26"/>
      <path d="M-34 34 C-18 42 -6 30 -10 16 C-24 12 -40 22 -34 34 Z" fill="#d5e2f2" fill-opacity="0.26"/>
      <path d="M34 34 C18 42 6 30 10 16 C24 12 40 22 34 34 Z" fill="#d5e2f2" fill-opacity="0.26"/>
      <path d="M-22 -8 C-36 -18 -48 -8 -42 6 C-30 4 -24 0 -22 -8 Z" fill="#9eb6d8" fill-opacity="0.28"/>
      <path d="M22 -8 C36 -18 48 -8 42 6 C30 4 24 0 22 -8 Z" fill="#9eb6d8" fill-opacity="0.28"/>
      <circle r="8" fill="#dce7f5" fill-opacity="0.38"/>
      <circle r="3.2" fill="#f4f8fc" fill-opacity="0.45"/>
    </g>`
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240">
  <rect width="240" height="240" fill="#102448"/>
  <rect width="240" height="240" fill="#17325e" fill-opacity="0.4"/>
  ${motif(120, 120, 1)}
  ${motif(0, 0, 0.72)}
  ${motif(240, 0, 0.72)}
  ${motif(0, 240, 0.72)}
  ${motif(240, 240, 0.72)}
  ${motif(120, 0, 0.55)}
  ${motif(120, 240, 0.55)}
  ${motif(0, 120, 0.55)}
  ${motif(240, 120, 0.55)}
</svg>`
}

function frame(bg1, bg2, inner) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" role="img">
  <defs>
    <radialGradient id="bg" cx="36%" cy="28%" r="78%">
      <stop offset="0" stop-color="${bg1}"/>
      <stop offset="1" stop-color="${bg2}"/>
    </radialGradient>
    <clipPath id="c"><circle cx="128" cy="128" r="128"/></clipPath>
    <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#f8e7b0"/>
      <stop offset="0.5" stop-color="#d4af37"/>
      <stop offset="1" stop-color="#8a6414"/>
    </linearGradient>
  </defs>
  <g clip-path="url(#c)">
    <rect width="256" height="256" fill="url(#bg)"/>
    ${inner}
  </g>
  <circle cx="128" cy="128" r="122" fill="none" stroke="url(#rim)" stroke-width="8"/>
  <circle cx="128" cy="128" r="114" fill="none" stroke="#fff6d8" stroke-opacity="0.28" stroke-width="2"/>
</svg>`
}

function eyes(cx, cy, dx = 16) {
  return `
    <ellipse cx="${cx - dx}" cy="${cy}" rx="7" ry="8" fill="#1a120c"/>
    <ellipse cx="${cx + dx}" cy="${cy}" rx="7" ry="8" fill="#1a120c"/>
    <circle cx="${cx - dx + 2}" cy="${cy - 2}" r="2.2" fill="#fff"/>
    <circle cx="${cx + dx + 2}" cy="${cy - 2}" r="2.2" fill="#fff"/>`
}

function smile(cx, cy) {
  return `<path d="M${cx - 14} ${cy} Q${cx} ${cy + 12} ${cx + 14} ${cy}" fill="none" stroke="#5a2a22" stroke-width="3" stroke-linecap="round"/>`
}

function shoulders(color) {
  return `<ellipse cx="128" cy="248" rx="92" ry="58" fill="${color}"/>`
}

function head(skin, y = 118) {
  return `<ellipse cx="128" cy="${y}" rx="52" ry="58" fill="${skin}"/>`
}

const PORTRAITS = {
  ace: frame('#f6c56b', '#8a4a12', `
    ${shoulders('#3b1d3a')}
    ${head('#e0b089')}
    <path d="M78 96 C86 52 170 52 178 96 C168 78 150 70 128 70 C106 70 88 78 78 96 Z" fill="#1c1410"/>
    <path d="M86 108 C90 78 166 78 170 108" fill="#1c1410"/>
    ${eyes(128, 118)}
    ${smile(128, 142)}
    <rect x="112" y="168" width="32" height="22" rx="4" fill="#d4af37"/>
    <path d="M128 172 L132 180 L128 188 L124 180 Z" fill="#7a1d2a"/>
  `),
  queen: frame('#f4a0c0', '#7a1840', `
    ${shoulders('#9d174d')}
    ${head('#f0c4a8')}
    <path d="M74 120 C70 70 100 48 128 48 C156 48 186 70 182 120 C176 86 160 72 128 72 C96 72 80 86 74 120 Z" fill="#2a1814"/>
    <path d="M96 58 L108 38 L128 54 L148 38 L160 58 Z" fill="#f0d78c"/>
    <circle cx="128" cy="46" r="5" fill="#fb7185"/>
    ${eyes(128, 118)}
    ${smile(128, 142)}
  `),
  fox: frame('#fb923c', '#9a3412', `
    <ellipse cx="128" cy="150" rx="70" ry="62" fill="#ea7a2a"/>
    <path d="M62 108 L78 48 L108 96 Z" fill="#ea7a2a"/>
    <path d="M194 108 L178 48 L148 96 Z" fill="#ea7a2a"/>
    <path d="M70 100 L82 62 L102 96 Z" fill="#f6d2b0"/>
    <path d="M186 100 L174 62 L154 96 Z" fill="#f6d2b0"/>
    <ellipse cx="128" cy="168" rx="36" ry="28" fill="#f6ead8"/>
    <ellipse cx="128" cy="158" rx="10" ry="8" fill="#2a1810"/>
    ${eyes(128, 132, 22)}
    <path d="M112 176 Q128 186 144 176" fill="none" stroke="#5a2a22" stroke-width="3" stroke-linecap="round"/>
  `),
  wolf: frame('#94a3b8', '#1e293b', `
    <ellipse cx="128" cy="150" rx="68" ry="60" fill="#64748b"/>
    <path d="M64 112 L82 50 L112 100 Z" fill="#64748b"/>
    <path d="M192 112 L174 50 L144 100 Z" fill="#64748b"/>
    <ellipse cx="128" cy="170" rx="34" ry="26" fill="#cbd5e1"/>
    <ellipse cx="128" cy="160" rx="10" ry="8" fill="#0f172a"/>
    ${eyes(128, 132, 22)}
    <path d="M114 178 Q128 186 142 178" fill="none" stroke="#1e293b" stroke-width="3" stroke-linecap="round"/>
  `),
  raven: frame('#93c5fd', '#1d4ed8', `
    <ellipse cx="118" cy="150" rx="62" ry="58" fill="#1e3a5f"/>
    <path d="M78 118 C70 70 150 58 176 108 C160 88 130 82 108 96 Z" fill="#0f2744"/>
    <path d="M168 124 L222 138 L168 154 Z" fill="#0b1c33"/>
    <path d="M168 132 L206 138 L168 144 Z" fill="#f0d78c"/>
    <circle cx="142" cy="122" r="12" fill="#fde68a"/>
    <circle cx="145" cy="122" r="5" fill="#0f172a"/>
    <circle cx="147" cy="120" r="1.8" fill="#fff"/>
    <path d="M70 168 C78 214 168 214 176 168 C160 196 96 196 70 168 Z" fill="#16324f"/>
    <path d="M96 176 H160" stroke="#fde68a" stroke-width="6" stroke-linecap="round"/>
  `),
  rose: frame('#fb7185', '#9f1239', `
    <ellipse cx="128" cy="214" rx="18" ry="28" fill="#166534"/>
    <path d="M128 186 C90 186 78 150 96 128 C86 108 108 86 128 96 C148 86 170 108 160 128 C178 150 166 186 128 186 Z" fill="#e11d48"/>
    <path d="M128 176 C104 176 96 150 110 136 C104 120 118 108 128 116 C138 108 152 120 146 136 C160 150 152 176 128 176 Z" fill="#fb7185"/>
    <circle cx="128" cy="142" r="12" fill="#9f1239"/>
    <path d="M110 200 C96 188 92 168 108 160" fill="none" stroke="#22c55e" stroke-width="6" stroke-linecap="round"/>
  `),
  diamond: frame('#67e8f9', '#0369a1', `
    <path d="M128 48 L196 128 L128 208 L60 128 Z" fill="#38bdf8"/>
    <path d="M128 48 L196 128 L128 128 Z" fill="#7dd3fc"/>
    <path d="M128 48 L60 128 L128 128 Z" fill="#0ea5e9"/>
    <path d="M60 128 L128 208 L128 128 Z" fill="#0284c7"/>
    <path d="M196 128 L128 208 L128 128 Z" fill="#0369a1"/>
    <path d="M128 70 L150 128 L128 128 Z" fill="#e0f2fe" fill-opacity="0.7"/>
  `),
  jester: frame('#c084fc', '#6d28d9', `
    ${shoulders('#5b21b6')}
    ${head('#f0c4a8')}
    <path d="M70 108 C78 70 110 62 128 78 C146 62 178 70 186 108 L168 100 C160 78 140 74 128 88 C116 74 96 78 88 100 Z" fill="#7c3aed"/>
    <path d="M70 108 L52 78 L86 96 Z" fill="#f0d78c"/>
    <path d="M186 108 L204 78 L170 96 Z" fill="#fb7185"/>
    <circle cx="52" cy="78" r="7" fill="#f0d78c"/>
    <circle cx="204" cy="78" r="7" fill="#fb7185"/>
    ${eyes(128, 122)}
    ${smile(128, 146)}
  `),
  comet: frame('#fde68a', '#c2410c', `
    <path d="M42 198 C78 168 112 142 150 112 C132 128 118 150 108 176 C86 168 62 182 42 198 Z" fill="#fdba74" opacity="0.85"/>
    <path d="M58 206 C96 176 128 150 162 118 C146 140 132 164 124 188 C102 180 78 192 58 206 Z" fill="#fde68a"/>
    <path d="M78 214 C112 188 140 164 168 132" fill="none" stroke="#fff7d6" stroke-width="6" stroke-linecap="round"/>
    <circle cx="176" cy="92" r="34" fill="#fbbf24"/>
    <circle cx="176" cy="92" r="22" fill="#f59e0b"/>
    <circle cx="166" cy="82" r="10" fill="#fff7d6"/>
    <circle cx="188" cy="104" r="5" fill="#fff7ed" opacity="0.8"/>
  `),
  neon: frame('#4ade80', '#047857', `
    <path d="M148 36 L92 132 L124 132 L108 220 L176 112 L140 112 Z" fill="#bbf7d0"/>
    <path d="M148 36 L92 132 L124 132 L108 220 L176 112 L140 112 Z" fill="none" stroke="#ecfdf5" stroke-width="4"/>
    <circle cx="128" cy="128" r="78" fill="none" stroke="#86efac" stroke-opacity="0.35" stroke-width="6"/>
  `),
  phantom: frame('#e2e8f0', '#334155', `
    <path d="M70 210 C70 120 90 70 128 70 C166 70 186 120 186 210 C170 196 156 210 142 196 C128 210 114 196 100 210 C86 196 78 210 70 210 Z" fill="#e2e8f0"/>
    <ellipse cx="108" cy="128" rx="10" ry="14" fill="#334155"/>
    <ellipse cx="148" cy="128" rx="10" ry="14" fill="#334155"/>
    <path d="M112 162 Q128 154 144 162" fill="none" stroke="#64748b" stroke-width="3" stroke-linecap="round"/>
  `),
  dragon: frame('#f87171', '#7f1d1d', `
    <ellipse cx="128" cy="148" rx="78" ry="70" fill="#b91c1c"/>
    <path d="M62 108 L52 42 L108 96 Z" fill="#991b1b"/>
    <path d="M194 108 L204 42 L148 96 Z" fill="#991b1b"/>
    <path d="M88 62 L128 28 L168 62 L154 74 L128 46 L102 74 Z" fill="#f0d78c"/>
    <ellipse cx="128" cy="172" rx="38" ry="28" fill="#fecaca"/>
    ${eyes(128, 132, 20)}
    <path d="M108 176 L128 188 L148 176" fill="none" stroke="#7f1d1d" stroke-width="3" stroke-linecap="round"/>
  `),
  leaf: frame('#4ade80', '#14532d', `
    <path d="M128 40 C188 78 196 150 128 216 C60 150 68 78 128 40 Z" fill="#22c55e"/>
    <path d="M128 52 C128 52 128 200 128 200" fill="none" stroke="#14532d" stroke-width="4"/>
    <path d="M128 90 C150 100 162 118 168 132" fill="none" stroke="#166534" stroke-width="3"/>
    <path d="M128 120 C106 130 94 148 88 162" fill="none" stroke="#166534" stroke-width="3"/>
    <path d="M128 150 C148 158 158 172 162 184" fill="none" stroke="#166534" stroke-width="3"/>
  `),
  heart: frame('#fb7185', '#9f1239', `
    <path d="M128 206 C128 206 48 150 48 100 C48 70 72 52 96 52 C112 52 124 62 128 76 C132 62 144 52 160 52 C184 52 208 70 208 100 C208 150 128 206 128 206 Z" fill="#e11d48"/>
    <path d="M96 68 C80 68 68 82 68 100 C68 112 76 124 88 136" fill="none" stroke="#fecdd3" stroke-width="6" stroke-linecap="round" opacity="0.7"/>
  `),
  spade: frame('#e2e8f0', '#334155', `
    <path d="M128 46 C128 46 52 108 52 146 C52 176 78 190 100 178 C96 196 88 208 78 216 L178 216 C168 208 160 196 156 178 C178 190 204 176 204 146 C204 108 128 46 128 46 Z" fill="#0f172a"/>
    <path d="M128 70 C128 70 80 116 80 146" fill="none" stroke="#64748b" stroke-width="5" opacity="0.7"/>
  `),
  club: frame('#86efac', '#14532d', `
    <circle cx="128" cy="86" r="36" fill="#166534"/>
    <circle cx="86" cy="138" r="36" fill="#166534"/>
    <circle cx="170" cy="138" r="36" fill="#166534"/>
    <path d="M116 160 L140 160 L150 216 L106 216 Z" fill="#166534"/>
    <circle cx="128" cy="86" r="16" fill="#4ade80" fill-opacity="0.35"/>
  `),
  cat: frame('#fdba74', '#9a3412', `
    <ellipse cx="128" cy="150" rx="64" ry="58" fill="#f59e0b"/>
    <path d="M70 112 L78 52 L112 100 Z" fill="#f59e0b"/>
    <path d="M186 112 L178 52 L144 100 Z" fill="#f59e0b"/>
    <path d="M80 104 L86 68 L106 100 Z" fill="#fecdd3"/>
    <path d="M176 104 L170 68 L150 100 Z" fill="#fecdd3"/>
    ${eyes(128, 136, 20)}
    <path d="M128 150 L122 160 L134 160 Z" fill="#9a3412"/>
    <path d="M108 168 Q128 180 148 168" fill="none" stroke="#7c2d12" stroke-width="3" stroke-linecap="round"/>
    <path d="M70 150 L40 142 M70 158 L38 162 M186 150 L216 142 M186 158 L218 162" stroke="#7c2d12" stroke-width="2.4" stroke-linecap="round"/>
  `),
  owl: frame('#c4b5fd', '#4c1d95', `
    <ellipse cx="128" cy="150" rx="70" ry="66" fill="#6d28d9"/>
    <path d="M70 100 L86 58 L112 96 Z" fill="#6d28d9"/>
    <path d="M186 100 L170 58 L144 96 Z" fill="#6d28d9"/>
    <circle cx="100" cy="136" r="26" fill="#f5f3ff"/>
    <circle cx="156" cy="136" r="26" fill="#f5f3ff"/>
    <circle cx="102" cy="138" r="12" fill="#1e1b4b"/>
    <circle cx="158" cy="138" r="12" fill="#1e1b4b"/>
    <circle cx="106" cy="134" r="4" fill="#fff"/>
    <circle cx="162" cy="134" r="4" fill="#fff"/>
    <path d="M128 150 L118 168 L138 168 Z" fill="#f0d78c"/>
  `),
  robot: frame('#67e8f9', '#0e7490', `
    <rect x="70" y="78" width="116" height="108" rx="22" fill="#94a3b8"/>
    <rect x="86" y="100" width="84" height="52" rx="10" fill="#0f172a"/>
    <circle cx="110" cy="126" r="10" fill="#22d3ee"/>
    <circle cx="146" cy="126" r="10" fill="#22d3ee"/>
    <rect x="108" y="164" width="40" height="8" rx="4" fill="#334155"/>
    <rect x="118" y="48" width="20" height="30" rx="6" fill="#64748b"/>
    <circle cx="128" cy="44" r="10" fill="#f0d78c"/>
    <rect x="58" y="118" width="14" height="28" rx="6" fill="#64748b"/>
    <rect x="184" y="118" width="14" height="28" rx="6" fill="#64748b"/>
  `),
  pirate: frame('#fbbf24', '#78350f', `
    ${shoulders('#7f1d1d')}
    ${head('#e0b089')}
    <path d="M74 108 C80 62 176 62 182 108 L170 100 C160 74 96 74 86 100 Z" fill="#1c1917"/>
    <path d="M70 108 L186 108 L178 124 L78 124 Z" fill="#b91c1c"/>
    <circle cx="112" cy="122" r="14" fill="#1c1917"/>
    <path d="M98 122 L70 118" stroke="#1c1917" stroke-width="4"/>
    <ellipse cx="148" cy="122" rx="7" ry="8" fill="#1a120c"/>
    <circle cx="150" cy="120" r="2.2" fill="#fff"/>
    ${smile(128, 146)}
  `),
  wizard: frame('#a78bfa', '#5b21b6', `
    ${shoulders('#4c1d95')}
    ${head('#e8c4a8', 128)}
    <path d="M78 118 L128 28 L178 118 Z" fill="#5b21b6"/>
    <path d="M70 118 L186 118 L178 132 L78 132 Z" fill="#7c3aed"/>
    <circle cx="128" cy="78" r="6" fill="#f0d78c"/>
    ${eyes(128, 128)}
    <path d="M96 150 C104 176 152 176 160 150 C150 168 106 168 96 150 Z" fill="#e2e8f0"/>
  `),
  skull: frame('#e2e8f0', '#334155', `
    <ellipse cx="128" cy="118" rx="58" ry="62" fill="#f1f5f9"/>
    <path d="M86 150 L86 196 C86 210 170 210 170 196 L170 150" fill="#f1f5f9"/>
    <ellipse cx="104" cy="122" rx="16" ry="18" fill="#1e293b"/>
    <ellipse cx="152" cy="122" rx="16" ry="18" fill="#1e293b"/>
    <path d="M128 140 L120 158 L136 158 Z" fill="#1e293b"/>
    <path d="M100 176 H156 M108 176 V192 M128 176 V192 M148 176 V192" stroke="#1e293b" stroke-width="4" stroke-linecap="round"/>
  `),
  fire: frame('#fb923c', '#9a3412', `
    <path d="M128 36 C156 78 188 96 176 148 C168 184 148 206 128 220 C108 206 88 184 80 148 C68 96 100 78 128 36 Z" fill="#f97316"/>
    <path d="M128 78 C146 108 160 120 154 150 C148 172 138 186 128 196 C118 186 108 172 102 150 C96 120 110 108 128 78 Z" fill="#fde68a"/>
    <path d="M128 118 C136 136 142 144 138 160 C134 172 130 178 128 184 C126 178 122 172 118 160 C114 144 120 136 128 118 Z" fill="#fff7ed"/>
  `),
  star: frame('#fde68a', '#b45309', `
    <path d="M128 36 L150 96 L214 96 L162 134 L182 196 L128 160 L74 196 L94 134 L42 96 L106 96 Z" fill="#fbbf24"/>
    <path d="M128 58 L142 100 L128 100 Z" fill="#fff7d6" fill-opacity="0.7"/>
  `),
  knight: frame('#cbd5e1', '#1e293b', `
    ${shoulders('#334155')}
    <path d="M74 158 C74 88 98 54 128 54 C158 54 182 88 182 158 L174 186 L82 186 Z" fill="#94a3b8"/>
    <path d="M86 118 H170 V142 H86 Z" fill="#0f172a"/>
    <path d="M96 124 H160 V136 H96 Z" fill="#38bdf8" fill-opacity="0.35"/>
    <path d="M128 54 L128 118" stroke="#64748b" stroke-width="8"/>
    <path d="M108 186 L148 186 L140 220 L116 220 Z" fill="#64748b"/>
    <path d="M128 28 C118 46 138 46 128 28 Z" fill="#e11d48"/>
    <path d="M118 40 C128 22 138 40 128 54 C118 40 118 40 118 40 Z" fill="#f0d78c"/>
    <circle cx="92" cy="168" r="5" fill="#d4af37"/>
    <circle cx="164" cy="168" r="5" fill="#d4af37"/>
  `),
  butterfly: frame('#f9a8d4', '#9d174d', `
    <ellipse cx="86" cy="108" rx="42" ry="50" fill="#f472b6"/>
    <ellipse cx="170" cy="108" rx="42" ry="50" fill="#f472b6"/>
    <ellipse cx="92" cy="168" rx="34" ry="36" fill="#db2777"/>
    <ellipse cx="164" cy="168" rx="34" ry="36" fill="#db2777"/>
    <ellipse cx="128" cy="140" rx="10" ry="48" fill="#4c0519"/>
    <path d="M128 92 C118 70 108 62 100 58" fill="none" stroke="#4c0519" stroke-width="3" stroke-linecap="round"/>
    <path d="M128 92 C138 70 148 62 156 58" fill="none" stroke="#4c0519" stroke-width="3" stroke-linecap="round"/>
    <circle cx="86" cy="108" r="10" fill="#fce7f3" fill-opacity="0.7"/>
    <circle cx="170" cy="108" r="10" fill="#fce7f3" fill-opacity="0.7"/>
  `),
  ice: frame('#a5f3fc', '#0e7490', `
    <g stroke="#e0f2fe" stroke-width="8" stroke-linecap="round">
      <path d="M128 40 V216"/>
      <path d="M52 84 L204 172"/>
      <path d="M52 172 L204 84"/>
    </g>
    <g stroke="#67e8f9" stroke-width="4" stroke-linecap="round">
      <path d="M128 64 L112 80 M128 64 L144 80"/>
      <path d="M128 192 L112 176 M128 192 L144 176"/>
      <path d="M72 96 L70 118 M72 96 L92 90"/>
      <path d="M184 160 L186 138 M184 160 L164 166"/>
    </g>
    <circle cx="128" cy="128" r="14" fill="#f0f9ff"/>
  `),
  moon: frame('#c7d2fe', '#312e81', `
    <path d="M150 48 C96 56 64 104 72 156 C80 206 128 230 176 214 C132 214 104 176 108 132 C112 90 132 62 150 48 Z" fill="#e0e7ff"/>
    <circle cx="168" cy="78" r="4" fill="#f0d78c"/>
    <circle cx="196" cy="118" r="3" fill="#f0d78c"/>
    <circle cx="178" cy="168" r="2.5" fill="#f0d78c"/>
  `),
  dice: frame('#fca5a5', '#991b1b', `
    <rect x="62" y="62" width="132" height="132" rx="22" fill="#f8fafc"/>
    <rect x="62" y="62" width="132" height="132" rx="22" fill="none" stroke="#e2e8f0" stroke-width="4"/>
    <circle cx="96" cy="96" r="10" fill="#9f1239"/>
    <circle cx="160" cy="96" r="10" fill="#9f1239"/>
    <circle cx="128" cy="128" r="10" fill="#9f1239"/>
    <circle cx="96" cy="160" r="10" fill="#9f1239"/>
    <circle cx="160" cy="160" r="10" fill="#9f1239"/>
  `),
  alien: frame('#86efac', '#166534', `
    <ellipse cx="128" cy="132" rx="62" ry="74" fill="#86efac"/>
    <ellipse cx="104" cy="128" rx="18" ry="26" fill="#14532d"/>
    <ellipse cx="152" cy="128" rx="18" ry="26" fill="#14532d"/>
    <ellipse cx="108" cy="122" rx="6" ry="8" fill="#bbf7d0"/>
    <ellipse cx="156" cy="122" rx="6" ry="8" fill="#bbf7d0"/>
    <path d="M112 168 Q128 176 144 168" fill="none" stroke="#166534" stroke-width="3" stroke-linecap="round"/>
    <path d="M96 70 C108 48 148 48 160 70" fill="none" stroke="#4ade80" stroke-width="6" stroke-linecap="round"/>
  `),
  crown: frame('#fde047', '#a16207', `
    <path d="M52 168 L68 78 L104 128 L128 62 L152 128 L188 78 L204 168 Z" fill="#facc15"/>
    <rect x="52" y="168" width="152" height="28" rx="6" fill="#eab308"/>
    <circle cx="68" cy="78" r="8" fill="#f0d78c"/>
    <circle cx="128" cy="62" r="8" fill="#fb7185"/>
    <circle cx="188" cy="78" r="8" fill="#f0d78c"/>
    <circle cx="88" cy="182" r="6" fill="#9f1239"/>
    <circle cx="128" cy="182" r="6" fill="#1d4ed8"/>
    <circle cx="168" cy="182" r="6" fill="#9f1239"/>
  `),
  music: frame('#f0abfc', '#86198f', `
    <ellipse cx="92" cy="176" rx="22" ry="16" fill="#4a044e" transform="rotate(-20 92 176)"/>
    <ellipse cx="164" cy="160" rx="22" ry="16" fill="#4a044e" transform="rotate(-20 164 160)"/>
    <rect x="108" y="70" width="10" height="108" fill="#4a044e"/>
    <rect x="180" y="54" width="10" height="108" fill="#4a044e"/>
    <path d="M118 70 C150 62 180 54 190 54 L190 78 C176 80 150 88 118 96 Z" fill="#4a044e"/>
    <circle cx="188" cy="86" r="5" fill="#f0d78c"/>
  `),
}

write('public/cards/back.svg', cardBack())
write('public/textures/wood.svg', wood())
write('public/textures/damask.svg', damask())
for (const [id, svg] of Object.entries(PORTRAITS)) {
  write(`public/characters/${id}.svg`, svg)
}

console.log(`wrote card back, 2 textures, ${Object.keys(PORTRAITS).length} portraits`)
