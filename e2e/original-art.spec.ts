import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { appVersionLabel } from './appVersion'

type Seeded = { game: 'hearts' | 'spades' | 'euchre'; state: Record<string, unknown> }
const FIXTURES = JSON.parse(
  readFileSync(join(process.cwd(), 'e2e', 'fixtures', 'phone-states.json'), 'utf8'),
) as Record<string, Seeded>

const OUT = join(process.cwd(), 'proof', 'original-art')
const SIZES = [
  { width: 390, height: 844, name: '390x844' },
  { width: 360, height: 640, name: '360x640' },
  { width: 1280, height: 800, name: '1280x800' },
] as const

function saveFor(seed: Seeded) {
  return { version: 2, gameId: seed.game, savedAt: Date.now(), state: seed.state }
}

async function shot(page: Page, name: string, fullPage = false) {
  mkdirSync(OUT, { recursive: true })
  await page.screenshot({ path: join(OUT, name), fullPage })
}

async function openTable(
  page: Page,
  seed: Seeded,
  prefs: { cardBack: string; feltStyle: string },
) {
  await page.addInitScript(
    ([game, save, look]) => {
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
          cardBack: look.cardBack,
          feltStyle: look.feltStyle,
        }),
      )
      localStorage.setItem(`cardtable.game.${game}.v2`, JSON.stringify(save))
    },
    [seed.game, saveFor(seed), prefs] as const,
  )
  await page.goto('./')
  await page.locator(`.home__game-tile--${seed.game}`).first().click()
  await expect(page.locator('.table-screen')).toBeVisible()
  await expect(page.locator('.card--back:visible').first()).toBeVisible()
  await expect(page.locator('.card-flight')).toHaveCount(0)
}

test.beforeAll(() => {
  mkdirSync(OUT, { recursive: true })
})

for (const size of SIZES) {
  test(`home daily challenge at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.addInitScript(() => {
      localStorage.clear()
      localStorage.setItem(
        'cardparlour.dailyStreak.v1',
        JSON.stringify({
          hearts: { last: '2026-10-11', count: 2 },
          spades: null,
          euchre: null,
          goals: { hearts: null, spades: null, euchre: null },
        }),
      )
    })
    await page.goto('./')
    await expect(page.locator('.home__version')).toContainText(appVersionLabel)
    const daily = page.getByRole('button', { name: "Today's Hearts hand" })
    await expect(daily).toContainText('Same cards')
    await daily.scrollIntoViewIfNeeded()
    await shot(page, `home-${size.name}.png`, true)
  })

  test(`achievements at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.addInitScript(() => {
      localStorage.clear()
      localStorage.setItem(
        'cardtable.stats.hearts.v2',
        JSON.stringify({
          matchesPlayed: 6,
          matchesWon: 4,
          winStreak: 3,
          bestWinStreak: 3,
          bestWinScore: 42,
          bestHandScore: 0,
        }),
      )
      localStorage.setItem(
        'cardtable.achievements.hearts.v2',
        JSON.stringify({
          first_win: 1,
          moon_shot: 1,
          streak_3: 1,
          clean_hand: 1,
        }),
      )
    })
    await page.goto('./')
    await page.getByRole('button', { name: 'Career' }).click()
    await expect(page.getByRole('heading', { name: 'Stats & Trophies' })).toBeVisible()
    await page.getByRole('tab', { name: 'Career' }).click()
    await expect(page.getByText('Win streaks and personal bests')).toBeVisible()
    await page.getByRole('tab', { name: 'Trophies' }).click()
    await expect(page.getByRole('heading', { name: 'Hearts Achievements' })).toBeVisible()
    const badges = page.locator('.ach-badge')
    await expect(badges.first()).toBeVisible()
    await shot(page, `achievements-${size.name}.png`, true)
  })

  test(`hearts table at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await openTable(page, FIXTURES.heartsYouLead, { cardBack: 'classic', feltStyle: 'green' })
    await expect(page.locator('.avatar:visible').first()).toBeVisible()
    await shot(page, `hearts-${size.name}.png`)
  })

  test(`spades table at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await openTable(page, FIXTURES.spadesTrick1, { cardBack: 'gold', feltStyle: 'blue' })
    await expect(page.locator('.avatar:visible').first()).toBeVisible()
    await shot(page, `spades-${size.name}.png`)
  })

  test(`euchre pickup at ${size.name}`, async ({ page }) => {
    await page.setViewportSize({ width: size.width, height: size.height })
    await openTable(page, FIXTURES.euchreRound1Pickup, { cardBack: 'rose', feltStyle: 'sand' })
    await expect(page.getByRole('button', { name: 'Pick up' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Pass' }).first()).toBeVisible()
    const kitty = page.locator('.euchre-kitty--center-stage')
    const sheet = page.locator('.euchre-table-stage')
    const you = page.locator('.table-you')
    const kittyBox = await kitty.boundingBox()
    const sheetBox = await sheet.boundingBox()
    const youBox = await you.boundingBox()
    expect(kittyBox && sheetBox && youBox).toBeTruthy()
    if (kittyBox && sheetBox && youBox) {
      expect(sheetBox.y).toBeGreaterThanOrEqual(kittyBox.y + kittyBox.height - 2)
      expect(youBox.y).toBeGreaterThanOrEqual(sheetBox.y + sheetBox.height - 2)
    }
    await shot(page, `euchre-pickup-${size.name}.png`)
  })
}
