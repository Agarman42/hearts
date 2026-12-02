import { expect, test, type Page } from '@playwright/test'

async function startSpades(page: Page) {
  await page.locator('.home__game-tile--spades').click()
  const crossGame = page.getByRole('dialog', { name: /Start Spades anyway/i })
  if (await crossGame.isVisible({ timeout: 800 }).catch(() => false)) {
    await crossGame.getByRole('button', { name: 'New table' }).click()
  }
  const skip = page.getByRole('button', { name: 'Skip tips' })
  if (await skip.isVisible({ timeout: 1500 }).catch(() => false)) await skip.click()
}

async function expectMediumChips(page: Page) {
  const sizes: string[] = []
  for (const pos of ['north', 'west', 'east']) {
    const seat = page.locator(`.seat--${pos}`)
    const chip = seat.locator('.seat__diff')
    await expect(chip).toBeVisible()
    await expect(chip).toHaveText('Medium')
    const fontSize = await chip.evaluate((el) => getComputedStyle(el).fontSize)
    sizes.push(fontSize)
    const clipped = await seat.evaluate((el) => {
      const badge = el.querySelector('.seat__diff')
      if (!badge) return true
      const seatBox = el.getBoundingClientRect()
      const badgeBox = badge.getBoundingClientRect()
      return (
        badgeBox.right > seatBox.right + 1 ||
        badgeBox.left < seatBox.left - 1 ||
        badgeBox.bottom > seatBox.bottom + 1 ||
        badgeBox.top < seatBox.top - 1
      )
    })
    expect(clipped, pos).toBe(false)
  }
  // South is the human, so the chip is absent. Swap a computer seat into
  // the south position long enough to read that position's font size.
  const southSize = await page.locator('.seat--west').evaluate((el) => {
    el.classList.remove('seat--west')
    el.classList.add('seat--south')
    const badge = el.querySelector('.seat__diff')
    const size = badge ? getComputedStyle(badge).fontSize : ''
    el.classList.remove('seat--south')
    el.classList.add('seat--west')
    return size
  })
  sizes.push(southSize)
  expect(new Set(sizes).size, `font sizes ${sizes.join(',')}`).toBe(1)
  expect(sizes[0], 'chip size').toBe('11px')
  await expect(page.locator('.seat--south .seat__diff')).toHaveCount(0)
}

test('computer seats say Medium at 11px', async ({ context, page }) => {
  test.setTimeout(45_000)
  await context.addInitScript(() => {
    localStorage.setItem('cardtable.coach.spades.v1', '1')
  })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await startSpades(page)
  await expect(page.locator('.seat--west .seat__diff')).toBeVisible({ timeout: 20_000 })
  await expectMediumChips(page)
  await page.setViewportSize({ width: 1280, height: 800 })
  await expectMediumChips(page)
})
