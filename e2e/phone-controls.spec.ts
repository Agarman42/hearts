import { test, expect, type Locator, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

type Seeded = { game: 'hearts' | 'spades' | 'euchre'; state: unknown }
/** Built by `npm run fixtures:phone` (scripts/gen-phone-fixtures.ts) from the real engines. */
const FIXTURES = JSON.parse(
  readFileSync(join(process.cwd(), 'e2e', 'fixtures', 'phone-states.json'), 'utf8'),
) as Record<string, Seeded>
function saveFor(seed: Seeded) {
  return { version: 2, gameId: seed.game, savedAt: Date.now(), state: seed.state }
}

/**
 * Every bid / action button must sit fully inside the viewport and be the
 * element a finger would hit. This is what 0.3.103 broke on phones: the
 * Euchre Pass button was clipped and covered by the hand, and only 390x844
 * and 1280x800 were ever checked.
 */
const SIZES = [
  { width: 375, height: 560 },
  { width: 375, height: 667 },
  { width: 390, height: 664 },
  { width: 390, height: 844 },
  { width: 430, height: 740 },
  { width: 1280, height: 800 },
]

async function expectReachable(page: Page, loc: Locator, what: string) {
  await expect(loc, `${what} is visible`).toBeVisible()
  const box = await loc.boundingBox()
  expect(box, `${what} has a box`).toBeTruthy()
  if (!box) return
  const vp = page.viewportSize()!
  const slop = 1
  expect(box.x, `${what} left edge`).toBeGreaterThanOrEqual(-slop)
  expect(box.y, `${what} top edge`).toBeGreaterThanOrEqual(-slop)
  expect(box.x + box.width, `${what} right edge`).toBeLessThanOrEqual(vp.width + slop)
  expect(box.y + box.height, `${what} bottom edge`).toBeLessThanOrEqual(vp.height + slop)
  const hit = await loc.evaluate((el) => {
    const r = el.getBoundingClientRect()
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
    return Boolean(top && (top === el || el.contains(top)))
  })
  expect(hit, `${what} is not covered (elementFromPoint at its center)`).toBe(true)
}

async function openSeeded(page: Page, seed: Seeded) {
  await page.addInitScript(
    ([game, save]) => {
      if (sessionStorage.getItem('cp_seeded')) return
      sessionStorage.setItem('cp_seeded', '1')
      localStorage.clear()
      for (const g of ['hearts', 'spades', 'euchre']) localStorage.setItem(`cardtable.coach.${g}.v1`, '1')
      localStorage.setItem('cardtable.coach.passAndPlay.v1', '1')
      localStorage.setItem(`cardtable.game.${game}.v2`, JSON.stringify(save))
    },
    [seed.game, saveFor(seed)] as const,
  )
  await page.goto('./')
  await page.locator(`.home__game-tile--${seed.game}`).first().click()
}

const header = ['Menu', 'Scores', 'Last trick', 'Settings']

type Case = { name: string; seed: string; buttons: Array<string | RegExp>; absent?: Array<string | RegExp> }
const CASES: Case[] = [
  { name: 'euchre round 1 order up / pass', seed: 'euchreRound1Order', buttons: ['Order up', 'Pass', ...header] },
  { name: 'euchre round 1 pick up / pass (dealer)', seed: 'euchreRound1Pickup', buttons: ['Pick up', 'Pass', ...header] },
  { name: 'euchre round 2 name trump / pass', seed: 'euchreRound2Name', buttons: [/^Name \w+ trump$/, 'Pass', ...header] },
  { name: 'euchre round 2 stuck dealer', seed: 'euchreRound2Stick', buttons: [/^Name \w+ trump$/, ...header], absent: ['Pass'] },
  { name: 'euchre go alone / with partner', seed: 'euchreLoner', buttons: ['Go alone', 'With partner', ...header] },
  { name: 'spades bidding', seed: 'spadesBid', buttons: [/^\d{1,2}$/, /^Nil/, 'Lock in', ...header] },
  { name: 'hearts passing', seed: 'heartsPass', buttons: [/^Pass (Left|Right|Across)$/, ...header] },
]

for (const c of CASES) {
  for (const size of SIZES) {
    test(`${c.name} at ${size.width}x${size.height}`, async ({ page }) => {
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES[c.seed])
      for (const b of c.buttons) {
        const loc = page.getByRole('button', { name: b, exact: typeof b === 'string' })
        await expect(loc.first(), `${String(b)} appears`).toBeVisible({ timeout: 15_000 })
        // Every match (all three suit buttons, both Pass copies) must be reachable.
        const n = await loc.count()
        for (let i = 0; i < n; i++) {
          const one = loc.nth(i)
          if (await one.isVisible()) await expectReachable(page, one, `${String(b)} #${i}`)
        }
      }
      for (const b of c.absent ?? []) {
        await expect(page.getByRole('button', { name: b, exact: true })).toHaveCount(0)
      }
      if (c.seed === 'spadesBid') {
        const picks = page.locator('.spades-bid__pick')
        await expect(picks, 'bids 1 through 13').toHaveCount(13)
        for (let i = 0; i < 13; i++) await expectReachable(page, picks.nth(i), `bid ${i + 1}`)
      }
      if (
        c.seed === 'euchreRound1Order' ||
        c.seed === 'euchreRound1Pickup' ||
        c.seed === 'euchreRound2Name' ||
        c.seed === 'euchreRound2Stick'
      ) {
        const kitty = page.locator('.euchre-kitty--center-stage')
        const sheet = page.locator('.euchre-table-stage .euchre-trump')
        await expect(kitty, 'kitty is on the table').toBeVisible()
        const kittyBox = await kitty.boundingBox()
        const sheetBox = await sheet.boundingBox()
        expect(kittyBox && sheetBox, 'kitty and sheet boxes').toBeTruthy()
        if (kittyBox && sheetBox) {
          const overlap =
            kittyBox.x < sheetBox.x + sheetBox.width - 1 &&
            sheetBox.x < kittyBox.x + kittyBox.width - 1 &&
            kittyBox.y < sheetBox.y + sheetBox.height - 1 &&
            sheetBox.y < kittyBox.y + kittyBox.height - 1
          expect(overlap, 'kitty stays clear of the sheet').toBe(false)
          // Phones stack the sheet under the kitty. The wide layout
          // puts the sheet beside it, so the vertical lock is the phone one.
          if (size.width < 800) {
            expect(
              kittyBox.y + kittyBox.height,
              'kitty stays above the sheet',
            ).toBeLessThanOrEqual(sheetBox.y + 1)
          }
        }
      }
      const hscroll = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1,
      )
      expect(hscroll, 'no horizontal scroll').toBe(false)
    })
  }
}

for (const size of SIZES) {
  test(`euchre dealer discard at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size)
    await openSeeded(page, FIXTURES.euchreDealerDiscard)
    const cont = page.getByRole('button', { name: 'Continue', exact: true })
    await expect(cont).toBeVisible({ timeout: 15_000 })
    await expectReachable(page, cont, 'Continue')
    await cont.click()
    const sheet = page.getByRole('region', { name: 'Dealer discard' })
    await expect(sheet).toBeVisible()
    await expectReachable(page, sheet, 'Dealer discard')
    const card = page.locator('.table-hand .hand__hit:not([disabled])').last()
    await expect(card, 'a card can be discarded').toBeVisible()
    const cardBox = await card.boundingBox()
    expect(cardBox, 'discard card box').toBeTruthy()
    if (cardBox) {
      // Fanned cards overlap, and the lower corner may leave the screen.
      // The rank at the top of the card is what has to stay tappable.
      expect(cardBox.y, 'discard card top').toBeGreaterThanOrEqual(-1)
      expect(cardBox.y + 28, 'discard card rank').toBeLessThanOrEqual(size.height)
    }
    for (const b of header) {
      await expectReachable(page, page.getByRole('button', { name: b, exact: true }), b)
    }
  })

  test(`euchre hand result at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size)
    await openSeeded(page, FIXTURES.euchreHandResult)
    const next = page.getByRole('button', { name: 'Next hand', exact: true })
    await expect(next).toBeVisible({ timeout: 15_000 })
    await expectReachable(page, next, 'Next hand')
    await expectReachable(page, page.getByRole('button', { name: 'Home', exact: true }), 'Home')
  })

  test(`euchre final standings at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size)
    await openSeeded(page, FIXTURES.euchreFinalHand)
    const finals = page.getByRole('button', { name: 'Final standings', exact: true })
    await expect(finals).toBeVisible({ timeout: 15_000 })
    await expectReachable(page, finals, 'Final standings')
    await finals.click()
    await expectReachable(page, page.getByRole('button', { name: 'Rematch', exact: true }), 'Rematch')
    await expectReachable(page, page.getByRole('button', { name: 'Home', exact: true }), 'Home')
  })
}
