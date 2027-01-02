import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'

type Seeded = { game: 'hearts' | 'spades' | 'euchre'; state: Record<string, unknown> }
const FIXTURES = JSON.parse(
  readFileSync(join(process.cwd(), 'e2e', 'fixtures', 'phone-states.json'), 'utf8'),
) as Record<string, Seeded>

function saveFor(seed: Seeded) {
  return { version: 2, gameId: seed.game, savedAt: Date.now(), state: seed.state }
}

type Box = { x: number; y: number; width: number; height: number }

function overlaps(a: Box, b: Box): boolean {
  return a.x + a.width > b.x + 1 && b.x + b.width > a.x + 1 && a.y + a.height > b.y + 1 && b.y + b.height > a.y + 1
}

async function openSeeded(page: Page, seed: Seeded) {
  await page.addInitScript(
    ([game, save]) => {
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
          cardBack: 'classic',
          feltStyle: 'green',
        }),
      )
      localStorage.setItem(`cardtable.game.${game}.v2`, JSON.stringify(save))
    },
    [seed.game, saveFor(seed)] as const,
  )
  await page.goto('./')
  await page.locator(`.home__game-tile--${seed.game}`).first().click()
  await expect(page.locator('.table-screen')).toBeVisible()
  await expect(page.locator('.card-flight')).toHaveCount(0)
}

const SIZES = [
  { width: 360, height: 640, name: '360x640' },
  { width: 390, height: 844, name: '390x844' },
  { width: 1280, height: 800, name: '1280x800' },
] as const

for (const size of SIZES) {
  test(`hearts trick circle stays clear of the player panel at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await openSeeded(page, FIXTURES.heartsYouLead)
    const felt = await page.locator('[data-trick-felt]').boundingBox()
    const you = await page.locator('.table-you').boundingBox()
    expect(felt && you).toBeTruthy()
    if (!felt || !you) return
    expect(overlaps(felt, you), 'trick circle overlaps the player panel').toBe(false)
    const hit = await page.evaluate(() => {
      const el = document.querySelector('[data-trick-felt]')
      if (!el) return 'missing'
      const r = el.getBoundingClientRect()
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      const owner = top?.closest('.table-you, .seat, [data-trick-felt]')
      return owner?.getAttribute('data-trick-felt') !== null
        ? 'felt'
        : owner?.className ?? top?.className ?? 'none'
    })
    expect(hit).toBe('felt')
  })

  test(`spades played card stays off portraits at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await openSeeded(page, FIXTURES.spadesTrick1)
    const felt = await page.locator('[data-trick-felt]').boundingBox()
    const cards = page.locator('[data-trick-card] .card')
    await expect(cards).toHaveCount(1)
    const label = page.locator('[data-trick-card] .trick__name')
    await expect(label).toHaveText('Heather')
    const labelClipped = await label.evaluate((el) => {
      const style = getComputedStyle(el)
      return style.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1
    })
    expect(labelClipped, 'played-card name is clipped').toBe(false)
    const card = await cards.first().boundingBox()
    expect(felt && card).toBeTruthy()
    if (!felt || !card) return
    expect(card.x, 'card left').toBeGreaterThanOrEqual(felt.x - 1)
    expect(card.y, 'card top').toBeGreaterThanOrEqual(felt.y - 1)
    expect(card.x + card.width, 'card right').toBeLessThanOrEqual(felt.x + felt.width + 1)
    expect(card.y + card.height, 'card bottom').toBeLessThanOrEqual(felt.y + felt.height + 1)
    const seats = page.locator('.seat')
    const count = await seats.count()
    for (let i = 0; i < count; i++) {
      const seat = await seats.nth(i).boundingBox()
      if (!seat) continue
      expect(overlaps(card, seat), 'played card overlaps a player panel').toBe(false)
    }
  })

  test(`stats challenge titles stay clear of descriptions at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.goto('./')
    await page.getByRole('button', { name: 'Career' }).click()
    await expect(page.getByRole('heading', { name: 'Stats & Trophies' })).toBeVisible()
    const rows = page.locator('#stats-panel-today .goal-row')
    const count = await rows.count()
    expect(count).toBeGreaterThan(0)
    for (let i = 0; i < count; i++) {
      const title = await rows.nth(i).locator('.goal-row__title').boundingBox()
      const desc = await rows.nth(i).locator('.goal-row__desc').boundingBox()
      expect(title && desc, 'challenge title and description').toBeTruthy()
      if (!title || !desc) continue
      expect(desc.y, 'description starts below the title').toBeGreaterThanOrEqual(title.y + title.height + 2)
    }
    if (size.name === '360x640') {
      const height = await page.evaluate(() => document.documentElement.scrollHeight)
      expect(height).toBeLessThan(2800)
    }
  })
}

test('euchre shows the full name Heather at 360x640', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await openSeeded(page, FIXTURES.euchreRound1Pickup)
  const name = page.locator('.seat--east .seat__name')
  await expect(name).toHaveText('Heather')
  const clipped = await name.evaluate((el) => {
    const style = getComputedStyle(el)
    if (style.textOverflow === 'ellipsis' && (style.overflowX === 'hidden' || style.overflowX === 'clip')) {
      return el.scrollWidth > el.clientWidth + 1
    }
    let parent: HTMLElement | null = el.parentElement
    while (parent) {
      const ps = getComputedStyle(parent)
      const clips = ps.overflowX === 'hidden' || ps.overflowX === 'clip'
      if (clips && parent.scrollWidth > parent.clientWidth + 1 && parent.clientWidth < el.scrollWidth) return true
      if (parent.classList.contains('table-screen')) break
      parent = parent.parentElement
    }
    return false
  })
  expect(clipped, 'Heather is clipped').toBe(false)
})

test('desktop euchre sheet clears and matches the player bar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openSeeded(page, FIXTURES.euchreRound1Pickup)
  const actions = await page.locator('.euchre-trump__actions').boundingBox()
  const sheet = await page.locator('.euchre-table-stage').boundingBox()
  const hud = await page.locator('.spades-hud--euchre.spades-hud--seatlike').boundingBox()
  expect(actions && sheet && hud).toBeTruthy()
  if (!actions || !sheet || !hud) return
  expect(hud.y - (actions.y + actions.height), 'gap under the pick-up box').toBeGreaterThanOrEqual(8)
  expect(Math.abs(sheet.width - hud.width), 'sheet and player bar widths').toBeLessThanOrEqual(4)
  expect(hud.y, 'player bar stays below the sheet').toBeGreaterThanOrEqual(sheet.y + sheet.height - 2)
})

test('home daily description stays readable at 360x640', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('./')
  const sub = page.locator('.home__daily-btn .home__challenges-btn__sub').first()
  await sub.scrollIntoViewIfNeeded()
  const lum = await sub.evaluate((el) => {
    const color = getComputedStyle(el).color
    const parts = color.match(/[\d.]+/g)?.map(Number) ?? []
    const r = parts[0] ?? 0
    const g = parts[1] ?? 0
    const b = parts[2] ?? 0
    const a = parts[3] ?? 1
    return ((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255) * a
  })
  expect(lum).toBeGreaterThan(0.7)
})

test('stats data tab still offers a reset', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.goto('./')
  await page.getByRole('button', { name: 'Career' }).click()
  await page.getByRole('tab', { name: 'Data' }).click()
  await expect(page.getByRole('button', { name: /Reset Hearts career stats/ })).toBeVisible()
})
