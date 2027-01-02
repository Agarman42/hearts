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
    const hintInside = await page.evaluate(() => {
      const feltEl = document.querySelector('[data-trick-felt]')
      const text = document.querySelector('.trick__hint span:last-child')
      if (!(feltEl instanceof HTMLElement) || !(text instanceof HTMLElement)) return false
      const fr = feltEl.getBoundingClientRect()
      const tr = text.getBoundingClientRect()
      const cx = fr.left + fr.width / 2
      const cy = fr.top + fr.height / 2
      const radius = Math.min(fr.width, fr.height) / 2 - 4
      const corners = [
        [tr.left, tr.top],
        [tr.right, tr.top],
        [tr.left, tr.bottom],
        [tr.right, tr.bottom],
      ]
      const inside = corners.every(([x, y]) => {
        const dx = x - cx
        const dy = y - cy
        return dx * dx + dy * dy <= radius * radius
      })
      const clipped = text.scrollWidth > text.clientWidth + 1 || text.scrollHeight > text.clientHeight + 1
      return inside && !clipped && tr.width > 8 && tr.height > 8
    })
    expect(hintInside, 'PLAY A CARD stays inside the circle').toBe(true)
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
    if (size.name === '360x640') {
      expect(card.width, 'played card width').toBeGreaterThanOrEqual(64)
      expect(card.height, 'played card height').toBeGreaterThanOrEqual(80)
    }
    const win = await page.locator('[data-trick-card] .card__winning-badge').boundingBox()
    const nameBox = await label.boundingBox()
    expect(win && nameBox, 'WIN label and player name').toBeTruthy()
    if (win && nameBox) {
      expect(overlaps(win, card), 'WIN label covers the card').toBe(false)
      expect(overlaps(nameBox, card), 'player name covers the card').toBe(false)
      expect(nameBox.height, 'player name stays visible').toBeGreaterThanOrEqual(12)
    }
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

test('euchre trick side names stay whole on short phones', async ({ page }) => {
  for (const size of [
    { width: 360, height: 640 },
    { width: 375, height: 560 },
  ]) {
    await page.setViewportSize(size)
    await openSeeded(page, FIXTURES.euchreTrick2)
    for (const [pos, expected] of [
      ['west', 'Angie'],
      ['east', 'Heather'],
    ] as const) {
      const name = page.locator(`.seat--${pos} .seat__name`)
      await expect(name).toHaveText(expected)
      const clipped = await name.evaluate((el) => {
        const style = getComputedStyle(el)
        if (style.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) return true
        if (el.scrollHeight > el.clientHeight + 1) return true
        return false
      })
      expect(clipped, `${expected} is clipped at ${size.width}x${size.height}`).toBe(false)
      const nameBox = await name.boundingBox()
      const cards = page.locator('[data-trick-card]')
      const count = await cards.count()
      for (let i = 0; i < count; i++) {
        const card = await cards.nth(i).boundingBox()
        expect(nameBox && card).toBeTruthy()
        if (!nameBox || !card) continue
        expect(overlaps(nameBox, card), `${expected} overlaps a trick card at ${size.width}x${size.height}`).toBe(false)
      }
    }
  }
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

test('desktop euchre side seats keep a full panel', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await openSeeded(page, FIXTURES.euchreRound1Pickup)
  for (const pos of ['west', 'east'] as const) {
    const seat = page.locator(`.seat--${pos}`)
    await expect(seat.locator('.seat__name')).toHaveText(pos === 'west' ? 'Angie' : 'Heather')
    await expect(seat.locator('.seat__diff')).toHaveText('Medium')
    await expect(seat.locator('.seat__score-value')).toBeVisible()
    await expect(seat.locator('.seat__chip--tricks')).toBeVisible()
    const avatar = await seat.locator('.avatar').boundingBox()
    const fan = await seat.locator('.seat__fan .card').first().boundingBox()
    expect(avatar && fan, `${pos} portrait and card back`).toBeTruthy()
    if (!avatar || !fan) continue
    expect(overlaps(avatar, fan), `${pos} card back is tucked behind the portrait`).toBe(false)
    expect(fan.y + fan.height, `${pos} card back sits above the portrait`).toBeLessThanOrEqual(avatar.y + 4)
  }
})

test('trophy cards stay readable', async ({ page }) => {
  for (const size of SIZES) {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.goto('./')
    await page.getByRole('button', { name: 'Career' }).click()
    await page.getByRole('tab', { name: 'Trophies' }).click()
    const cards = page.locator('#stats-panel-trophies .ach-card')
    await expect(cards.first()).toBeVisible()
    const desc = cards.first().locator('.ach-card__desc')
    const lum = await desc.evaluate((el) => {
      const color = getComputedStyle(el).color
      const parts = color.match(/[\d.]+/g)?.map(Number) ?? []
      const r = parts[0] ?? 0
      const g = parts[1] ?? 0
      const b = parts[2] ?? 0
      const a = parts[3] ?? 1
      return ((0.2126 * r + 0.7152 * g + 0.0722 * b) / 255) * a
    })
    expect(lum, 'locked trophy description contrast').toBeGreaterThan(0.62)
    const first = await cards.nth(0).boundingBox()
    const second = await cards.nth(1).boundingBox()
    expect(first && second).toBeTruthy()
    if (!first || !second) continue
    if (size.width <= 640) {
      expect(Math.abs(first.x - second.x), 'phone trophies use one column').toBeLessThanOrEqual(2)
      expect(first.width, 'trophy text has room').toBeGreaterThan(size.width * 0.7)
    } else {
      expect(second.x, 'desktop trophies sit side by side').toBeGreaterThan(first.x + first.width * 0.4)
      expect(Math.abs(first.y - second.y), 'side by side cards align at the top').toBeLessThanOrEqual(2)
      expect(
        Math.abs(first.y + first.height - (second.y + second.height)),
        'side by side cards align at the bottom',
      ).toBeLessThanOrEqual(2)
    }
  }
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
