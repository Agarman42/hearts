import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

type Seeded = { game: 'hearts' | 'spades' | 'euchre'; state: unknown }
const FIXTURES = JSON.parse(
  readFileSync(join(process.cwd(), 'e2e', 'fixtures', 'phone-states.json'), 'utf8'),
) as Record<string, Seeded>

const SIZES = [
  { width: 375, height: 560 },
  { width: 375, height: 667 },
  { width: 390, height: 664 },
  { width: 430, height: 740 },
]

type Anchor = { seat: string; x: number; y: number }
type Sample = {
  cx: number
  cy: number
  w: number
  h: number
  cards: number
  handH: number
  anchors: Anchor[]
  southH?: number
  northH?: number
  stripH?: number
  centerH?: number
  trickH?: number
  topH?: number
  centerY?: number
}

function saveFor(seed: Seeded) {
  return { version: 2, gameId: seed.game, savedAt: Date.now(), state: seed.state }
}

async function openSeeded(page: Page, seed: Seeded) {
  await page.addInitScript(
    ([game, save]) => {
      if (sessionStorage.getItem('cp_seeded')) return
      sessionStorage.setItem('cp_seeded', '1')
      localStorage.clear()
      for (const g of ['hearts', 'spades', 'euchre']) localStorage.setItem(`cardtable.coach.${g}.v1`, '1')
      localStorage.setItem('cardtable.coach.passAndPlay.v1', '1')
      localStorage.setItem(
        'cardtable.prefs.hearts.v3',
        JSON.stringify({ gameSpeed: 'instant', soundEnabled: false, hapticsEnabled: false }),
      )
      localStorage.setItem(`cardtable.game.${game}.v2`, JSON.stringify(save))
    },
    [seed.game, saveFor(seed)] as const,
  )
  await page.goto('./')
  await page.locator(`.home__game-tile--${seed.game}`).first().click()
}

async function shown(locator: ReturnType<Page['locator']>) {
  if ((await locator.count()) === 0) return false
  return locator.first().isVisible().catch(() => false)
}

/** Bid, pass, and play until the hand-result sheet. The computer plays its seats. */
async function playHand(page: Page, framesDir: string | null) {
  await page.evaluate(() => {
    const w = window as unknown as { __trickSamples?: Sample[]; __trickRaf?: number }
    w.__trickSamples = []
    const tick = () => {
      const felt = document.querySelector('[data-trick-felt]')
      const screen = document.querySelector('.table-screen')
      const bidding =
        screen?.classList.contains('table-screen--euchre-bid') ||
        screen?.classList.contains('table-screen--bidding') ||
        screen?.classList.contains('table-screen--passing')
      if (felt && !bidding) {
        const r = felt.getBoundingClientRect()
        const hand = document.querySelector('.table-hand')
        const anchors = [...document.querySelectorAll('[data-trick-anchor]')].map((el) => {
          const b = el.getBoundingClientRect()
          return {
            seat: el.getAttribute('data-trick-anchor') ?? '',
            x: Math.round((b.x + b.width / 2) * 10) / 10,
            y: Math.round((b.y + b.height / 2) * 10) / 10,
          }
        })
        const boxH = (sel: string) => {
          const el = document.querySelector(sel)
          return el ? Math.round(el.getBoundingClientRect().height * 10) / 10 : 0
        }
        w.__trickSamples!.push({
          cx: Math.round((r.x + r.width / 2) * 10) / 10,
          cy: Math.round((r.y + r.height / 2) * 10) / 10,
          w: Math.round(r.width * 10) / 10,
          h: Math.round(r.height * 10) / 10,
          cards: document.querySelectorAll('[data-trick-card]').length,
          handH: hand ? Math.round(hand.getBoundingClientRect().height * 10) / 10 : 0,
          anchors,
          southH: boxH('.table-grid__south'),
          northH: boxH('.table-grid__north'),
          stripH: boxH('.match-strip'),
          centerH: boxH('.table-grid__center'),
          trickH: boxH('.trick'),
          topH: boxH('.table-top'),
          centerY: (() => {
            const el = document.querySelector('.table-grid__center')
            return el ? Math.round(el.getBoundingClientRect().top * 10) / 10 : 0
          })(),
        })
      }
      w.__trickRaf = requestAnimationFrame(tick)
    }
    w.__trickRaf = requestAnimationFrame(tick)
  })

  const deadline = Date.now() + 90_000
  let shots = 0
  let lastCards = -1
  while (Date.now() < deadline) {
    if (await shown(page.getByRole('button', { name: 'Next hand', exact: true }))) break
    const playable = page.locator(
      '.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to play"]',
    )
    const discard = page.locator(
      '.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to discard"]',
    )
    const passCard = page.locator(
      '.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to select"]',
    )
    const skip = page.getByRole('button', { name: 'Skip tips' })
    const cont = page.getByRole('button', { name: /^(Continue|Ready to play)$/ })
    const partner = page.getByRole('button', { name: 'With partner', exact: true })
    const suit = page.getByRole('button', { name: /Name \w+ trump/ })
    const order = page.getByRole('button', { name: /^(Order up|Pick up|Pass)$/ })
    const passDir = page.getByRole('button', { name: /^Pass (Left|Right|Across)$/ })
    const addCards = page.getByRole('button', { name: 'Add to hand', exact: true })
    const lock = page.getByRole('button', { name: /^Lock in/ })
    const pick = page.locator('.spades-bid__pick').first()
    if (await shown(skip)) await skip.click()
    else if (await shown(addCards)) await addCards.click()
    else if ((await playable.count()) > 0) {
      await playable.first().focus()
      await page.keyboard.press('Enter')
    } else if ((await discard.count()) > 0) {
      await discard.first().focus()
      await page.keyboard.press('Enter')
    } else if ((await passCard.count()) > 0 && (await shown(passDir)) && (await passDir.first().isEnabled())) {
      await passDir.first().click()
    } else if ((await passCard.count()) > 0) {
      await passCard.first().focus()
      await page.keyboard.press('Enter')
    } else if (await shown(cont)) await cont.first().click({ timeout: 1_500 }).catch(() => undefined)
    else if (await shown(partner)) await partner.click()
    else if (await shown(suit)) await suit.first().click()
    else if (await shown(order)) await order.first().click()
    else if (await shown(lock)) {
      if (await lock.first().isEnabled()) await lock.first().click()
      else if (await shown(pick)) await pick.click()
    }
    if (framesDir) {
      const cards = await page.locator('[data-trick-card]').count()
      if (cards !== lastCards) {
        lastCards = cards
        mkdirSync(framesDir, { recursive: true })
        await page.screenshot({ path: join(framesDir, `f${String(shots).padStart(2, '0')}-cards${cards}.png`) })
        shots += 1
      }
    }
    await page.waitForTimeout(40)
  }
  if (!(await shown(page.getByRole('button', { name: 'Next hand', exact: true })))) {
    throw new Error('hand did not finish')
  }
}

function report(samples: Sample[]) {
  const play = samples.filter((s) => s.cards > 0)
  const window = play.length ? samples.slice(samples.indexOf(play[0])) : []
  const base = window[0]
  let maxFelt = 0
  let maxAnchor = 0
  let worst = base
  const handHs = new Set<number>()
  for (const s of window) {
    handHs.add(s.handH)
    const d = Math.hypot(s.cx - base.cx, s.cy - base.cy)
    if (d > maxFelt) {
      maxFelt = d
      worst = s
    }
    for (const a of s.anchors) {
      const b = base.anchors.find((x) => x.seat === a.seat)
      if (!b) continue
      maxAnchor = Math.max(maxAnchor, Math.hypot(a.x - b.x, a.y - b.y))
    }
  }
  return {
    frames: samples.length,
    playFrames: window.length,
    felt: base ? { x: base.cx, y: base.cy, w: base.w, h: base.h } : null,
    maxFeltMove: Math.round(maxFelt * 10) / 10,
    maxAnchorMove: Math.round(maxAnchor * 10) / 10,
    worstFelt: worst
      ? {
          x: worst.cx,
          y: worst.cy,
          cards: worst.cards,
          handH: worst.handH,
          southH: worst.southH,
          centerY: worst.centerY,
          topH: worst.topH,
        }
      : null,
    top: heights(window, 'topH'),
    centerY: heights(window, 'centerY'),
    handHeights: [...handHs].sort((a, b) => a - b),
    south: heights(window, 'southH'),
    north: heights(window, 'northH'),
    strip: heights(window, 'stripH'),
    center: heights(window, 'centerH'),
    trick: heights(window, 'trickH'),
  }
}

function heights(
  rows: Sample[],
  key: 'southH' | 'northH' | 'stripH' | 'centerH' | 'trickH' | 'topH' | 'centerY',
) {
  const vals = [...new Set(rows.map((s) => s[key] ?? 0))].sort((a, b) => a - b)
  return vals
}

for (const game of ['euchre', 'spades', 'hearts'] as const) {
  const seed = game === 'euchre' ? 'euchreRound1Order' : game === 'spades' ? 'spadesBid' : 'heartsPass'
  for (const size of SIZES) {
    test(`${game} trick stays put at ${size.width}x${size.height}`, async ({ page }) => {
      test.setTimeout(120_000)
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES[seed])
      const frames =
        game === 'euchre' && size.width === 375 && size.height === 667
          ? '/tmp/cp105-frames/before'
          : null
      await playHand(page, frames)
      const samples = await page.evaluate(
        () => (window as unknown as { __trickSamples: Sample[] }).__trickSamples,
      )
      const summary = report(samples)
      console.log(`${game} ${size.width}x${size.height} ${JSON.stringify(summary)}`)
      expect(summary.playFrames, 'saw a trick').toBeGreaterThan(10)
      expect(summary.maxFeltMove, 'trick center stays within 2px').toBeLessThanOrEqual(2)
      expect(summary.maxAnchorMove, 'landing spots stay within 2px').toBeLessThanOrEqual(2)
    })
  }
}
