import { expect, test, type Browser, type Page } from '@playwright/test'

async function sit(page: Page, name: string) {
  const field = page.getByLabel('Your name at the table')
  const full = page.getByText(/This table is full/)
  const code = page.locator('.friends-lobby__code')
  await expect(field.or(full).or(code).or(page.getByRole('alert'))).toBeVisible({ timeout: 20_000 })
  if (await full.isVisible().catch(() => false)) return
  if (await field.isVisible().catch(() => false)) {
    await field.fill(name).catch(() => undefined)
    const sitDown = page.getByRole('button', { name: 'Sit down' })
    if (await sitDown.isVisible().catch(() => false)) {
      await sitDown.click({ timeout: 5_000 }).catch(() => undefined)
    }
  }
}

async function hostTable(page: Page, game: 'Hearts' | 'Spades' | 'Euchre') {
  await page.goto('./')
  await page.getByRole('button', { name: 'Host friends table' }).click()
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(game) }).click()
  await page.locator('.home-confirm__card').getByRole('button', { name: /^Kitchen/ }).click()
  await sit(page, 'Ada')
  await expect(page.locator('.friends-lobby__code')).toBeVisible({ timeout: 20_000 })
  return (await page.locator('.friends-lobby__code').innerText()).trim()
}

async function guest(browser: Browser, code: string, name: string, game: string) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await ctx.newPage()
  await page.goto(`./?room=${code}&game=${game}`)
  await sit(page, name)
  return { ctx, page }
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
})

test('a Hearts guest reads their own pass, not the host name', async ({ browser, page }) => {
  test.setTimeout(120_000)
  const sent: string[] = []
  page.on('websocket', (ws) => {
    ws.on('framesent', (frame) => {
      sent.push(typeof frame.payload === 'string' ? frame.payload : '')
    })
  })
  const code = await hostTable(page, 'Hearts')
  const joined = await guest(browser, code, 'Bea', 'hearts')
  await expect(joined.page.getByText(/Waiting for .+ to deal/)).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Deal now' }).click()
  const banner = joined.page.locator('.pass-ui__banner')
  await expect(banner).toBeVisible({ timeout: 20_000 })
  await expect(banner).toHaveText(/Your pass, 3/)
  await expect(banner).not.toContainText('Ada')
  await page.context().setOffline(true)
  await expect(page.getByText('Reconnecting…')).toBeVisible({ timeout: 5_000 })
  await page.waitForTimeout(15_000)
  await expect(page.getByText('Reconnecting…')).toBeVisible()
  await page.context().setOffline(false)
  await expect(page.getByText('Back at the table.')).toBeVisible({ timeout: 15_000 })

  await page.clock.install({ time: Date.now() })
  await page.context().setOffline(true)
  await page.evaluate(() => {
    const Native = window.WebSocket
    window.WebSocket = class extends Native {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols)
        queueMicrotask(() => this.close())
      }
    } as typeof WebSocket
  })
  await page.context().setOffline(false)
  const lost = page.getByText('Lost the table. Check your connection or join again from Home.')
  for (let i = 0; i < 24; i++) {
    if (await lost.isVisible().catch(() => false)) break
    await new Promise((resolve) => setTimeout(resolve, 200))
    await page.clock.fastForward(35_000)
  }
  if (!(await lost.isVisible().catch(() => false))) {
    const text = await page.locator('.connection-banner').allInnerTexts().catch(() => [])
    throw new Error(`stopped banner missing: ${text.join(' | ') || 'no banner'}`)
  }
  await expect(lost).toBeVisible()
  await expect(page.getByText(/Time left/)).toHaveCount(0)
  const stoppedBanner = page.locator('.connection-banner[role="alert"]')
  await expect(stoppedBanner.getByRole('button', { name: 'Try again' })).toBeVisible()
  await expect(stoppedBanner.getByRole('button', { name: 'Home' })).toBeVisible()
  const slot = page.locator('.hand__slot').first()
  await expect(slot).toHaveAttribute('aria-disabled', 'true')
  const before = sent.length
  let blocked = false
  try {
    await slot.click({ timeout: 1_000 })
  } catch {
    blocked = true
  }
  expect(blocked).toBe(true)
  expect(sent.slice(before).filter((payload) => payload.includes('game_action'))).toEqual([])
  await expect(page.locator('.hand__slot--picked-up')).toHaveCount(0)

  const view = page.viewportSize()
  expect(view?.width).toBe(390)
  const bannerBox = await stoppedBanner.boundingBox()
  const handBox = await page.locator('.table-hand').boundingBox()
  const slotBox = await slot.boundingBox()
  expect(bannerBox).not.toBeNull()
  expect(handBox).not.toBeNull()
  expect(slotBox).not.toBeNull()
  expect(bannerBox!.y + bannerBox!.height).toBeLessThanOrEqual(handBox!.y + 0.5)
  expect(bannerBox!.y + bannerBox!.height).toBeLessThanOrEqual(slotBox!.y + 0.5)
  expect(handBox!.y + handBox!.height).toBeLessThanOrEqual((view?.height ?? 844) + 1)
  expect(slotBox!.y + slotBox!.height).toBeLessThanOrEqual((view?.height ?? 844) + 1)
  expect(handBox!.height).toBeGreaterThan(48)
  for (const name of ['Try again', 'Home']) {
    const button = stoppedBanner.getByRole('button', { name })
    await expect(button).toBeVisible()
    await expect(button).toBeEnabled()
    const box = await button.boundingBox()
    expect(box).not.toBeNull()
    expect(box!.height).toBeGreaterThanOrEqual(44)
    expect(box!.width).toBeGreaterThanOrEqual(44)
    expect(box!.y).toBeGreaterThanOrEqual(0)
    expect(box!.y + box!.height).toBeLessThanOrEqual((view?.height ?? 844) + 1)
  }
  const fits = await page.evaluate(
    () => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
  )
  expect(fits).toBe(true)
  await joined.ctx.close()
})

test('a dead network is not a bad room code', async ({ page }) => {
  test.setTimeout(40_000)
  await page.goto('./')
  await page.context().setOffline(true)
  await page.getByLabel('Room code').fill('ZZZZ')
  await page.getByRole('button', { name: 'Join' }).click()
  await sit(page, 'Ada')
  await expect(page.getByText("Can't reach the table server. Check your connection.")).toBeVisible({
    timeout: 20_000,
  })
  await expect(page.getByText(/No table with that code/i)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Back home' })).toBeVisible()
  await expect(page.locator('.friends-lobby__felt')).toHaveCount(0)
})

test('joining after the deal takes a computer chair', async ({ browser, page }) => {
  test.setTimeout(40_000)
  const code = await hostTable(page, 'Hearts')
  await page.getByRole('button', { name: 'Deal now' }).click()
  await page.getByRole('button', { name: 'Menu' }).waitFor({ timeout: 20_000 })
  const joined = await guest(browser, code, 'Bea', 'hearts')
  await expect(joined.page.getByRole('button', { name: 'Menu' })).toBeVisible({ timeout: 20_000 })
  await expect(
    joined.page.getByText('This hand already started. Ask the host for a new table.'),
  ).toHaveCount(0)
  await joined.ctx.close()
})

test('a fifth player sees a full table and no empty chairs', async ({ browser, page }) => {
  test.setTimeout(90_000)
  const code = await hostTable(page, 'Hearts')
  const seats = []
  for (const name of ['Bea', 'Cam', 'Dee']) {
    seats.push(await guest(browser, code, name, 'hearts'))
    await expect(seats[seats.length - 1]!.page.locator('.friends-lobby__code')).toBeVisible({
      timeout: 20_000,
    })
  }
  const extra = await guest(browser, code, 'Eve', 'hearts')
  await expect(extra.page.getByText(/This table is full/)).toBeVisible({ timeout: 20_000 })
  await expect(extra.page.locator('.friends-lobby__felt')).toHaveCount(0)
  await extra.ctx.close()
  for (const seat of seats) await seat.ctx.close()
})

test('Spades lock in stays off until a bid is picked', async ({ page }) => {
  test.setTimeout(40_000)
  await hostTable(page, 'Spades')
  await page.getByRole('button', { name: 'Deal now' }).click()
  const look = page.getByRole('button', { name: 'Look at my cards' })
  const lock = page.getByRole('button', { name: 'Lock in', exact: true })
  await expect(look.or(lock)).toBeVisible({ timeout: 20_000 })
  if (await look.isVisible().catch(() => false)) await look.click()
  await expect(lock).toBeVisible()
  await expect(lock).toBeDisabled()
  const sub = page.locator('.spades-bid__sub')
  await expect(sub).toBeVisible()
  const spacing = await sub.evaluate((el) => {
    const style = getComputedStyle(el)
    return {
      letter: style.letterSpacing,
      word: Number.parseFloat(style.wordSpacing),
      text: el.textContent ?? '',
    }
  })
  expect(spacing.text).toMatch(/Partner \S+/)
  if (spacing.text.includes('pick')) {
    expect(spacing.text).toMatch(/pick 1-13/)
    expect(spacing.text).toMatch(/ or /)
  }
  expect(spacing.letter === 'normal' || Number.parseFloat(spacing.letter) >= 0).toBe(true)
  expect(spacing.word).toBeGreaterThan(1)
  const bodyWord = await page.evaluate(() => Number.parseFloat(getComputedStyle(document.body).wordSpacing))
  expect(bodyWord).toBeGreaterThan(1)
  await page.locator('.spades-bid__pick').first().click()
  await expect(page.getByRole('button', { name: 'Lock in 1' })).toBeEnabled()
})

test('the pass-and-play banner covers the cards', async ({ page }) => {
  test.setTimeout(40_000)
  await page.addInitScript(() => {
    localStorage.setItem(
      'cardtable.prefs.hearts.v3',
      JSON.stringify({
        gameSpeed: 'instant',
        reduceMotion: true,
        coachTipsEnabled: false,
        soundEnabled: false,
        passAndPlay: true,
        humanSeats: { 0: true, 1: true, 2: false, 3: false },
        rules: { passCount: 0 },
      }),
    )
  })
  await page.goto('./')
  await page.locator('.home__game-tile--hearts').click()
  const banner = page.locator('.pass-device')
  const deadline = Date.now() + 20_000
  while (Date.now() < deadline) {
    if (await banner.isVisible().catch(() => false)) break
    const hit = page.locator('.table-hand button.hand__hit:enabled')
    if ((await hit.count()) > 0) {
      await hit.first().focus()
      await page.keyboard.press('Enter')
    }
    await page.waitForTimeout(80)
  }
  await expect(banner).toBeVisible()
  const covered = await page.evaluate(() => {
    const el = document.querySelector('.pass-device')
    if (!el) return false
    const top = document.elementFromPoint(window.innerWidth / 2, 80)
    return top === el || el.contains(top)
  })
  expect(covered).toBe(true)
})
