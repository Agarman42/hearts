import { expect, test, type Page } from '@playwright/test'
import { appVersionLabel } from './appVersion'
import { checkFeltAtSizes } from './lobbyFelt'

async function box(page: Page, selector: string) {
  const rect = await page.locator(selector).first().boundingBox()
  if (!rect) throw new Error(`missing ${selector}`)
  return rect
}

async function host(page: Page, game: 'Hearts' | 'Spades' | 'Euchre', name: string) {
  await page.goto('./')
  await page.getByRole('button', { name: 'Host friends table' }).click()
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(game) }).click()
  await page.locator('.home-confirm__card').getByRole('button', { name: /^Kitchen/ }).click()
  await page.getByLabel('Your name at the table').fill(name)
  await page.getByRole('button', { name: 'Sit down' }).click()
  await expect(page.locator('.friends-lobby__code')).toBeVisible({ timeout: 20_000 })
  await expect(page.getByRole('button', { name: 'Deal now' })).toBeVisible({ timeout: 20_000 })
  return (await page.locator('.friends-lobby__code').innerText()).trim()
}

test.describe('friends lobby join and seats', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
  })

  test('home stamp, unique names, one bad-code alert, and 44px seats', async ({ browser, page }) => {
    test.setTimeout(60_000)
    await page.goto('./')
    await expect(page.locator('.home__version')).toContainText(appVersionLabel)
    await page.screenshot({ path: '/tmp/mp-ux-shots/pr1-home-390.png' })

    const codeField = page.getByLabel('Room code')
    await expect(codeField).toHaveAttribute('maxlength', '180')
    await expect(codeField).toHaveAttribute('enterkeyhint', 'go')

    const code = await host(page, 'Hearts', 'Ada')
    await checkFeltAtSizes(page)
    await page.setViewportSize({ width: 390, height: 844 })
    const share = page.getByRole('button', { name: 'Share' })
    await expect(share).toHaveClass(/btn--primary/)
    const shareBox = await share.boundingBox()
    expect(shareBox?.height ?? 0).toBeGreaterThanOrEqual(44)
    const shareHit = await share.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      return top === el || el.contains(top)
    })
    expect(shareHit).toBe(true)
    await expect(page.getByText('Computer').first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Deal now' })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'Ada (you, deals)' })).toBeVisible()
    await expect(page.getByRole('status').filter({ hasText: 'open seats play as the computer' })).toBeVisible()

    for (const selector of [
      '.friends-lobby__gear',
      '.friends-lobby__chair-input',
      '.friends-lobby__sit',
    ]) {
      const rect = await box(page, selector)
      expect(rect.height, selector).toBeGreaterThanOrEqual(44)
      expect(rect.width, selector).toBeGreaterThanOrEqual(44)
    }
    await page.screenshot({ path: '/tmp/mp-ux-shots/pr1-lobby-390.png' })

    const guest = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      isMobile: true,
      hasTouch: true,
    })
    const guestPage = await guest.newPage()
    await guestPage.goto(`./?room=${code}&game=hearts`)
    await guestPage.getByLabel('Your name at the table').fill('Ada')
    await guestPage.getByRole('button', { name: 'Sit down' }).click()
    await expect(guestPage.locator('.friends-lobby__code')).toHaveText(code, { timeout: 20_000 })
    await expect(guestPage.getByRole('textbox', { name: 'Rename Ada 2', exact: true })).toHaveValue('Ada 2')
    await expect(guestPage.getByRole('textbox', { name: 'Rename Ada', exact: true })).toHaveValue('Ada')
    await expect(guestPage.getByRole('status').filter({ hasText: 'Ada 2 (you)' })).toBeVisible()
    await expect(guestPage.getByText(/Waiting for .+ to deal/)).toBeVisible()
    await checkFeltAtSizes(guestPage)
    await guestPage.setViewportSize({ width: 390, height: 844 })
    await expect(guestPage.getByText('The host deals when the table is ready.')).toBeVisible()
    await guestPage.screenshot({ path: '/tmp/mp-ux-shots/pr1-join-390.png' })
    await guest.close()

    await page.goto('./?room=ZZZZ&game=hearts')
    await expect(page.getByRole('alert')).toHaveCount(1, { timeout: 15_000 })
    await expect(page.getByRole('alert')).toContainText('No table with that code')
    await expect(page.locator('.friends-lobby__felt')).toHaveCount(0)
    const home = page.getByRole('button', { name: 'Back home' })
    await expect(home).toBeVisible()
    const homeBox = await home.boundingBox()
    expect(homeBox?.height ?? 0).toBeGreaterThanOrEqual(44)
    const homeHit = await home.evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      return top === el || el.contains(top)
    })
    expect(homeHit).toBe(true)
    await page.screenshot({ path: '/tmp/mp-ux-shots/pr1-bad-code-390.png' })
  })

  test('partner buttons are 44px and a desktop lobby does not overflow', async ({ browser, page }) => {
    const code = await host(page, 'Euchre', 'Ada')
    await checkFeltAtSizes(page)
    await page.setViewportSize({ width: 390, height: 844 })
    const guest = await browser.newContext({ viewport: { width: 390, height: 844 } })
    const guestPage = await guest.newPage()
    await guestPage.goto(`./?room=${code}&game=euchre`)
    await guestPage.getByLabel('Your name at the table').fill('Bea')
    await guestPage.getByRole('button', { name: 'Sit down' }).click()
    await expect(guestPage.getByRole('button', { name: /Be Ada's partner|Ada's partner/ })).toBeVisible({
      timeout: 20_000,
    })
    await expect(guestPage.locator('.friends-lobby__partners')).toHaveText('You and North are partners.')
    await expect(guestPage.locator('.friends-lobby__clock-note')).toHaveText('The host sets the turn limit.')
    const partnersHit = await guestPage.locator('.friends-lobby__partners').evaluate((el) => {
      const rect = el.getBoundingClientRect()
      const top = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      return top === el || el.contains(top)
    })
    expect(partnersHit).toBe(true)
    const partner = await box(guestPage, '.friends-lobby__rel-btn')
    expect(partner.height).toBeGreaterThanOrEqual(44)
    expect(partner.width).toBeGreaterThanOrEqual(44)
    await checkFeltAtSizes(guestPage)
    await guest.close()

    await page.setViewportSize({ width: 1280, height: 800 })
    await expect(page.locator('.friends-lobby__code')).toBeVisible()
    const extra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(extra).toBeLessThanOrEqual(1)
    await page.screenshot({ path: '/tmp/mp-ux-shots/pr1-lobby-1280.png' })
  })

  test('a spades guest sees the partner line and a computer seat', async ({ browser, page }) => {
    const code = await host(page, 'Spades', 'Ada')
    await checkFeltAtSizes(page)
    await page.setViewportSize({ width: 390, height: 844 })
    await expect(page.getByText('Computer').first()).toBeVisible()
    const guest = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const guestPage = await guest.newPage()
    await guestPage.goto(`./?room=${code}&game=spades`)
    await guestPage.getByLabel('Your name at the table').fill('Bea')
    await guestPage.getByRole('button', { name: 'Sit down' }).click()
    await expect(guestPage.locator('.friends-lobby__partners')).toHaveText('You and North are partners.', {
      timeout: 20_000,
    })
    const extra = await guestPage.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(extra).toBeLessThanOrEqual(1)
    await guest.close()
  })
})
