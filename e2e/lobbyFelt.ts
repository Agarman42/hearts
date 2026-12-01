import { expect, type Page } from '@playwright/test'

/** Four chairs sit inside the felt, and the south name is that chair. */
export async function chairsInsideFelt(page: Page) {
  const result = await page.evaluate(() => {
    const felt = document.querySelector('.friends-lobby__felt')
    if (!felt) return null
    const fr = felt.getBoundingClientRect()
    const chairs = [...document.querySelectorAll('.friends-lobby__chair-wrap')].map((el) => {
      const r = el.getBoundingClientRect()
      return {
        pos: [...el.classList].find((c) => c.includes('--')) ?? '',
        inside:
          r.width > 0 &&
          r.height > 0 &&
          r.top >= fr.top - 0.5 &&
          r.left >= fr.left - 0.5 &&
          r.bottom <= fr.bottom + 0.5 &&
          r.right <= fr.right + 0.5,
      }
    })
    const input = document.querySelector(
      '.friends-lobby__chair-wrap--south .friends-lobby__chair-input',
    )
    let hit = false
    if (input) {
      const r = input.getBoundingClientRect()
      const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
      const wrap = input.closest('.friends-lobby__chair-wrap')
      hit = Boolean(top && wrap && (top === input || wrap.contains(top)))
    }
    const deal = document.querySelector('.friends-lobby__actions .btn')
    const dr = deal ? deal.getBoundingClientRect() : null
    return {
      chairs,
      hit,
      scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      dealBottom: dr ? dr.bottom : null,
      innerHeight: window.innerHeight,
    }
  })
  expect(result, 'lobby felt').toBeTruthy()
  if (!result) return
  expect(result.chairs).toHaveLength(4)
  for (const chair of result.chairs) {
    expect(chair.inside, chair.pos).toBe(true)
  }
  expect(result.hit, 'south name hits that chair').toBe(true)
  expect(result.scrollX, 'horizontal scroll').toBeLessThanOrEqual(1)
  if (result.innerHeight >= 844 && result.dealBottom != null) {
    expect(result.dealBottom, 'Deal now stays on a 844-tall phone').toBeLessThanOrEqual(
      result.innerHeight + 1,
    )
  }
}

export async function checkFeltAtSizes(page: Page) {
  for (const vp of [
    { width: 390, height: 844 },
    { width: 390, height: 700 },
    { width: 1280, height: 800 },
  ]) {
    await page.setViewportSize(vp)
    await chairsInsideFelt(page)
  }
}
