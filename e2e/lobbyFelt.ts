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
    const deal =
      document.querySelector('.friends-lobby__actions .btn') ??
      document.querySelector('.friends-lobby__waiting')
    const dr = deal ? deal.getBoundingClientRect() : null
    const south = document.querySelector('.friends-lobby__chair-wrap--south')
    const sr = south ? south.getBoundingClientRect() : null
    const overlapsSouth = (el: Element | null) => {
      if (!el || !sr) return false
      const r = el.getBoundingClientRect()
      const x = Math.min(r.right, sr.right) - Math.max(r.left, sr.left)
      const y = Math.min(r.bottom, sr.bottom) - Math.max(r.top, sr.top)
      return x > 1 && y > 1
    }
    const waitingOverSouth = [...document.querySelectorAll('.friends-lobby__waiting')].some(
      (el) => overlapsSouth(el),
    )
    const actionsOverSouth = overlapsSouth(document.querySelector('.friends-lobby__actions'))
    return {
      chairs,
      hit,
      scrollX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      scrollY: document.documentElement.scrollHeight - document.documentElement.clientHeight,
      dealTop: dr ? dr.top : null,
      dealBottom: dr ? dr.bottom : null,
      dealLeft: dr ? dr.left : null,
      dealRight: dr ? dr.right : null,
      waitingOverSouth,
      actionsOverSouth,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      appHeight: Number.parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue('--app-height'),
      ),
    }
  })
  expect(result, 'lobby felt').toBeTruthy()
  if (!result) return
  expect(result.chairs).toHaveLength(4)
  for (const chair of result.chairs) {
    expect(chair.inside, chair.pos).toBe(true)
  }
  expect(result.hit, 'south name hits that chair').toBe(true)
  expect(result.waitingOverSouth, 'waiting text over south chair').toBe(false)
  expect(result.actionsOverSouth, 'lobby actions over south chair').toBe(false)
  expect(result.scrollX, 'horizontal scroll').toBeLessThanOrEqual(1)
  const ctaMustFit =
    result.innerHeight >= 844 ||
    (result.innerWidth >= 1280 && result.innerHeight >= 800 && result.innerHeight < 844)
  if (ctaMustFit) {
    expect(result.dealTop, 'Deal now or Waiting for the host').not.toBeNull()
    expect(result.dealTop ?? 0, 'call to action top').toBeGreaterThanOrEqual(-1)
    expect(result.dealBottom ?? 0, 'call to action bottom').toBeLessThanOrEqual(result.innerHeight + 1)
    expect(result.dealLeft ?? 0, 'call to action left').toBeGreaterThanOrEqual(-1)
    expect(result.dealRight ?? 0, 'call to action right').toBeLessThanOrEqual(result.innerWidth + 1)
  }
  if (result.innerWidth >= 1280 && result.innerHeight >= 800 && result.innerHeight < 844) {
    // Height is captured once, on load. A resize from 844 leaves that min-height.
    const extra = Math.max(0, (result.appHeight || result.innerHeight) - result.innerHeight)
    expect(result.scrollY, 'vertical scroll').toBeLessThanOrEqual(extra + 1)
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
