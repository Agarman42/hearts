import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

type Seeded = { game: 'hearts' | 'spades' | 'euchre'; state: Record<string, unknown> }
const FIXTURES = JSON.parse(
  readFileSync(join(process.cwd(), 'e2e', 'fixtures', 'phone-states.json'), 'utf8'),
) as Record<string, Seeded>

const SIZES = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 375, height: 560 },
  { width: 568, height: 320 },
  { width: 667, height: 375 },
  { width: 812, height: 375 },
  { width: 844, height: 390 },
  { width: 926, height: 428 },
  { width: 960, height: 540 },
  { width: 1024, height: 1366 },
] as const

function saveFor(seed: Seeded) {
  return { version: 2, gameId: seed.game, savedAt: Date.now(), state: seed.state }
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

async function handFace(page: Page) {
  return page.locator('.table-hand .hand__slot').first().evaluate((el) => (el as HTMLElement).offsetHeight)
}

for (const size of SIZES) {
  test(`euchre bid and lead keep a readable hand at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size)
    await openSeeded(page, FIXTURES.euchreRound1Order)
    await expect(page.getByRole('button', { name: 'Order up', exact: true })).toBeVisible({ timeout: 15_000 })
    const bidFace = await handFace(page)
    expect(bidFace, 'bid face stays readable').toBeGreaterThanOrEqual(72)
    const sheet = await page.locator('.euchre-trump').boundingBox()
    const you = await page.locator('.table-you .spades-hud').boundingBox()
    expect(sheet && you, 'bid sheet and You bar').toBeTruthy()
    if (sheet && you) {
      expect(you.y, 'You bar sits below the pick-up box').toBeGreaterThanOrEqual(sheet.y + sheet.height - 2)
    }

    await openSeeded(page, FIXTURES.euchreRound2Name)
    await expect(page.locator('.euchre-trump__suit-grid')).toBeVisible({ timeout: 15_000 })
    const nameFace = await handFace(page)
    expect(nameFace, 'name-trump face stays readable').toBeGreaterThanOrEqual(72)

    await openSeeded(page, FIXTURES.euchreYouLead)
    await expect(page.locator('.table-hand .hand__slot').first()).toBeVisible({ timeout: 15_000 })
    const leadFace = await handFace(page)
    expect(leadFace, 'lead face stays readable').toBeGreaterThanOrEqual(72)
  })
}
