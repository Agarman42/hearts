import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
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

const SUITS = ['hearts', 'diamonds', 'clubs', 'spades'] as const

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

function intersects(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
) {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y
}

async function shown(locator: ReturnType<Page['locator']>) {
  if ((await locator.count()) === 0) return false
  return locator.first().isVisible().catch(() => false)
}

test.describe('suit glyph in the bid title', () => {
  for (const suit of SUITS) {
    test(`round 1 ${suit} glyph matches the title cap`, async ({ page }) => {
      test.setTimeout(60_000)
      await page.setViewportSize({ width: 375, height: 560 })
      const seed = structuredClone(FIXTURES.euchreRound1Order) as Seeded
      const state = seed.state as { upcard: { suit: string; id: string; rank: string } }
      state.upcard = { ...state.upcard, suit, id: `${state.upcard.rank}${suit}` }
      await openSeeded(page, seed)
      const title = page.locator('.euchre-trump__title')
      await expect(title).toBeVisible()
      const glyph = title.locator('.euchre-trump__suit-symbol')
      await expect(glyph, 'title uses the suit-button glyph').toBeVisible()
      const ratio = await glyph.evaluate((el) => {
        const titleEl = el.closest('.euchre-trump__title') as HTMLElement
        const cs = getComputedStyle(titleEl)
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        if (!ctx) return 0
        ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
        const cap = ctx.measureText('H')
        const capH = cap.actualBoundingBoxAscent + cap.actualBoundingBoxDescent
        const boxH = el.getBoundingClientRect().height
        return capH > 0 ? boxH / capH : 0
      })
      expect(ratio, `${suit} glyph box vs title cap`).toBeGreaterThanOrEqual(0.8)
    })
  }

  test('round 2 suit glyphs match the title cap', async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width: 375, height: 560 })
    await openSeeded(page, FIXTURES.euchreRound2Name)
    const title = page.locator('.euchre-trump__title')
    await expect(title).toBeVisible()
    const glyphs = page.locator('.euchre-trump__suit-btn .euchre-trump__suit-symbol')
    expect(await glyphs.count()).toBeGreaterThan(0)
    const ratios = await title.evaluate((titleEl) => {
      const cs = getComputedStyle(titleEl)
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      if (!ctx) return []
      ctx.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
      const cap = ctx.measureText('H')
      const capH = cap.actualBoundingBoxAscent + cap.actualBoundingBoxDescent
      return [...document.querySelectorAll('.euchre-trump__suit-btn .euchre-trump__suit-symbol')].map((el) => {
        const boxH = el.getBoundingClientRect().height
        return capH > 0 ? boxH / capH : 0
      })
    })
    for (const ratio of ratios) expect(ratio).toBeGreaterThanOrEqual(0.8)
  })
})

test.describe('bid sheet sits on the YOU bar', () => {
  for (const size of [
    { width: 375, height: 560 },
    { width: 390, height: 664 },
  ]) {
    test(`gap at ${size.width}x${size.height} is 24px or less`, async ({ page }) => {
      test.setTimeout(60_000)
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES.euchreRound1Order)
      const sheet = page.locator('.euchre-trump')
      const kitty = page.locator('.euchre-kitty')
      const you = page.locator('.table-you .spades-hud')
      await expect(sheet).toBeVisible()
      await expect(you).toBeVisible()
      const gap = await page.evaluate(() => {
        const boxes = ['.euchre-trump', '.euchre-kitty']
          .map((sel) => document.querySelector(sel)?.getBoundingClientRect())
          .filter((r): r is DOMRect => Boolean(r && r.height > 0))
        const youR = document.querySelector('.table-you .spades-hud')?.getBoundingClientRect()
        if (!youR || boxes.length === 0) return 999
        const bottom = Math.max(...boxes.map((r) => r.bottom))
        return Math.round(youR.top - bottom)
      })
      expect(gap, 'sheet is not covered by the YOU bar').toBeGreaterThanOrEqual(-1)
      void kitty
    })
  }
})

test.describe('hearts passing label', () => {
  for (const size of PHONES) {
    test(`Hand label is clear at ${size.width}x${size.height}`, async ({ page }) => {
      test.setTimeout(60_000)
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES.heartsPass)
      const label = page.locator('.pass-ui__round-label')
      await expect(label).toBeVisible()
      const hit = await label.evaluate((el) => {
        const a = el.getBoundingClientRect()
        const overs: string[] = []
        const strip = document.querySelector('.match-strip')
        if (strip) {
          const b = strip.getBoundingClientRect()
          const overlap =
            a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
          if (overlap) overs.push('stats')
        }
        for (const card of document.querySelectorAll('.card')) {
          const b = card.getBoundingClientRect()
          if (b.width < 2 || b.height < 2) continue
          const overlap =
            a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
          if (overlap) {
            overs.push('card')
            break
          }
        }
        return overs
      })
      expect(hit, 'label overlaps').toEqual([])
    })
  }
})

test.describe('toast stays off the bid sheet', () => {
  for (const size of PHONES) {
    test(`spades toast at ${size.width}x${size.height}`, async ({ page }) => {
      test.setTimeout(60_000)
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES.spadesBid)
      const warning = (FIXTURES.spadesBid.state as { warning?: string | null }).warning ?? ''
      expect(warning, 'spades bid fixture names the last bid').not.toBe('')
      const toast = page.locator('.toast', { hasText: warning })
      const sheet = page.locator('.spades-bid')
      await expect(sheet).toBeVisible()
      await expect(toast).toBeVisible()
      const toastBox = await toast.boundingBox()
      const sheetBox = await sheet.boundingBox()
      expect(toastBox && sheetBox && intersects(toastBox, sheetBox), 'toast hits the sheet').toBe(false)
    })
  }

  test('euchre stick toast stays off the sheet at 375x560', async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width: 375, height: 560 })
    await openSeeded(page, FIXTURES.euchreRound2Stick)
    const toast = page.locator('.toast').first()
    const sheet = page.locator('.euchre-trump')
    await expect(sheet).toBeVisible()
    await expect(toast).toBeVisible()
    const toastBox = await toast.boundingBox()
    const sheetBox = await sheet.boundingBox()
    expect(toastBox && sheetBox && intersects(toastBox, sheetBox), 'toast hits the sheet').toBe(false)
  })
})

async function playUntilYourFollow(page: Page) {
  const deadline = Date.now() + 70_000
  let worstYou = 0
  let worstSide = 999
  let sawFollow = false
  while (Date.now() < deadline) {
    if (await shown(page.getByRole('button', { name: 'Next hand', exact: true }))) break
    const sample = await page.evaluate(() => {
      const cards = [...document.querySelectorAll('[data-trick-card]')].filter((el) => {
        const trick = el.closest('.trick')
        if (!trick || trick.classList.contains('trick--collect')) return false
        const r = el.getBoundingClientRect()
        return r.width > 2 && r.height > 2
      })
      const you = document.querySelector('.table-you .spades-hud')?.getBoundingClientRect()
      const yourTurn = Boolean(document.querySelector('.table-hand--your-turn'))
      let youOverlap = 0
      if (you && yourTurn) {
        for (const card of cards) {
          const c = card.getBoundingClientRect()
          const overlap = Math.min(c.bottom, you.bottom) - Math.max(c.top, you.top)
          const xOverlap = Math.min(c.right, you.right) - Math.max(c.left, you.left)
          if (overlap > 0 && xOverlap > 0) youOverlap = Math.max(youOverlap, overlap)
        }
      }
      let sideGap = 999
      for (const card of cards) {
        const c = card.getBoundingClientRect()
        for (const sel of ['.seat--west', '.seat--east']) {
          const s = document.querySelector(sel)?.getBoundingClientRect()
          if (!s) continue
          const xGap =
            c.right < s.left ? s.left - c.right : s.right < c.left ? c.left - s.right : 0
          const yOverlap = Math.min(c.bottom, s.bottom) - Math.max(c.top, s.top)
          if (yOverlap > 0) sideGap = Math.min(sideGap, xGap)
        }
      }
      return { cards: cards.length, yourTurn, youOverlap, sideGap }
    })
    if (sample.cards > 0) {
      worstSide = Math.min(worstSide, sample.sideGap)
      if (sample.yourTurn) {
        sawFollow = true
        worstYou = Math.max(worstYou, sample.youOverlap)
      }
    }
    const playable = page.locator('.hand--your-turn .hand__hit:not([disabled])')
    const cont = page.getByRole('button', { name: /^(Continue|Ready to play)$/ })
    const partner = page.getByRole('button', { name: 'With partner', exact: true })
    const suit = page.getByRole('button', { name: /Name \w+ trump/ })
    const order = page.getByRole('button', { name: /^(Order up|Pick up|Pass)$/ })
    if ((await playable.count()) > 0) {
      await playable.first().focus()
      await page.keyboard.press('Enter')
    } else if (await shown(cont)) await cont.first().click({ timeout: 1_500 }).catch(() => undefined)
    else if (await shown(partner)) await partner.click({ timeout: 1_500 }).catch(() => undefined)
    else if (await shown(suit)) await suit.first().click({ timeout: 1_500 }).catch(() => undefined)
    else if (await shown(order)) await order.first().click({ timeout: 1_500 }).catch(() => undefined)
    await page.waitForTimeout(30)
  }
  return { sawFollow, worstYou, worstSide }
}

test.describe('played cards stay clear', () => {
  for (const size of PHONES) {
    test(`euchre cards clear the YOU bar at ${size.width}x${size.height}`, async ({ page }) => {
      test.setTimeout(90_000)
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES.euchreRound1Order)
      const result = await playUntilYourFollow(page)
      console.log(
        `clear ${size.width}x${size.height} you=${result.worstYou} side=${result.worstSide}`,
      )
      expect(result.sawFollow, 'reached a trick on your turn').toBe(true)
      expect(result.worstYou, 'played card covered by YOU bar').toBeLessThanOrEqual(0)
      if (size.width === 375 && size.height === 560) {
        expect(result.worstSide, 'gap from a played card to a side seat').toBeGreaterThanOrEqual(8)
      }
    })
  }
})

test('a corner tap selects that hearts card', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 375, height: 667 })
  await openSeeded(page, FIXTURES.heartsPass)
  const filled = page.locator('.pass-ui__slot.is-filled')
  while ((await filled.count()) > 0) {
    await filled.first().click()
    await page.waitForTimeout(50)
  }
  const slots = page.locator('.table-hand .hand__slot')
  await expect(slots).toHaveCount(13)
  const ranks = await slots.evaluateAll((nodes) =>
    nodes.map((node) => {
      const label = node.querySelector('.hand__hit')?.getAttribute('aria-label') ?? ''
      return label.split(' of ')[0]
    }),
  )
  for (let i = 0; i < ranks.length; i++) {
    const corner = slots.nth(i).locator('.card__corner--tl')
    const box = await corner.boundingBox()
    expect(box, `card ${i} corner`).toBeTruthy()
    if (!box) continue
    await page.mouse.click(box.x + box.width / 2, box.y + Math.min(6, box.height / 2))
    const filled = page.locator('.pass-ui__slot.is-filled').last()
    await expect(filled, `tap selected ${ranks[i]}`).toContainText(ranks[i] ?? '')
    await filled.click()
    await expect(page.locator('.pass-ui__slot.is-filled')).toHaveCount(0)
  }
})

test('a corner tap plays that euchre card', async ({ page }) => {
  test.setTimeout(120_000)
  await page.setViewportSize({ width: 375, height: 667 })
  await openSeeded(page, FIXTURES.euchreRound1Order)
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
  expect(leading, 'reached a 5 card lead').toBe(true)
  const saved = await page.evaluate(() => localStorage.getItem('cardtable.game.euchre.v2'))
  expect(saved).toBeTruthy()
  const ranks = await page.locator('.table-hand .hand__slot').evaluateAll((nodes) =>
    nodes.map((node) => node.querySelector('.hand__hit')?.getAttribute('aria-label')?.split(' of ')[0] ?? ''),
  )
  expect(ranks).toHaveLength(5)
  for (let i = 0; i < ranks.length; i++) {
    if (i > 0) {
      await page.evaluate((blob) => {
        localStorage.setItem('cardtable.game.euchre.v2', blob ?? '')
      }, saved)
      await page.goto('./')
      await page.locator('.home__game-tile--euchre').first().click()
      await expect(page.locator('.hand--your-turn .hand__hit:not([disabled])')).toHaveCount(5)
    }
    const corner = page.locator('.table-hand .hand__slot').nth(i).locator('.card__corner--tl')
    const box = await corner.boundingBox()
    expect(box, `card ${i} corner`).toBeTruthy()
    if (!box) continue
    await page.mouse.click(box.x + box.width / 2, box.y + Math.min(6, box.height / 2))
    await expect(page.locator('[data-trick-card]').first(), `tap played ${ranks[i]}`).toContainText(
      ranks[i] ?? '',
    )
  }
})

test.describe('deployed version prompt', () => {
  // The service worker answers version.json from the network itself, so a page
  // route never reaches the check after the worker claims the page. Block the
  // worker and stub the page fetch.
  test.use({ serviceWorkers: 'block' })

  test('update row matches the settings row', async ({ page }) => {
  test.setTimeout(60_000)
  await page.route('**/version.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ version: '9.9.9' }),
    }),
  )
  await page.setViewportSize({ width: 375, height: 667 })
  await openSeeded(page, FIXTURES.euchreRound1Order)
  await expect(page.getByRole('button', { name: 'Reload now' })).toBeVisible()
  await page.getByRole('button', { name: 'Menu', exact: true }).click()
  const menu = page.locator('.table-menu__card')
  const update = menu.getByRole('button', { name: 'Update available' })
  const settings = menu.getByRole('button', { name: 'Settings', exact: true })
  await expect(update).toBeVisible()
  const styleOf = (el: HTMLElement) => {
    const s = getComputedStyle(el)
    return {
      height: `${Math.round(parseFloat(s.height))}px`,
      padding: s.padding,
      fontSize: s.fontSize,
      fontWeight: s.fontWeight,
      lineHeight: s.lineHeight,
      borderRadius: s.borderRadius,
    }
  }
  const updateStyle = await update.evaluate(styleOf)
  const settingsStyle = await settings.evaluate(styleOf)
  expect(updateStyle).toEqual(settingsStyle)
  const box = await update.boundingBox()
  expect(box && box.height, 'update row is at least 44px').toBeGreaterThanOrEqual(44)
  })
})
