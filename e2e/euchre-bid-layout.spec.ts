import { test, expect, type Page } from '@playwright/test'
import { APP_NAME } from '../src/appBrand'

test.describe.configure({ mode: 'serial' })

async function skipCoachIfPresent(page: Page) {
  const skip = page.getByRole('button', { name: 'Skip tips' })
  if (await skip.isVisible({ timeout: 1500 }).catch(() => false)) {
    await skip.click()
  }
}

async function startEuchre(page: Page) {
  await page.locator('.home__game-tile--euchre').click()
  const crossGame = page.getByRole('dialog', { name: /Start Euchre anyway/i })
  if (await crossGame.isVisible({ timeout: 800 }).catch(() => false)) {
    await crossGame.getByRole('button', { name: 'New table' }).click()
  }
  await skipCoachIfPresent(page)
}

async function waitForHumanBidRail(page: Page) {
  await expect(page.locator('.table-screen--euchre-bid')).toBeVisible({ timeout: 25_000 })
  await expect(page.locator('.euchre-table-stage .euchre-trump')).toBeVisible({
    timeout: 25_000,
  })
  await expect(page.locator('.table-you .spades-hud')).toBeVisible()
  const cards = page.locator('.table-hand .hand__slot .card')
  await expect(cards.first()).toBeVisible()
  const count = await cards.count()
  expect(count, 'south hand should be a euchre fan').toBeGreaterThanOrEqual(5)
  expect(count, 'south hand should be a euchre fan').toBeLessThanOrEqual(6)
}

function noVerticalOverlap(
  a: { y: number; height: number },
  b: { y: number; height: number },
  gap = 2,
) {
  return a.y + a.height <= b.y + gap || b.y + b.height <= a.y + gap
}

/** Fail only when the boxes overlap on both axes by more than the slop. */
function boxesClear(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
  slop = 2,
) {
  const x = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const y = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return x <= slop || y <= slop
}

test.beforeEach(async ({ context, page }) => {
  // Height is captured once, on load. Set the phone size before that,
  // or the table stays at the desktop 720px height.
  await page.setViewportSize({ width: 390, height: 844 })
  await context.addInitScript(() => {
    localStorage.clear()
    sessionStorage.clear()
    localStorage.setItem('cardtable.coach.euchre.v1', '1')
  })
  await page.goto('./')
  await expect(page.getByRole('heading', { name: APP_NAME })).toBeVisible()
})

test('phone bid turn keeps the YOU pill off the south hand', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await startEuchre(page)
  await waitForHumanBidRail(page)

  const sheet = page.locator('.euchre-table-stage .euchre-trump')
  const hud = page.locator('.table-you .spades-hud')
  const cards = page.locator('.table-hand .hand__slot .card')

  const sheetBox = await sheet.boundingBox()
  const hudBox = await hud.boundingBox()
  expect(sheetBox, 'bid sheet on screen').toBeTruthy()
  expect(hudBox, 'south HUD on screen').toBeTruthy()
  if (!sheetBox || !hudBox) return

  expect(
    noVerticalOverlap(sheetBox, hudBox, 4),
    `bid sheet overlaps HUD: sheet ${JSON.stringify(sheetBox)} hud ${JSON.stringify(hudBox)}`,
  ).toBe(true)
  expect(hudBox.y, 'player box sits below the pick-up or pass box').toBeGreaterThanOrEqual(
    sheetBox.y + sheetBox.height - 2,
  )
  const kitty = page.locator('.euchre-kitty')
  if (await kitty.isVisible().catch(() => false)) {
    const kittyBox = await kitty.boundingBox()
    if (kittyBox) {
      expect(
        boxesClear(kittyBox, sheetBox),
        `kitty overlaps the bid sheet: ${JSON.stringify({ kittyBox, sheetBox })}`,
      ).toBe(true)
    }
  }

  const count = await cards.count()
  expect(count).toBeGreaterThanOrEqual(5)
  expect(count).toBeLessThanOrEqual(6)
  for (let i = 0; i < count; i++) {
    const cardBox = await cards.nth(i).boundingBox()
    expect(cardBox, `card ${i} on screen`).toBeTruthy()
    if (!cardBox) continue
    expect(
      cardBox.y + 2,
      `card ${i} top is covered by the YOU pill`,
    ).toBeGreaterThanOrEqual(hudBox.y + hudBox.height)
    expect(cardBox.y, `card ${i} clipped above the viewport`).toBeGreaterThanOrEqual(-2)
    expect(
      cardBox.y + cardBox.height,
      `card ${i} clipped below the viewport`,
    ).toBeLessThanOrEqual(844 + 8)
  }
})

test('order sheet stays off the kitty and the seat HUDs', async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 390, height: 844 })
  const orderCopy = page.locator('.euchre-kitty__label', { hasText: /^Kitty$/ })
  for (let attempt = 0; attempt < 6; attempt++) {
    if (attempt > 0) await page.goto('./')
    await startEuchre(page)
    await waitForHumanBidRail(page)
    if (await orderCopy.isVisible({ timeout: 1000 }).catch(() => false)) break
    if (attempt === 5) await expect(orderCopy).toBeVisible()
  }

  for (const vp of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(vp)
    const sheet = await page.locator('.euchre-table-stage .euchre-trump').boundingBox()
    expect(sheet, 'order sheet').toBeTruthy()
    if (!sheet) return

    const upCard = page.locator('.euchre-kitty__card--up .card')
    const kitty = (await upCard.count()) > 0 ? upCard.first() : page.locator('.euchre-kitty__stack')
    const targets: Array<[string, ReturnType<Page['locator']>]> = [
      ['kitty', kitty],
      ['west', page.locator('.table-grid__west .seat')],
      ['east', page.locator('.table-grid__east .seat')],
      ['south', page.locator('.table-you .spades-hud')],
    ]
    for (const [name, locator] of targets) {
      const box = await locator.boundingBox()
      expect(box, `${name} at ${vp.width}`).toBeTruthy()
      if (!box) continue
      expect(
        boxesClear(sheet, box, 2),
        `${name} overlaps the sheet at ${vp.width}: sheet ${JSON.stringify(sheet)} box ${JSON.stringify(box)}`,
      ).toBe(true)
    }
  }
})
