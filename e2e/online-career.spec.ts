import { expect, test, type Browser, type Page } from '@playwright/test'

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
  const recap = page.getByText('Counted toward career on this phone.')
  const started = Date.now()
  while (Date.now() - started < 240_000) {
    if (await recap.isVisible().catch(() => false)) break
    await poke(page)
    await poke(guest)
    await page.waitForTimeout(40)
  }
  await expect(recap).toBeVisible()
  await expect(guest.getByText('Counted toward career on this phone.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Rematch' })).toBeVisible()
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
    const { guest, guestCtx } = await hostAndGuest(browser, page, game)
    await playUntilRecap(page, guest)
    expect(await matchesPlayed(page, game)).toBe(1)
    expect(await matchesPlayed(guest, game)).toBe(1)

    await page.reload()
    await settleAfterReload(page, 'Ada')
    await expect(page.getByText('Counted toward career on this phone.')).toBeVisible({
      timeout: 20_000,
    })
    expect(await matchesPlayed(page, game)).toBe(1)

    const other = await page.context().newPage()
    await fastTable(other)
    await other.goto(page.url())
    await settleAfterReload(other, 'Ada')
    await expect(other.getByText('Counted toward career on this phone.')).toBeVisible({
      timeout: 20_000,
    })
    expect(await matchesPlayed(page, game)).toBe(1)
    await other.close()

    await page.getByRole('button', { name: 'Leave' }).click()
    await page.getByRole('button', { name: 'Career' }).click()
    await expect(page.getByRole('heading', { name: 'All games' })).toBeVisible()
    await expect(page.getByText('Friends').first()).toBeVisible()
    await guestCtx.close()
  })
}
