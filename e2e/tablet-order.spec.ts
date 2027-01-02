import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

type Seeded = { game: 'hearts' | 'spades' | 'euchre'; state: Record<string, unknown> }
const FIXTURES = JSON.parse(
  readFileSync(join(process.cwd(), 'e2e', 'fixtures', 'phone-states.json'), 'utf8'),
) as Record<string, Seeded>

/**
 * The kitty, the order sheet, and the You bar are one stack. The center
 * keeps 4px of padding under the kitty, and the measured gap is 8px.
 * 16px is the ceiling. A centered kitty leaves about 160px at 768x1024
 * and about 320px at 1024x1366.
 */
const KITTY_SHEET_GAP_LIMIT = 16

const TALL = [
  { width: 768, height: 1024 },
  { width: 1024, height: 1366 },
]

function saveFor(seed: Seeded) {
  return { version: 2, gameId: seed.game, savedAt: Date.now(), state: seed.state }
}

async function openSeeded(page: Page, seed: Seeded) {
  await page.addInitScript(
    ([game, save]) => {
      localStorage.clear()
      for (const g of ['hearts', 'spades', 'euchre']) localStorage.setItem(`cardtable.coach.${g}.v1`, '1')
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
    [seed.game, saveFor(seed)] as const,
  )
  await page.goto('./')
  await page.locator(`.home__game-tile--${seed.game}`).first().click()
  await expect(page.locator('.table-screen')).toBeVisible()
}

async function forceUpdateBar(page: Page) {
  await page.route('**/version.json', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ version: '9.9.9' }),
    }),
  )
}

async function orderStack(page: Page) {
  return page.evaluate(() => {
    const box = (sel: string) => {
      const el = document.querySelector(sel)
      if (!el) return null
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) return null
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
      }
    }
    const hit = (
      a: { top: number; bottom: number; left: number; right: number } | null,
      b: { top: number; bottom: number; left: number; right: number } | null,
    ) => {
      if (!a || !b) return false
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      return x > 1 && y > 1
    }
    const kitty = box('.euchre-kitty')
    const sheet = box('.euchre-table-stage')
    const you = box('.table-you .spades-hud')
    return {
      kitty,
      sheet,
      you,
      bar: Boolean(document.querySelector('.pwa-tip--update')),
      gap: kitty && sheet ? sheet.top - kitty.bottom : null,
      below: sheet && you ? you.top - sheet.bottom : null,
      widthDelta: sheet && you ? Math.abs(sheet.width - you.width) : null,
      kittySheet: hit(kitty, sheet),
      kittyYou: hit(kitty, you),
    }
  })
}

async function expectOrderStack(page: Page, size: { width: number; height: number }, updateBar: boolean) {
  await page.setViewportSize(size)
  if (updateBar) await forceUpdateBar(page)
  await openSeeded(page, FIXTURES.euchreRound1Order)
  if (updateBar) await expect(page.locator('.pwa-tip--update')).toBeVisible()
  else await expect(page.locator('.pwa-tip--update')).toHaveCount(0)
  const sample = await orderStack(page)
  expect(sample.kitty && sample.sheet && sample.you, `boxes ${size.width}x${size.height}`).toBeTruthy()
  expect(sample.gap, `kitty to sheet gap ${size.width}x${size.height}`).toBeLessThanOrEqual(KITTY_SHEET_GAP_LIMIT)
  expect(sample.gap, `kitty overlaps the sheet ${size.width}x${size.height}`).toBeGreaterThanOrEqual(-1)
  expect(sample.below, `player detached ${size.width}x${size.height}`).toBeGreaterThanOrEqual(-1)
  expect(sample.below, `player covers the sheet ${size.width}x${size.height}`).toBeLessThanOrEqual(24)
  expect(sample.kittySheet, `kitty overlaps the order sheet ${size.width}x${size.height}`).toBe(false)
  expect(sample.kittyYou, `player overlaps the kitty ${size.width}x${size.height}`).toBe(false)
  if (sample.you && sample.sheet) {
    expect(sample.you.top, `player box is below the order box ${size.width}x${size.height}`).toBeGreaterThanOrEqual(
      sample.sheet.bottom - 1,
    )
  }
  if (size.width === 768) {
    expect(sample.widthDelta, `order sheet matches the You bar at 768 (${updateBar ? 'bar' : 'no bar'})`).toBeLessThanOrEqual(2)
  }
}

test.describe('tablet euchre order stack', () => {
  test('tall order-up keeps the kitty on the sheet without the update bar', async ({ page }) => {
    test.setTimeout(120_000)
    for (const size of TALL) await expectOrderStack(page, size, false)
  })

  test.describe('with the update bar', () => {
    test.use({ serviceWorkers: 'block' })

    test('tall order-up keeps the kitty on the sheet with the update bar', async ({ page }) => {
      test.setTimeout(120_000)
      for (const size of TALL) await expectOrderStack(page, size, true)
    })
  })
})

async function trickFaces(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element | null) => {
      if (!el) return null
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) return null
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }
    }
    const hit = (
      a: { top: number; bottom: number; left: number; right: number },
      b: { top: number; bottom: number; left: number; right: number },
    ) => {
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      return x > 1 && y > 1
    }
    const cards = [...document.querySelectorAll('[data-trick-card] .card')].map((el) => box(el)).filter((b) => b != null)
    const names = [...document.querySelectorAll('.seat__name')].map((el) => ({
      text: (el.textContent || '').trim(),
      box: box(el),
    }))
    const pills = box(document.querySelector('.trick__status'))
    const hand = document.querySelector('.table-hand .hand__slot') as HTMLElement | null
    return {
      cards,
      hand: hand ? hand.offsetHeight : 0,
      nameHits: names
        .filter((n) => n.box && cards.some((c) => hit(c, n.box!)))
        .map((n) => n.text),
      pillHits: pills ? cards.filter((c) => hit(c, pills)).length : 0,
      handHits: (() => {
        const rail = box(document.querySelector('.table-hand'))
        return rail ? cards.filter((c) => hit(c, rail)).length : 0
      })(),
    }
  })
}

test.describe('small phone trick cards', () => {
  test('euchre faces grow at 360 and 375 and hearts and spades stay put', async ({ page }) => {
    test.setTimeout(120_000)
    const floors: Record<string, { w: number; h: number }> = {
      'euchreTrick2 360x640': { w: 80, h: 84 },
      'euchreTrick2 375x560': { w: 60, h: 64 },
      'heartsTrick1 360x640': { w: 90, h: 100 },
      'heartsTrick1 375x560': { w: 60, h: 58 },
      'spadesTrick1 360x640': { w: 70, h: 80 },
      'spadesTrick1 375x560': { w: 36, h: 28 },
    }
    for (const [seed, size] of [
      ['euchreTrick2', { width: 360, height: 640 }],
      ['euchreTrick2', { width: 375, height: 560 }],
      ['heartsTrick1', { width: 360, height: 640 }],
      ['heartsTrick1', { width: 375, height: 560 }],
      ['spadesTrick1', { width: 360, height: 640 }],
      ['spadesTrick1', { width: 375, height: 560 }],
    ] as const) {
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES[seed])
      await expect(page.locator('.pwa-tip--update')).toHaveCount(0)
      const sample = await trickFaces(page)
      const floor = floors[`${seed} ${size.width}x${size.height}`]
      expect(sample.cards.length, `${seed} ${size.width}`).toBeGreaterThan(0)
      for (const card of sample.cards) {
        expect(card.width, `${seed} width ${size.width}x${size.height}`).toBeGreaterThanOrEqual(floor.w)
        expect(card.height, `${seed} height ${size.width}x${size.height}`).toBeGreaterThanOrEqual(floor.h)
      }
      expect(sample.nameHits, `${seed} covers a seat name`).toEqual([])
      expect(sample.pillHits, `${seed} covers the pills`).toBe(0)
      expect(sample.handHits, `${seed} covers the hand`).toBe(0)
      if (seed === 'euchreTrick2' && size.height === 560) {
        expect(sample.hand, 'play face stays readable').toBeGreaterThanOrEqual(108)
      }
    }
  })

  test.describe('with the update bar', () => {
    test.use({ serviceWorkers: 'block' })

    test('euchre 360 faces stay larger with the update bar and clear the pills', async ({ page }) => {
      test.setTimeout(90_000)
      await page.setViewportSize({ width: 360, height: 640 })
      await forceUpdateBar(page)
      await openSeeded(page, FIXTURES.euchreTrick2)
      await expect(page.locator('.pwa-tip--update')).toBeVisible()
      const sample = await trickFaces(page)
      expect(sample.cards.length).toBeGreaterThan(0)
      for (const card of sample.cards) {
        expect(card.width, 'update-bar 360 width').toBeGreaterThanOrEqual(52)
        expect(card.height, 'update-bar 360 height').toBeGreaterThanOrEqual(56)
      }
      expect(sample.nameHits).toEqual([])
      expect(sample.pillHits).toBe(0)
      expect(sample.handHits).toBe(0)
    })
  })
})

type TrickFloor = {
  seed: 'euchreTrick1' | 'euchreTrick2'
  width: number
  height: number
  w: number
  h: number
  cards: number
}

const TRICK_OFF: TrickFloor[] = [
  { seed: 'euchreTrick1', width: 844, height: 390, w: 44, h: 60, cards: 1 },
  { seed: 'euchreTrick2', width: 844, height: 390, w: 44, h: 60, cards: 2 },
  { seed: 'euchreTrick1', width: 375, height: 560, w: 64, h: 68, cards: 1 },
  { seed: 'euchreTrick2', width: 375, height: 560, w: 64, h: 68, cards: 2 },
  { seed: 'euchreTrick1', width: 360, height: 640, w: 80, h: 84, cards: 1 },
  { seed: 'euchreTrick2', width: 360, height: 640, w: 80, h: 84, cards: 2 },
]

const TRICK_ON: TrickFloor[] = [
  { seed: 'euchreTrick1', width: 844, height: 390, w: 44, h: 60, cards: 1 },
  { seed: 'euchreTrick2', width: 844, height: 390, w: 44, h: 60, cards: 2 },
  { seed: 'euchreTrick1', width: 375, height: 560, w: 40, h: 54, cards: 1 },
  { seed: 'euchreTrick2', width: 375, height: 560, w: 40, h: 54, cards: 2 },
  { seed: 'euchreTrick1', width: 360, height: 640, w: 52, h: 56, cards: 1 },
  { seed: 'euchreTrick2', width: 360, height: 640, w: 52, h: 56, cards: 2 },
]

async function playedCards(page: Page) {
  return page.evaluate(() => {
    const box = (el: Element | null) => {
      if (!el) return null
      const st = getComputedStyle(el)
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return null
      const r = el.getBoundingClientRect()
      if (r.width < 1 || r.height < 1) return null
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }
    }
    const hit = (
      a: { top: number; bottom: number; left: number; right: number },
      b: { top: number; bottom: number; left: number; right: number },
    ) => {
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      return x > 1 && y > 1
    }
    const cards = [...document.querySelectorAll('[data-trick-card] .card')]
      .map((el) => box(el))
      .filter((b) => b != null)
      .sort((a, b) => a!.left - b!.left)
    const seats = ['north', 'west', 'east'].map((side) => {
      const el = document.querySelector(`.seat--${side}`)
      const name = (el?.querySelector('.seat__name')?.textContent || '').replace(/\s+/g, ' ').trim()
      return { side, name, box: box(el) }
    })
    const hand = box(document.querySelector('.table-hand'))
    const bar = box(document.querySelector('.pwa-tip--update'))
    const blockers = [
      ...seats.map((seat) => ({ name: seat.side, box: seat.box })),
      { name: 'hand', box: hand },
      { name: 'bar', box: bar },
    ]
    const hits = cards.flatMap((card) =>
      blockers.filter((b) => b.box && hit(card!, b.box)).map((b) => b.name),
    )
    return {
      cards,
      seats,
      hits,
      bar: Boolean(bar),
      scroll:
        document.documentElement.scrollHeight > window.innerHeight + 1 ||
        document.documentElement.scrollWidth > window.innerWidth + 1,
    }
  })
}

async function expectTrickFloor(page: Page, item: TrickFloor, updateBar: boolean) {
  const where = `${item.seed} ${item.width}x${item.height} ${updateBar ? 'bar' : 'no bar'}`
  await page.setViewportSize({ width: item.width, height: item.height })
  if (updateBar) await forceUpdateBar(page)
  await openSeeded(page, FIXTURES[item.seed])
  if (updateBar) await expect(page.locator('.pwa-tip--update'), `${where} update bar`).toBeVisible()
  else await expect(page.locator('.pwa-tip--update'), `${where} update bar`).toHaveCount(0)
  const sample = await playedCards(page)
  expect(sample.cards.length, where).toBe(item.cards)
  for (const card of sample.cards) {
    expect(card!.width, `${where} width`).toBeGreaterThanOrEqual(item.w)
    expect(card!.height, `${where} height`).toBeGreaterThanOrEqual(item.h)
  }
  if (item.width === 844 && sample.cards.length > 1) {
    for (let i = 1; i < sample.cards.length; i += 1) {
      expect(sample.cards[i]!.left, `${where} cards stay in a row`).toBeGreaterThanOrEqual(
        sample.cards[i - 1]!.left + item.w,
      )
    }
  }
  for (const seat of sample.seats) {
    expect(seat.box, `${where} ${seat.side} visible`).toBeTruthy()
    expect(seat.name.length, `${where} ${seat.side} name`).toBeGreaterThan(0)
  }
  expect(sample.hits, `${where} overlaps a seat, the hand, or the update bar`).toEqual([])
  expect(sample.scroll, `${where} scrolls`).toBe(false)
}

test.describe('euchre trick cards stay readable', () => {
  test('one card and several cards meet the floor without the update bar', async ({ page }) => {
    test.setTimeout(120_000)
    for (const item of TRICK_OFF) await expectTrickFloor(page, item, false)
  })

  test.describe('with the update bar', () => {
    test.use({ serviceWorkers: 'block' })

    test('one card and several cards meet the floor with the update bar', async ({ page }) => {
      test.setTimeout(120_000)
      for (const item of TRICK_ON) await expectTrickFloor(page, item, true)
    })
  })
})

test.describe('landscape stick-the-dealer', () => {
  test.use({ serviceWorkers: 'block' })

  test('844x390 keeps Scott clear of the kitty with the update bar', async ({ page }) => {
    test.setTimeout(60_000)
    await page.setViewportSize({ width: 844, height: 390 })
    await forceUpdateBar(page)
    await openSeeded(page, FIXTURES.euchreRound2Stick)
    await expect(page.locator('.pwa-tip--update')).toBeVisible()
    await expect(page.locator('.euchre-kitty')).toBeVisible()
    const gap = await page.evaluate(() => {
      const box = (sel: string) => {
        const el = document.querySelector(sel)
        if (!el) return null
        const r = el.getBoundingClientRect()
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height }
      }
      const north = box('.seat--north')
      const kitty = box('.euchre-kitty')
      const sheet = box('.euchre-table-stage')
      const you = box('.table-you .spades-hud')
      const overlap = (
        a: { top: number; bottom: number; left: number; right: number } | null,
        b: { top: number; bottom: number; left: number; right: number } | null,
      ) => {
        if (!a || !b) return false
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        return x > 1 && y > 1
      }
      return {
        north,
        kitty,
        sheet,
        you,
        seatGap: north && kitty ? kitty.top - north.bottom : null,
        kittySheet: overlap(kitty, sheet),
        northKitty: overlap(north, kitty),
      }
    })
    expect(gap.north && gap.kitty, 'Scott and the kitty are on screen').toBeTruthy()
    expect(gap.seatGap, 'Scott overlaps the kitty').toBeGreaterThanOrEqual(6)
    expect(gap.northKitty, 'north over kitty').toBe(false)
    expect(gap.kittySheet, 'kitty overlaps the order sheet').toBe(false)
    if (gap.you && gap.sheet) {
      expect(gap.you.top, 'player box stays under the order box').toBeGreaterThanOrEqual(gap.sheet.bottom - 1)
    }
  })
})
