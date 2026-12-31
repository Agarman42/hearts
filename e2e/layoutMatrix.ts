import { expect, type Page } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

type Seeded = { game: 'hearts' | 'spades' | 'euchre'; state: Record<string, unknown> }
type Row = {
  game: string
  phase: string
  viewport: string
  bar: 'on' | 'off'
  result: 'pass' | 'fail' | 'not reached'
  failure: string
}

const FIXTURES = JSON.parse(
  readFileSync(join(process.cwd(), 'e2e', 'fixtures', 'phone-states.json'), 'utf8'),
) as Record<string, Seeded>

export const PORTRAIT = [
  [320, 568],
  [360, 640],
  [375, 667],
  [375, 560],
  [390, 844],
  [414, 896],
  [430, 932],
  [600, 800],
  [700, 900],
  [768, 1024],
  [820, 1180],
  [1024, 1366],
] as const

export const LANDSCAPE = [
  [568, 320],
  [667, 375],
  [740, 360],
  [812, 375],
  [844, 390],
  [926, 428],
  [932, 430],
  [960, 540],
  [1024, 768],
  [1280, 800],
  [1440, 900],
] as const

export const VIEWPORTS = [
  ...PORTRAIT.map(([width, height]) => ({ width, height, orientation: 'portrait' as const })),
  ...LANDSCAPE.map(([width, height]) => ({ width, height, orientation: 'landscape' as const })),
]

const OUT = join(process.cwd(), 'docs', 'releases', '0.3.106', 'layout', 'final', 'matrix.md')

function saveFor(seed: Seeded) {
  return { version: 2, gameId: seed.game, savedAt: Date.now(), state: seed.state }
}

function summaryKey(row: Row): string {
  return `${row.game}|${row.phase}|${row.viewport}|${row.bar}`
}

function readSummaryRows(): Row[] {
  try {
    const text = readFileSync(OUT, 'utf8')
    const rows: Row[] = []
    for (const line of text.split('\n')) {
      if (!line.startsWith('| ') || line.startsWith('| ---') || line.startsWith('| game')) continue
      const cells = line.split('|').slice(1, -1).map((cell) => cell.trim())
      if (cells.length < 6) continue
      const result = cells[4]
      if (result !== 'pass' && result !== 'fail' && result !== 'not reached') continue
      const bar = cells[3]
      if (bar !== 'on' && bar !== 'off') continue
      rows.push({
        game: cells[0] ?? '',
        phase: cells[1] ?? '',
        viewport: cells[2] ?? '',
        bar,
        result,
        failure: cells[5] ?? '',
      })
    }
    return rows
  } catch {
    return []
  }
}

function writeSummary(rows: Row[]) {
  const merged = new Map<string, Row>()
  for (const row of readSummaryRows()) merged.set(summaryKey(row), row)
  for (const row of rows) merged.set(summaryKey(row), row)
  const all = [...merged.values()]
  mkdirSync(join(OUT, '..'), { recursive: true })
  const pass = all.filter((row) => row.result === 'pass').length
  const fail = all.filter((row) => row.result === 'fail').length
  const missed = all.filter((row) => row.result === 'not reached').length
  const lines = [
    '# Layout matrix',
    '',
    `Passed ${pass} / ${all.length}. Failed ${fail}. Not reached ${missed}.`,
    '',
    'Euchre deal is not a row. Instant speed skips the deal animation, so that screen is never shown.',
    '',
    '| game | phase | viewport | bar | result | first failure |',
    '| --- | --- | --- | --- | --- | --- |',
    ...all.map((row) => {
      const failure = row.failure.replace(/\|/g, '/').replace(/\n/g, ' ')
      return `| ${row.game} | ${row.phase} | ${row.viewport} | ${row.bar} | ${row.result} | ${failure} |`
    }),
    '',
  ]
  writeFileSync(OUT, lines.join('\n'))
}

async function openSeeded(page: Page, seed: Seeded) {
  await page.evaluate(
    ({ game, save }) => {
      localStorage.clear()
      for (const id of ['hearts', 'spades', 'euchre']) {
        localStorage.setItem(`cardtable.coach.${id}.v1`, '1')
      }
      localStorage.setItem('cardtable.coach.passAndPlay.v1', '1')
      localStorage.setItem(
        'cardtable.prefs.hearts.v3',
        JSON.stringify({
          gameSpeed: 'instant',
          soundEnabled: false,
          hapticsEnabled: false,
          autoFinishHand: true,
        }),
      )
      localStorage.setItem(`cardtable.game.${game}.v2`, JSON.stringify(save))
    },
    { game: seed.game, save: saveFor(seed) },
  )
  await page.goto('./')
  await page.locator(`.home__game-tile--${seed.game}`).first().click()
  await page.locator('.table-screen').waitFor({ state: 'visible' })
}

async function sample(page: Page) {
  return page.evaluate(() => {
    const visible = (el: Element | null) => {
      if (!el) return false
      const st = getComputedStyle(el)
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false
      const r = el.getBoundingClientRect()
      return r.width > 1 && r.height > 1
    }
    const boxOf = (el: Element) => {
      const r = el.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }
    }
    const first = (sel: string) => {
      for (const el of document.querySelectorAll(sel)) {
        if (visible(el)) return el
      }
      return null
    }
    const union = (sel: string) => {
      const nodes = [...document.querySelectorAll(sel)].filter(visible)
      if (nodes.length === 0) return null
      let top = Infinity
      let left = Infinity
      let bottom = -Infinity
      let right = -Infinity
      for (const el of nodes) {
        const r = el.getBoundingClientRect()
        top = Math.min(top, r.top)
        left = Math.min(left, r.left)
        bottom = Math.max(bottom, r.bottom)
        right = Math.max(right, r.right)
      }
      return { top, bottom, left, right, w: right - left, h: bottom - top }
    }
    const hit = (
      a: { top: number; bottom: number; left: number; right: number },
      b: { top: number; bottom: number; left: number; right: number },
    ) => {
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (x > 1 && y > 1) return { w: Math.round(x), h: Math.round(y) }
      return null
    }
    const regions: { name: string; box: { top: number; bottom: number; left: number; right: number } }[] = []
    const add = (name: string, el: Element | null) => {
      if (!el) return
      regions.push({ name, box: boxOf(el) })
    }
    add('header', first('.table-top'))
    add('strip', first('.match-strip'))
    add('north', first('.seat--north'))
    add('west', first('.seat--west'))
    add('east', first('.seat--east'))
    add('kitty', first('.euchre-kitty'))
    add('sheet', first('.euchre-trump, .pass-stage, .spades-bid'))
    add('trick', first('.trick__felt'))
    add('lead', first('.table-grid__center > .spades-status'))
    const pills = union('.trick__lead, .trick__winning')
    if (pills) regions.push({ name: 'pills', box: pills })
    add('you', first('.spades-hud, .status-bar'))
    add('turn', first('.your-turn-banner'))
    add('hand', first('.hand'))
    add('bar', first('.pwa-tip--update'))

    const failures: string[] = []
    for (let i = 0; i < regions.length; i += 1) {
      for (let j = i + 1; j < regions.length; j += 1) {
        const area = hit(regions[i].box, regions[j].box)
        if (area) failures.push(`${regions[i].name} over ${regions[j].name} ${area.w}x${area.h}`)
      }
    }

    const onScreen = (r: DOMRect) =>
      r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1

    const pointOk = (el: Element, x: number, y: number) => {
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false
      const top = document.elementFromPoint(x, y)
      if (!top) return false
      if (top === el || el.contains(top)) return true
      const overlay = first('.overlay')
      return Boolean(overlay && !overlay.contains(el) && overlay.contains(top))
    }
    const controlOk = (el: Element) => {
      const r = el.getBoundingClientRect()
      if (!onScreen(r)) return 'off screen'
      // Stay inside a round control. A 4px corner probe misses a 44px circle.
      const inset = Math.min(r.width, r.height) * 0.3
      const points = [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left + inset, r.top + inset],
        [r.right - inset, r.top + inset],
        [r.left + inset, r.bottom - inset],
        [r.right - inset, r.bottom - inset],
      ]
      if (points.some(([x, y]) => !pointOk(el, x, y))) return 'covered'
      return ''
    }

    const youLabel = first('.spades-hud__you')
    if (youLabel) {
      const problem = controlOk(youLabel)
      if (problem) failures.push(`you label ${problem}`)
    } else if (!first('.spades-hud, .status-bar')) {
      failures.push('you bar missing')
    }

    const buttons = [...document.querySelectorAll('button, [role="button"]')].filter((el) => {
      if (!visible(el)) return false
      if (el.closest('.hand')) return false
      // Card faces shrink with the kitty and the trick. S2 owns seat overlaps.
      if (el.closest('.card')) return false
      if ((el as HTMLButtonElement).disabled) return false
      if (el.getAttribute('aria-hidden') === 'true') return false
      return true
    })
    for (const el of buttons) {
      const r = el.getBoundingClientRect()
      const name = (el.getAttribute('aria-label') || el.textContent || 'button').replace(/\s+/g, ' ').trim().slice(0, 40)
      if (r.width < 44 || r.height < 44) failures.push(`small ${name} ${Math.round(r.width)}x${Math.round(r.height)}`)
      const problem = controlOk(el)
      if (problem) failures.push(`${name} ${problem}`)
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim()
      if (/[A-Za-z]{2,}/.test(text)) {
        const range = document.createRange()
        range.selectNodeContents(el)
        const tr = range.getBoundingClientRect()
        if (tr.width > 1 && (tr.left < r.left + 6 - 0.5 || tr.right > r.right - 6 + 0.5)) {
          failures.push(`text edge ${name}`)
        }
        if (el.scrollWidth > el.clientWidth + 1) failures.push(`clipped ${name}`)
      }
    }

    const sheetBox = first('.overlay__card')?.getBoundingClientRect() ?? null
    const fullyIn = (el: Element, bounds: DOMRect) => {
      const r = el.getBoundingClientRect()
      if (r.width < 2 || r.height < 2) return false
      const ix = Math.min(r.right, bounds.right) - Math.max(r.left, bounds.left)
      const iy = Math.min(r.bottom, bounds.bottom) - Math.max(r.top, bounds.top)
      return ix >= r.width - 1 && iy >= r.height - 1
    }
    const recapRows = [
      ...document.querySelectorAll('.overlay--hand-result .score-list__row'),
    ]
    const spadesRows = [
      ...document.querySelectorAll('.overlay--hand-result .spades-hand-breakdown__player'),
    ]
    const euchreRows = [
      ...document.querySelectorAll('.overlay--hand-result .euchre-hand-breakdown__player'),
    ]
    const scoreRows = recapRows.length ? recapRows : spadesRows.length ? spadesRows : euchreRows
    if (document.querySelector('.overlay--hand-result')) {
      if (scoreRows.length !== 4) failures.unshift(`recap rows ${scoreRows.length}/4`)
      if (sheetBox) {
        const blockers = [...document.querySelectorAll('.overlay button')].filter((el) => visible(el))
        scoreRows.forEach((row, index) => {
          if (!fullyIn(row, sheetBox)) failures.unshift(`recap row ${index + 1} cut`)
          const rowBox = boxOf(row)
          for (const button of blockers) {
            const area = hit(rowBox, boxOf(button))
            if (area) {
              const label = (button.textContent || 'button').replace(/\s+/g, ' ').trim().slice(0, 24)
              failures.unshift(`recap row ${index + 1} under ${label}`)
            }
          }
        })
      }
      const names = [
        ...document.querySelectorAll(
          '.overlay--hand-result .score-list__name, .overlay--hand-result .euchre-hand-breakdown__name, .overlay--hand-result .spades-hand-breakdown__who',
        ),
      ]
      for (const name of names) {
        if (name.scrollWidth > name.clientWidth + 1) {
          const text = (name.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 24)
          failures.unshift(`name clipped ${text}`)
        }
      }
    }

    if (!document.querySelector('.overlay')) {
      const handCards = [...document.querySelectorAll('.table-hand .card')]
      if (handCards.length > 0) {
        const view = new DOMRect(0, 0, window.innerWidth, window.innerHeight)
        const seen = handCards.filter((card) => {
          const rank = card.querySelector('.card__corner--tl')
          const face = rank ?? (card.classList.contains('card--back') ? card : null)
          if (!face) return false
          const r = face.getBoundingClientRect()
          const cardBox = card.getBoundingClientRect()
          if (cardBox.height < 72) return false
          const shown = (bounds: DOMRect) => {
            const ix = Math.min(r.right, bounds.right) - Math.max(r.left, bounds.left)
            const iy = Math.min(r.bottom, bounds.bottom) - Math.max(r.top, bounds.top)
            return ix >= 6 && iy >= 6
          }
          const faceShown = (bounds: DOMRect) => {
            const iy = Math.min(cardBox.bottom, bounds.bottom) - Math.max(cardBox.top, bounds.top)
            return iy >= cardBox.height * 0.9
          }
          if (!shown(view) || !faceShown(view)) return false
          let node: Element | null = face.parentElement
          while (node) {
            const st = getComputedStyle(node)
            if (st.overflow !== 'visible' || st.overflowX !== 'visible' || st.overflowY !== 'visible') {
              if (!shown(node.getBoundingClientRect()) || !faceShown(node.getBoundingClientRect())) return false
            }
            node = node.parentElement
          }
          const hitTarget = document.elementFromPoint(
            Math.min(Math.max(r.left + r.width / 2, 1), window.innerWidth - 1),
            Math.min(Math.max(r.top + r.height / 2, 1), window.innerHeight - 1),
          )
          if (hitTarget?.closest('.pwa-tip--update, .toast')) return false
          return true
        }).length
        if (seen !== handCards.length) failures.unshift(`hand faces ${seen}/${handCards.length}`)
      }
    }

    const confirm = document.querySelector('.spades-bid__confirm')
    if (confirm && visible(confirm)) {
      const line = parseFloat(getComputedStyle(confirm).lineHeight)
      const range = document.createRange()
      range.selectNodeContents(confirm)
      const textBox = range.getBoundingClientRect()
      const label = (confirm.textContent || 'Lock in').replace(/\s+/g, ' ').trim()
      if (line > 0 && textBox.height > line * 1.45) failures.unshift(`wrap ${label}`)
      if (confirm.getBoundingClientRect().height < 40) failures.unshift(`short ${label}`)
    }

    const toast = first('.toast')
    if (toast) {
      const toastBox = boxOf(toast)
      for (const sel of ['.spades-bid', '.table-hand', '.match-strip']) {
        const el = first(sel)
        if (!el) continue
        const area = hit(toastBox, boxOf(el))
        if (area) failures.unshift(`toast over ${sel.replace('.', '')} ${area.w}x${area.h}`)
      }
    }

    for (const pill of document.querySelectorAll('.spades-hud__dealer, .spades-hud__you, .spades-hud__maker')) {
      if (!visible(pill)) continue
      const host = pill.closest('.spades-hud__name')
      const label = (pill.textContent || 'pill').replace(/\s+/g, ' ').trim()
      if (pill.scrollWidth > pill.clientWidth + 1) failures.unshift(`pill ${label} clipped`)
      if (host) {
        const pr = pill.getBoundingClientRect()
        const hr = host.getBoundingClientRect()
        if (pr.right > hr.right + 1 || pr.bottom > hr.bottom + 1 || pr.left < hr.left - 1) {
          failures.unshift(`pill ${label} clipped`)
        }
      }
    }

    const nil = document.querySelector('.spades-bid__nil:not(.spades-bid__nil--blind)')
    const confirmEl = document.querySelector('.spades-bid__confirm')
    let bidShape = ''
    if (nil && confirmEl && visible(nil) && visible(confirmEl)) {
      const n = nil.getBoundingClientRect()
      const c = confirmEl.getBoundingClientRect()
      const mode = Math.abs(n.top - c.top) < 8 ? 'row' : 'stack'
      const tile = (r: DOMRect) => `${r.width < 56 ? 'tile' : 'wide'}x${r.height < 48 ? 'short' : 'tall'}`
      bidShape = `${mode}:${tile(n)}:${tile(c)}`
    }

    const leadText = (first('.table-grid__center > .spades-status')?.textContent || '').replace(/\s+/g, ' ').trim()
    const banner = (first('.your-turn-banner')?.textContent || '').replace(/\s+/g, ' ').trim()
    // In-flight plays stay in the DOM at opacity 0. Count only cards the player can see.
    const cards = [...document.querySelectorAll('[data-trick-card]')].filter((el) => visible(el)).length
    const overlayText = (first('.overlay')?.textContent || '').replace(/\s+/g, ' ').trim()
    const sheet = Boolean(first('.pass-stage, .spades-bid, .euchre-trump, .overlay'))
    const yourTurnBar = Boolean(first('.status-bar--your-turn'))
    const collect = Boolean(first('.trick--collect'))
    return {
      failures,
      dealing: Boolean(document.querySelector('.table-screen--dealing')),
      order: Boolean(first('.euchre-trump') && [...document.querySelectorAll('button')].some((b) => /Order up/.test(b.textContent || ''))),
      pickup: Boolean([...document.querySelectorAll('button')].some((b) => visible(b) && /Pick up/.test(b.textContent || ''))),
      discard: Boolean(first('.euchre-trump--discard')),
      name: Boolean(first('.euchre-trump__suit-grid')),
      stuck: Boolean(first('.euchre-trump__stuck')),
      loner: Boolean(first('[aria-label="Loner choice"]')),
      pass: Boolean(first('.pass-stage')),
      spadesBid: Boolean(first('.spades-bid')),
      // Hearts has no "You lead." line. The banner says "Your turn", and on a
      // short landscape that chip is hidden, so the score row carries the cue.
      youLead:
        cards === 0 &&
        !sheet &&
        !collect &&
        (/^You lead/i.test(leadText) || /^Your turn$/i.test(banner) || yourTurnBar),
      cards,
      trickEnd: collect || cards >= 4,
      handRecap: Boolean(first('.overlay')) && /hand|score|points|march|euchre|set/i.test(overlayText),
      bar: Boolean(first('.pwa-tip--update')),
      bidShape,
    }
  })
}


export type MatrixSize = (typeof VIEWPORTS)[number]

/** Portrait phones first, then the rest of portrait, then landscape. Three files so the shards share the runtime. */
export const MATRIX_EARLY: MatrixSize[] = VIEWPORTS.filter((size) => size.orientation === 'portrait').slice(0, 7)
export const MATRIX_MID: MatrixSize[] = [
  ...VIEWPORTS.filter((size) => size.orientation === 'portrait').slice(7),
  ...VIEWPORTS.filter((size) => size.orientation === 'landscape').slice(0, 3),
]
export const MATRIX_LATE: MatrixSize[] = VIEWPORTS.filter((size) => size.orientation === 'landscape').slice(3)

function sizeKey(size: MatrixSize): string {
  return `${size.orientation}:${size.width}x${size.height}`
}

const covered = new Set([...MATRIX_EARLY, ...MATRIX_MID, ...MATRIX_LATE].map(sizeKey))
const expected = new Set(VIEWPORTS.map(sizeKey))
if (covered.size !== expected.size || [...expected].some((key) => !covered.has(key))) {
  throw new Error(`Layout matrix split covers ${covered.size} of ${expected.size} viewports`)
}

export async function runLayoutMatrix(page: Page, sizes: readonly MatrixSize[]): Promise<void> {
    const rows: Row[] = []
    let wantBar = false
    await page.route('**/version.json', (route) => {
      if (!wantBar) return route.continue()
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ version: '9.9.9' }),
      })
    })
    await page.goto('./')
    let clockReady = false

    const push = (game: string, phase: string, viewport: string, bar: 'on' | 'off', seen: boolean, failures: string[], why: string) => {
      if (!seen) {
        rows.push({ game, phase, viewport, bar, result: 'not reached', failure: why })
        return
      }
      rows.push({
        game,
        phase,
        viewport,
        bar,
        result: failures.length ? 'fail' : 'pass',
        failure: failures.slice(0, 3).join('; '),
      })
    }

    for (const size of sizes) {
      let bidOffShape = ''
      for (const barOn of [false, true]) {
        const viewport = `${size.width}x${size.height}`
        const bar: 'on' | 'off' = barOn ? 'on' : 'off'
        console.log(`matrix ${viewport} bar ${bar}`)
        await page.setViewportSize({ width: size.width, height: size.height })
        wantBar = barOn

        const visit = async (
          fixture: string,
          opts?: { freeze?: boolean; overlay?: boolean; cards?: number; reduceMotion?: boolean; settleMs?: number },
        ) => {
          // Pause before the table mounts. The scoop starts at holdMs (280) and
          // the reveal leaves at 620. A pause after openSeeded lets those fire
          // during the click, and runFor stays paused only if time was already stopped.
          if (opts?.reduceMotion) await page.emulateMedia({ reducedMotion: 'reduce' })
          if (opts?.freeze) {
            if (!clockReady) {
              await page.clock.install()
              clockReady = true
            }
            await page.clock.pauseAt(Date.now())
          } else if (clockReady) {
            await page.clock.resume()
          }
          await openSeeded(page, FIXTURES[fixture])
          try {
            await page.evaluate(() => document.fonts.ready)
            const sheets: Record<string, string> = {
              euchreRound1Order: '.euchre-trump',
              euchreRound1Pickup: '.euchre-trump',
              euchreDealerDiscard: '.euchre-trump',
              euchreRound2Name: '.euchre-trump',
              euchreRound2Stick: '.euchre-trump',
              euchreLoner: '[aria-label="Loner choice"]',
              euchreHandResult: '.overlay__card',
              heartsPass: '.pass-stage',
              heartsHandRecap: '.overlay__card',
              spadesBid: '.spades-bid',
              spadesHandRecap: '.overlay__card',
            }
            const sheet = sheets[fixture]
            if (sheet) await page.locator(sheet).first().waitFor({ state: 'visible', timeout: 8000 }).catch(() => undefined)
            if (fixture === 'heartsYouLead') {
              await page
                .locator('.your-turn-banner, .status-bar--your-turn')
                .first()
                .waitFor({ state: 'visible', timeout: 8000 })
                .catch(() => undefined)
            }
            if (opts?.freeze && opts.settleMs) {
              // Stay under the 280ms scoop. Hearts flights take longer than that
              // at instant speed, so that visit lands them with reduced motion.
              await page.clock.runFor(opts.settleMs)
            }
            if (opts?.cards) {
              // Trick faces stay opacity 0 until the flight lands. A paused clock
              // never finishes that flight, so the wait has to see a settled card.
              if (!opts.freeze && clockReady) await page.clock.resume()
              await page
                .waitForFunction(
                  (n) => {
                    const shown = (el: Element) => {
                      const st = getComputedStyle(el)
                      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false
                      if (el.classList.contains('trick__play--hidden')) return false
                      const r = el.getBoundingClientRect()
                      return r.width > 1 && r.height > 1
                    }
                    const flying = document.querySelector('.card-flight')
                    return !flying && [...document.querySelectorAll('[data-trick-card]')].filter(shown).length >= n
                  },
                  opts.cards,
                  { timeout: 8000 },
                )
                .catch(() => undefined)
            }
            if (barOn) {
              await page.locator('#table-notice .pwa-tip--update').waitFor({ state: 'visible', timeout: 8000 }).catch(() => undefined)
            }
            if (opts?.overlay) {
              const card = page.locator('.overlay__card').first()
              await card.waitFor({ state: 'visible', timeout: 4000 }).catch(() => undefined)
              // The sheet scales in. Measure it after that, or Last trick is under 44px.
              await card
                .evaluate(async (el) => {
                  const pending = el
                    .getAnimations({ subtree: true })
                    .filter((anim) => anim.effect?.getTiming().iterations !== Infinity)
                    .map((anim) => anim.finished)
                  await Promise.all(pending)
                })
                .catch(() => undefined)
            }
            return await sample(page)
          } finally {
            if (opts?.freeze) await page.clock.resume()
            if (opts?.reduceMotion) await page.emulateMedia({ reducedMotion: 'no-preference' })
          }
        }

        const noteBar = (shot: Awaited<ReturnType<typeof sample>>) => {
          const failures = [...shot.failures]
          if (barOn && !shot.bar) failures.unshift('update bar missing')
          if (!barOn && shot.bar) failures.unshift('update bar showed while off')
          return failures
        }

        const order = await visit('euchreRound1Order')
        const orderFail = noteBar(order)
        push('euchre', 'first frame', viewport, bar, true, orderFail, 'table did not open')
        push('euchre', 'order', viewport, bar, order.order, orderFail, 'order sheet was not on the first frame')

        const pickup = await visit('euchreRound1Pickup')
        push('euchre', 'pickup', viewport, bar, pickup.pickup || pickup.order, noteBar(pickup), 'pickup sheet was not shown')

        const discard = await visit('euchreDealerDiscard')
        push('euchre', 'discard', viewport, bar, discard.discard, noteBar(discard), 'discard sheet was not shown')

        const euchreLead = await visit('euchreYouLead')
        push('euchre', 'you lead', viewport, bar, euchreLead.youLead, noteBar(euchreLead), 'you lead was not shown')
        const euchreT1 = await visit('euchreTrick1', { cards: 1 })
        push('euchre', 'trick 1', viewport, bar, euchreT1.cards === 1, noteBar(euchreT1), 'trick did not show 1 card')
        const euchreT2 = await visit('euchreTrick2', { cards: 2 })
        push('euchre', 'trick 2', viewport, bar, euchreT2.cards === 2, noteBar(euchreT2), 'trick did not show 2 cards')
        const euchreT3 = await visit('euchreTrick3', { cards: 3 })
        push('euchre', 'trick 3', viewport, bar, euchreT3.cards === 3, noteBar(euchreT3), 'trick did not show 3 cards')
        const euchreEnd = await visit('euchreTrickEnd', { freeze: true, cards: 4 })
        push('euchre', 'trick end', viewport, bar, euchreEnd.cards >= 4, noteBar(euchreEnd), 'completed trick was not shown')

        const name = await visit('euchreRound2Name')
        push('euchre', 'name trump', viewport, bar, name.name, noteBar(name), 'suit grid was not shown')
        const stuck = await visit('euchreRound2Stick')
        push('euchre', 'stuck', viewport, bar, stuck.stuck || stuck.name, noteBar(stuck), 'stuck dealer sheet was not shown')
        const loner = await visit('euchreLoner')
        push('euchre', 'loner', viewport, bar, loner.loner, noteBar(loner), 'loner sheet was not shown')
        const recap = await visit('euchreHandResult', { overlay: true })
        push('euchre', 'hand recap', viewport, bar, recap.handRecap, noteBar(recap), 'hand result overlay was not shown')

        const hearts = await visit('heartsPass')
        push('hearts', 'pass', viewport, bar, hearts.pass, noteBar(hearts), 'pass sheet was not shown')
        const heartsLead = await visit('heartsYouLead')
        push('hearts', 'you lead', viewport, bar, heartsLead.youLead, noteBar(heartsLead), 'your turn with an empty trick was not shown')
        const heartsT1 = await visit('heartsTrick1', { cards: 1 })
        push('hearts', 'trick 1', viewport, bar, heartsT1.cards === 1, noteBar(heartsT1), 'trick did not show 1 card')
        const heartsT2 = await visit('heartsTrick2', { cards: 2 })
        push('hearts', 'trick 2', viewport, bar, heartsT2.cards === 2, noteBar(heartsT2), 'trick did not show 2 cards')
        const heartsT3 = await visit('heartsTrick3', { cards: 3 })
        push('hearts', 'trick 3', viewport, bar, heartsT3.cards === 3, noteBar(heartsT3), 'trick did not show 3 cards')
        const heartsEnd = await visit('heartsTrickEnd', { freeze: true, cards: 4, reduceMotion: true, settleMs: 40 })
        push('hearts', 'trick end', viewport, bar, heartsEnd.cards >= 4, noteBar(heartsEnd), 'completed trick was not shown')
        const heartsRecap = await visit('heartsHandRecap', { overlay: true })
        push('hearts', 'hand recap', viewport, bar, heartsRecap.handRecap, noteBar(heartsRecap), 'hand result overlay was not shown')

        const spades = await visit('spadesBid')
        const spadesFail = noteBar(spades)
        if (!barOn) bidOffShape = spades.bidShape
        else if (bidOffShape && spades.bidShape && bidOffShape !== spades.bidShape) {
          spadesFail.unshift('bid layout differs from bar off')
        }
        push('spades', 'bid', viewport, bar, spades.spadesBid, spadesFail, 'bid sheet was not shown')
        const spadesT1 = await visit('spadesTrick1', { cards: 1 })
        push('spades', 'trick 1', viewport, bar, spadesT1.cards === 1, noteBar(spadesT1), `trick did not show 1 card, saw ${spadesT1.cards}`)
        const spadesT2 = await visit('spadesTrick2', { cards: 2 })
        push('spades', 'trick 2', viewport, bar, spadesT2.cards === 2, noteBar(spadesT2), 'trick did not show 2 cards')
        const spadesT3 = await visit('spadesTrick3', { cards: 3 })
        push('spades', 'trick 3', viewport, bar, spadesT3.cards === 3, noteBar(spadesT3), 'trick did not show 3 cards')
        const spadesEnd = await visit('spadesTrickEnd', { freeze: true, cards: 4 })
        push('spades', 'trick end', viewport, bar, spadesEnd.cards >= 4, noteBar(spadesEnd), `completed trick was not shown, saw ${spadesEnd.cards}`)
        const spadesRecap = await visit('spadesHandRecap', { overlay: true })
        push('spades', 'hand recap', viewport, bar, spadesRecap.handRecap, noteBar(spadesRecap), 'hand result overlay was not shown')

        writeSummary(rows)
      }
    }

    writeSummary(rows)
    const failed = rows.filter((row) => row.result === 'fail')
    const missed = rows.filter((row) => row.result === 'not reached')
    const offenders = [...failed, ...missed]
      .slice(0, 20)
      .map((row) => `${row.game} ${row.phase} ${row.viewport} bar ${row.bar} ${row.result}: ${row.failure}`)
    for (const row of [...failed, ...missed]) {
      console.log(`matrix ${row.result} ${row.game} ${row.phase} ${row.viewport} bar ${row.bar}: ${row.failure}`)
    }
    expect(
      failed.length + missed.length,
      `${failed.length} failed and ${missed.length} not reached. First cells: ${offenders.join('; ')}`,
    ).toBe(0)
}
