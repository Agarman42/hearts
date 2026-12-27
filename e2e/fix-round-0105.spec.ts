import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

type Seeded = { game: 'hearts' | 'spades' | 'euchre'; state: unknown }
const FIXTURES = JSON.parse(
  readFileSync(join(process.cwd(), 'e2e', 'fixtures', 'phone-states.json'), 'utf8'),
) as Record<string, Seeded>

const PHONES = [
  { width: 375, height: 560 },
  { width: 375, height: 667 },
  { width: 390, height: 664 },
  { width: 430, height: 740 },
]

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

function shotDir() {
  const which = process.env.FIX_ROUND_SHOTS
  if (which !== 'before' && which !== 'after') return null
  const dir = join(process.cwd(), 'docs', 'releases', '0.3.105', 'fix-round', which)
  mkdirSync(dir, { recursive: true })
  return dir
}

async function act(page: Page, skipPlay = false) {
  const playable = page.locator('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to play"]')
  const discard = page.locator('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to discard"]')
  const passCard = page.locator('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to select"]')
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
  else if (!skipPlay && (await playable.count()) > 0) {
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
  else if (await shown(partner)) await partner.click({ timeout: 1_500 }).catch(() => undefined)
  else if (await shown(suit)) await suit.first().click({ timeout: 1_500 }).catch(() => undefined)
  else if (await shown(order)) await order.first().click({ timeout: 1_500 }).catch(() => undefined)
  else if (await shown(lock)) {
    if (await lock.first().isEnabled()) await lock.first().click()
    else if (await shown(pick)) await pick.click()
  }
}

type RankSample = { n: number; face: number; clearance: number; rankBottom: number; rankTop: number; rankLeft: number; rankRight: number }
type SeatHit = { id: string; seat: string; overlap: number }

async function measureHand(page: Page) {
  return page.evaluate(() => {
    const vpH = window.innerHeight
    const vpW = window.innerWidth
    const you = document.querySelector('.table-you .spades-hud')?.getBoundingClientRect()
    const yourTurn = Boolean(document.querySelector('.hand--your-turn'))
    const slots = [...document.querySelectorAll('.table-hand .hand__slot')]
    const ranks: RankSample[] = []
    if (you && yourTurn) {
      for (const slot of slots) {
        const rank = slot.querySelector('.card__corner--tl .card__rank')?.getBoundingClientRect()
        if (!rank || rank.height < 1) continue
        ranks.push({
          n: slots.length,
          face: (slot as HTMLElement).offsetHeight,
          clearance: Math.round((rank.top - you.bottom) * 10) / 10,
          rankBottom: Math.round(rank.bottom * 10) / 10,
          rankTop: Math.round(rank.top * 10) / 10,
          rankLeft: Math.round(rank.left * 10) / 10,
          rankRight: Math.round(rank.right * 10) / 10,
        })
      }
    }
    const hits: SeatHit[] = []
    const trick = document.querySelector('.trick')
    const collecting = Boolean(trick?.classList.contains('trick--collect'))
    if (!collecting) {
      const seats = ['north', 'west', 'east'].map((name) => ({
        name,
        box: document.querySelector(`.seat--${name}`)?.getBoundingClientRect() ?? null,
      }))
      for (const card of document.querySelectorAll('[data-trick-card]')) {
        const rank = card.querySelector('.card__corner--tl .card__rank')?.getBoundingClientRect()
        if (!rank || rank.width < 1) continue
        for (const seat of seats) {
          if (!seat.box || seat.box.width < 1) continue
          const x = Math.min(rank.right, seat.box.right) - Math.max(rank.left, seat.box.left)
          const y = Math.min(rank.bottom, seat.box.bottom) - Math.max(rank.top, seat.box.top)
          if (x > 1 && y > 1) {
            hits.push({
              id: card.getAttribute('data-trick-card') ?? '',
              seat: seat.name,
              overlap: Math.round(Math.min(x, y) * 10) / 10,
            })
          }
        }
      }
    }
    return { ranks, hits, vpH, vpW, cards: document.querySelectorAll('[data-trick-card]').length }
  })
}

test.describe('euchre play ranks stay under the YOU bar', () => {
  for (const size of PHONES) {
    test(`ranks and north card at ${size.width}x${size.height}`, async ({ page }) => {
      test.setTimeout(150_000)
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES.euchreRound1Order)
      const byCount = new Map<number, RankSample[]>()
      const seatHits: SeatHit[] = []
      let stableKey = ''
      let stableHits: SeatHit[] = []
      const dir = shotDir()
      const deadline = Date.now() + 110_000
      const playable = page.locator('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to play"]')
      while (Date.now() < deadline) {
        if (await shown(page.getByRole('button', { name: 'Next hand', exact: true }))) break
        const sample = await measureHand(page)
        const key = JSON.stringify(sample.hits.map((h) => `${h.id}:${h.seat}`).sort())
        if (sample.cards > 0 && key === stableKey) seatHits.push(...stableHits)
        stableKey = key
        stableHits = sample.hits
        if ((await playable.count()) > 0) {
          const live = await measureHand(page)
          if (live.ranks.length === 0) {
            await page.waitForTimeout(40)
            continue
          }
          const n = live.ranks[0].n
          if (n >= 1 && n <= 5 && !byCount.has(n)) {
            byCount.set(n, live.ranks)
            if (dir && (n === 5 || n === 2)) {
              await page.screenshot({
                path: join(dir, `euchre-follow-${n}-${size.width}x${size.height}.png`),
              })
            }
          }
          await playable.first().focus()
          await page.keyboard.press('Enter')
        } else {
          await act(page, true)
        }
        await page.waitForTimeout(40)
      }
      const missing = [5, 4, 3, 2, 1].filter((n) => !byCount.has(n))
      const worst = [...byCount.entries()].map(([n, rows]) => ({
        n,
        clearance: Math.min(...rows.map((r) => r.clearance)),
        face: Math.min(...rows.map((r) => r.face)),
        rankBottom: Math.max(...rows.map((r) => r.rankBottom)),
        offSide: rows.some((r) => r.rankLeft < -1 || r.rankRight > size.width + 1),
      }))
      console.log(`ranks ${size.width}x${size.height} ${JSON.stringify(worst)} seats ${JSON.stringify(seatHits.slice(0, 8))}`)
      expect(missing, 'saw a turn at every hand size').toEqual([])
      for (const row of worst) {
        expect(row.clearance, `${row.n} cards: rank top vs YOU bar bottom`).toBeGreaterThanOrEqual(-1)
        expect(row.rankBottom, `${row.n} cards: rank stays in the viewport`).toBeLessThanOrEqual(size.height)
        expect(row.face, `${row.n} cards: face`).toBeGreaterThanOrEqual(size.height <= 600 ? 72 : 108)
        expect(row.offSide, `${row.n} cards: rank stays inside the width`).toBe(false)
      }
      expect(seatHits, 'played rank covered by a seat').toEqual([])
    })
  }
})

test.describe('undo and your turn have their own slots', () => {
  for (const game of ['hearts', 'spades'] as const) {
    for (const size of PHONES) {
      test(`${game} at ${size.width}x${size.height}`, async ({ page }) => {
        test.setTimeout(150_000)
        await page.setViewportSize(size)
        await openSeeded(page, game === 'hearts' ? FIXTURES.heartsPass : FIXTURES.spadesBid)
        const deadline = Date.now() + 110_000
        let both = false
        while (Date.now() < deadline) {
          if (await shown(page.getByRole('button', { name: 'Next hand', exact: true }))) break
          const undo = page.locator('.undo-play-btn')
          const banner = page.locator('.your-turn-banner')
          if ((await undo.count()) > 0 && (await banner.count()) > 0 && (await undo.first().isVisible()) && (await banner.first().isVisible())) {
            both = true
            const dir = shotDir()
            if (game === 'hearts' && dir) {
              await page.screenshot({
                path: join(dir, `hearts-undo-${size.width}x${size.height}.png`),
              })
            }
            break
          }
          await act(page)
          await page.waitForTimeout(40)
        }
        expect(both, 'undo and your turn both showing').toBe(true)
        const boxes = await page.evaluate(() => {
          const undo = document.querySelector('.undo-play-btn')!.getBoundingClientRect()
          const banner = document.querySelector('.your-turn-banner')!.getBoundingClientRect()
          const x = Math.min(undo.right, banner.right) - Math.max(undo.left, banner.left)
          const y = Math.min(undo.bottom, banner.bottom) - Math.max(undo.top, banner.top)
          const cx = undo.left + undo.width / 2
          const cy = undo.top + undo.height / 2
          const hit = document.elementFromPoint(cx, cy)
          const btn = document.querySelector('.undo-play-btn')
          return {
            overlapX: Math.round(x * 10) / 10,
            overlapY: Math.round(y * 10) / 10,
            hitsUndo: Boolean(hit && btn && (hit === btn || btn.contains(hit))),
            hit: hit ? `${hit.tagName}.${hit.className}` : 'none',
          }
        })
        console.log(`${game} ${size.width}x${size.height} ${JSON.stringify(boxes)}`)
        expect(boxes.overlapX > 1 && boxes.overlapY > 1, 'undo and your turn intersect').toBe(false)
        expect(boxes.hitsUndo, 'undo center hits the undo button').toBe(true)
      })
    }
  }
})

const DESKTOP_IDS = ['K♣', 'Q♣']

test('desktop euchre trick matches 0.3.104', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 1280, height: 800 })
  await openSeeded(page, FIXTURES.euchreRound1Order)
  const deadline = Date.now() + 50_000
  let boxes: { id: string; seat: string; x: number; y: number; w: number; h: number }[] = []
  while (Date.now() < deadline) {
    const partner = page.getByRole('button', { name: 'With partner', exact: true })
    const suit = page.getByRole('button', { name: /Name \w+ trump/ })
    const order = page.getByRole('button', { name: /^(Order up|Pick up|Pass)$/ })
    const cont = page.getByRole('button', { name: /^(Continue|Ready to play)$/ })
    if (await shown(partner)) await partner.click({ timeout: 1_500 }).catch(() => undefined)
    else if (await shown(order)) await order.first().click({ timeout: 1_500 }).catch(() => undefined)
    else if (await shown(suit)) await suit.first().click({ timeout: 1_500 }).catch(() => undefined)
    else if (await shown(cont)) await cont.first().click({ timeout: 1_500 }).catch(() => undefined)
    boxes = await page.evaluate(() => {
      const trick = document.querySelector('.trick')
      if (!trick || trick.classList.contains('trick--collect')) return []
      return [...document.querySelectorAll('[data-trick-card]')].map((el) => {
        const r = el.getBoundingClientRect()
        return {
          id: el.getAttribute('data-trick-card') ?? '',
          seat: el.getAttribute('data-trick-seat') ?? '',
          x: Math.round(r.x * 10) / 10,
          y: Math.round(r.y * 10) / 10,
          w: Math.round(r.width * 10) / 10,
          h: Math.round(r.height * 10) / 10,
        }
      })
    })
    if (boxes.length >= 2) break
    const playable = page.locator('.hand--your-turn .hand__hit:not([disabled])')
    if (await playable.count()) {
      await playable.first().focus()
      await page.keyboard.press('Enter')
    }
    await page.waitForTimeout(40)
  }
  console.log(`desktop ${JSON.stringify(boxes)}`)
  expect(boxes.map((b) => b.id).sort()).toEqual([...DESKTOP_IDS].sort())
  const overlap = await page.evaluate(() => {
    const hit = (a: DOMRect, b: DOMRect) => {
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      return x > 1 && y > 1
    }
    const felt = document.querySelector('.trick__felt')?.getBoundingClientRect()
    const you = document.querySelector('.table-you .spades-hud')?.getBoundingClientRect()
    const cards = [...document.querySelectorAll('[data-trick-card]')].map((el) => el.getBoundingClientRect())
    return {
      felt: Boolean(felt && felt.width > 1),
      offFelt: felt ? cards.filter((card) => !hit(card, felt)).length : cards.length,
      onYou: you ? cards.filter((card) => hit(card, you)).length : 0,
    }
  })
  expect(overlap.felt, 'felt is on screen').toBe(true)
  expect(overlap.offFelt, 'a trick card misses the felt').toBe(0)
  expect(overlap.onYou, 'a trick card covers the You bar').toBe(0)
})

test.describe('update notice stays off the hand', () => {
  test.use({ serviceWorkers: 'block' })

  for (const size of [
    { width: 375, height: 667 },
    { width: 375, height: 560 },
  ]) {
    test(`notice at ${size.width}x${size.height}`, async ({ page }) => {
      test.setTimeout(90_000)
      await page.route('**/version.json', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ version: '9.9.9' }),
        }),
      )
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES.euchreRound1Order)
      const reload = page.getByRole('button', { name: 'Reload now' })
      await expect(reload).toBeVisible()
      const deadline = Date.now() + 40_000
      let leading = false
      while (Date.now() < deadline) {
        const ready = await page.evaluate(() => {
          const hits = document.querySelectorAll('.hand--your-turn .hand__hit:not([disabled])')
          return hits.length >= 5 && document.querySelectorAll('[data-trick-card]').length === 0
        })
        if (ready) {
          leading = true
          break
        }
        const cont = page.getByRole('button', { name: /^(Continue|Ready to play)$/ })
        const partner = page.getByRole('button', { name: 'With partner', exact: true })
        const suit = page.getByRole('button', { name: /Name \w+ trump/ })
        const order = page.getByRole('button', { name: /^(Order up|Pick up|Pass)$/ })
        if (await shown(partner)) await partner.click({ timeout: 1_500 }).catch(() => undefined)
        else if (await shown(order)) await order.first().click({ timeout: 1_500 }).catch(() => undefined)
        else if (await shown(suit)) await suit.first().click({ timeout: 1_500 }).catch(() => undefined)
        else if (await shown(cont)) await cont.first().click({ timeout: 1_500 }).catch(() => undefined)
        await page.waitForTimeout(40)
      }
      expect(leading, 'reached a 5 card lead with the notice up').toBe(true)
      const dir = shotDir()
      if (dir) {
        await page.screenshot({
          path: join(dir, `euchre-update-${size.width}x${size.height}.png`),
        })
      }
      const geom = await page.evaluate(() => {
        const notice = document.querySelector('.pwa-tip--update')!.getBoundingClientRect()
        const targets = [
          ...document.querySelectorAll('.table-hand .hand__slot'),
          ...document.querySelectorAll('.table-you .spades-hud'),
        ]
        let overlap = 0
        for (const el of targets) {
          const b = el.getBoundingClientRect()
          const x = Math.min(notice.right, b.right) - Math.max(notice.left, b.left)
          const y = Math.min(notice.bottom, b.bottom) - Math.max(notice.top, b.top)
          if (x > 1 && y > 1) overlap = Math.max(overlap, Math.round(Math.min(x, y)))
        }
        const btn = document.querySelector('.pwa-tip--update .pwa-tip__install') as HTMLElement
        const r = btn.getBoundingClientRect()
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
        return {
          overlap,
          noticeH: Math.round(notice.height),
          hitsReload: Boolean(hit && (hit === btn || btn.contains(hit))),
        }
      })
      console.log(`notice ${size.width}x${size.height} ${JSON.stringify(geom)}`)
      expect(geom.overlap, 'notice covers the hand or the YOU bar').toBe(0)
      expect(geom.hitsReload, 'Reload now is tappable').toBe(true)
    })
  }
})
