import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { appVersion } from './appVersion'

const SHOTS = join(process.cwd(), 'artifacts', appVersion)

async function fastTable(page: Page) {
  await page.addInitScript(() => {
    const key = 'cardtable.prefs.hearts.v3'
    const prev = localStorage.getItem(key)
    const parsed = prev ? (JSON.parse(prev) as Record<string, unknown>) : {}
    localStorage.setItem(
      key,
      JSON.stringify({
        ...parsed,
        gameSpeed: 'instant',
        reduceMotion: true,
        coachTipsEnabled: false,
        soundEnabled: false,
      }),
    )
    localStorage.setItem('cardtable.coach.hearts.v1', '1')
    localStorage.setItem('cardtable.coach.spades.v1', '1')
    localStorage.setItem('cardtable.coach.euchre.v1', '1')
  })
}

async function settleAfterReload(page: Page, name: string) {
  const sit = page.getByRole('button', { name: 'Sit down' })
  if (await sit.isVisible({ timeout: 2500 }).catch(() => false)) {
    await page.getByLabel('Your name at the table').fill(name)
    await sit.click()
  }
}

async function shorten(page: Page, game: 'hearts' | 'spades' | 'euchre') {
  await page.route('**/rooms', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.continue()
      return
    }
    const raw = route.request().postData()
    const body = raw
      ? (JSON.parse(raw) as {
          rules?: {
            hearts?: { raceTo?: number; passCount?: number }
            spades?: { raceTo?: number }
            euchre?: { raceTo?: number }
          }
        })
      : {}
    if (game === 'hearts' && body.rules?.hearts) {
      body.rules.hearts.raceTo = 1
      body.rules.hearts.passCount = 0
    }
    if (game === 'spades' && body.rules?.spades) body.rules.spades.raceTo = 10
    if (game === 'euchre' && body.rules?.euchre) body.rules.euchre.raceTo = 1
    await route.continue({ postData: JSON.stringify(body) })
  })
}

async function poke(page: Page) {
  const skip = page.getByRole('button', { name: 'Skip tips' })
  if (await skip.isVisible().catch(() => false)) await skip.click().catch(() => {})
  const lock = page.getByRole('button', { name: /Lock in/ })
  const pick = page.locator('.spades-bid__pick')
  if ((await lock.count()) > 0 && (await lock.first().isVisible().catch(() => false))) {
    if (await lock.first().isEnabled().catch(() => false)) {
      await lock.first().click().catch(() => {})
      return
    }
    if ((await pick.count()) > 0) {
      await pick.nth(2).click().catch(() => pick.first().click().catch(() => {}))
      return
    }
  }
  const named = page.getByRole('button', {
    name: /^(Pass Left|Pass Right|Pass Across|Keep your cards|Add to hand|Pass|Order up|Pick up|Go alone|With partner)$/,
  })
  if ((await named.count()) > 0 && (await named.first().isEnabled().catch(() => false))) {
    await named.first().click().catch(() => {})
    return
  }
  const suit = page.locator('.euchre-trump__suit-btn')
  if ((await suit.count()) > 0 && (await suit.first().isVisible().catch(() => false))) {
    await suit.first().click().catch(() => {})
    return
  }
  const hit = page.locator('.table-hand button.hand__hit:not([disabled])')
  if ((await hit.count()) > 0) {
    await hit.first().focus()
    await page.keyboard.press('Enter')
  }
}

async function hostAndGuest(
  browser: Browser,
  page: Page,
  game: 'hearts' | 'spades' | 'euchre',
) {
  await page.setViewportSize({ width: 390, height: 844 })
  await fastTable(page)
  await shorten(page, game)
  await page.goto('./')
  await page.getByRole('button', { name: 'Host friends table' }).click()
  const title = game === 'hearts' ? /Hearts/ : game === 'spades' ? /Spades/ : /Euchre/
  await page.getByRole('dialog').getByRole('button', { name: title }).click()
  await page.locator('.home-confirm__card').getByRole('button', { name: /^Kitchen/ }).click()
  await page.getByLabel('Your name at the table').fill('Ada')
  await page.getByRole('button', { name: 'Sit down' }).click()
  await expect(page.locator('.friends-lobby__code')).toBeVisible({ timeout: 20_000 })
  if (game === 'spades') await expect(page.getByText('Race to 10')).toBeVisible()
  const code = (await page.locator('.friends-lobby__code').innerText()).trim()

  const guestCtx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const guest = await guestCtx.newPage()
  await fastTable(guest)
  await guest.goto(`./?room=${code}&game=${game}`)
  await guest.getByLabel('Your name at the table').fill('Ben')
  await guest.getByRole('button', { name: 'Sit down' }).click()
  await expect(guest.getByText(/Waiting for .+ to deal/)).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Deal now' }).click()
  await page.getByRole('button', { name: 'Menu' }).waitFor({ timeout: 20_000 })
  await guest.getByRole('button', { name: 'Menu' }).waitFor({ timeout: 20_000 })
  return { guest, guestCtx, code }
}

async function playUntilRecap(page: Page, guest: Page) {
  const recap = page.getByText('Counted toward your career stats.')
  const started = Date.now()
  while (Date.now() - started < 240_000) {
    if (await recap.isVisible().catch(() => false)) break
    await poke(page)
    await poke(guest)
    await page.waitForTimeout(40)
  }
  await expect(recap).toBeVisible()
  await expect(guest.getByText('Counted toward your career stats.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rematch' })).toBeVisible()
}

async function noteKind(page: Page, room: string): Promise<string | null> {
  return page.evaluate((code) => {
    const raw = localStorage.getItem('cardparlour.onlineCareer.v1')
    if (!raw) return null
    const ledger = JSON.parse(raw) as { lastNote?: Record<string, { kind?: string }> }
    return ledger.lastNote?.[code]?.kind ?? null
  }, room)
}

async function matchesPlayed(page: Page, game: 'hearts' | 'spades' | 'euchre') {
  return page.evaluate((id) => {
    const raw = localStorage.getItem(`cardtable.stats.${id}.v2`)
    if (!raw) return 0
    return (JSON.parse(raw) as { matchesPlayed?: number }).matchesPlayed ?? 0
  }, game)
}

for (const game of ['hearts', 'spades', 'euchre'] as const) {
  test(`online ${game} match counts once after reload and a second tab`, async ({
    browser,
    page,
  }) => {
    test.setTimeout(300_000)
    const { guest, guestCtx, code } = await hostAndGuest(browser, page, game)
    await playUntilRecap(page, guest)
    expect(await matchesPlayed(page, game)).toBe(1)
    expect(await matchesPlayed(guest, game)).toBe(1)
    expect(await noteKind(page, code)).toBe('counted')

    await page.reload()
    await settleAfterReload(page, 'Ada')
    await expect(page.getByText('Counted toward your career stats.')).toBeVisible({
      timeout: 20_000,
    })
    expect(await matchesPlayed(page, game)).toBe(1)

    const other = await page.context().newPage()
    await fastTable(other)
    await other.goto(page.url())
    await settleAfterReload(other, 'Ada')
    await expect(other.getByText('Counted toward your career stats.')).toBeVisible({
      timeout: 20_000,
    })
    expect(await matchesPlayed(page, game)).toBe(1)
    await other.close()

    if (game === 'hearts') {
      mkdirSync(SHOTS, { recursive: true })
      await page.screenshot({ path: join(SHOTS, 'recap-mobile-dark.png') })
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.screenshot({ path: join(SHOTS, 'recap-desktop-dark.png') })
      await page.evaluate(() => {
        const key = 'cardtable.prefs.hearts.v3'
        const prev = localStorage.getItem(key)
        const parsed = prev ? (JSON.parse(prev) as Record<string, unknown>) : {}
        localStorage.setItem(key, JSON.stringify({ ...parsed, feltStyle: 'sand' }))
      })
      await page.emulateMedia({ colorScheme: 'light' })
      await page.setViewportSize({ width: 390, height: 844 })
      await page.reload()
      await settleAfterReload(page, 'Ada')
      await expect(page.getByText('Counted toward your career stats.')).toBeVisible({ timeout: 20_000 })
      await page.screenshot({ path: join(SHOTS, 'recap-mobile-light.png') })
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.screenshot({ path: join(SHOTS, 'recap-desktop-light.png') })
      await page.setViewportSize({ width: 390, height: 844 })
      expect(await matchesPlayed(page, game)).toBe(1)
    }

    await page.getByRole('button', { name: 'Rematch' }).click()
    await expect.poll(async () => noteKind(page, code), { timeout: 20_000 }).toBeNull()
    await expect(page.getByText('Counted toward your career stats.')).toHaveCount(0)
    await expect.poll(async () => noteKind(guest, code), { timeout: 20_000 }).toBeNull()
    await expect(guest.getByText('Counted toward your career stats.')).toHaveCount(0)
    expect(await matchesPlayed(page, game)).toBe(1)
    expect(await matchesPlayed(guest, game)).toBe(1)

    if (game === 'hearts') {
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.screenshot({ path: join(SHOTS, 'new-session-mobile-dark.png') })
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.screenshot({ path: join(SHOTS, 'new-session-desktop-dark.png') })
      await page.emulateMedia({ colorScheme: 'light' })
      await page.screenshot({ path: join(SHOTS, 'new-session-desktop-light.png') })
      await page.setViewportSize({ width: 390, height: 844 })
      await page.screenshot({ path: join(SHOTS, 'new-session-mobile-light.png') })
    }

    await page.getByRole('button', { name: 'Menu' }).click()
    await page.getByRole('button', { name: 'Home · save progress' }).click()
    await expect(page.getByRole('heading', { name: 'Card Parlour' })).toBeVisible()
    await expect(page.locator('.home__version')).toContainText(appVersion)

    if (game === 'hearts') {
      await page.getByRole('button', { name: 'Host friends table' }).click()
      await page.getByRole('dialog').getByRole('button', { name: /Hearts/ }).click()
      await page.locator('.home-confirm__card').getByRole('button', { name: /^Kitchen/ }).click()
      // A name from the match that just ended skips the gate and opens the lobby.
      const nameField = page.getByLabel('Your name at the table')
      const lobbyCode = page.locator('.friends-lobby__code')
      await expect(nameField.or(lobbyCode)).toBeVisible({ timeout: 20_000 })
      if (await nameField.isVisible()) {
        await nameField.fill('Ada')
        await page.getByRole('button', { name: 'Sit down' }).click()
      }
      await expect(lobbyCode).toBeVisible({ timeout: 20_000 })
      await expect(page.locator('.app-version')).toContainText(appVersion)
      await expect(page.getByText('Counted toward your career stats.')).toHaveCount(0)
      const nextCode = (await page.locator('.friends-lobby__code').innerText()).trim()
      expect(await noteKind(page, nextCode)).not.toBe('counted')
      await page.setViewportSize({ width: 390, height: 844 })
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.screenshot({ path: join(SHOTS, 'new-room-mobile-dark.png') })
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.screenshot({ path: join(SHOTS, 'new-room-desktop-dark.png') })
      await page.getByRole('button', { name: /Leave/ }).first().click()
      await expect(page.getByRole('heading', { name: 'Card Parlour' })).toBeVisible()
    }

    await page.getByRole('button', { name: 'Career' }).click()
    await page.getByRole('tab', { name: 'Career', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'All games' })).toBeVisible()
    await expect(page.getByText('Friends').first()).toBeVisible()
    if (game === 'hearts') {
      await page.setViewportSize({ width: 390, height: 844 })
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.screenshot({ path: join(SHOTS, 'stats-mobile-dark.png') })
      await page.emulateMedia({ colorScheme: 'light' })
      await page.screenshot({ path: join(SHOTS, 'stats-mobile-light.png') })
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.screenshot({ path: join(SHOTS, 'stats-desktop-light.png') })
      await page.emulateMedia({ colorScheme: 'dark' })
      await page.screenshot({ path: join(SHOTS, 'stats-desktop-dark.png') })
    }
    await guestCtx.close()
  })
}
