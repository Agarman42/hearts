import { errors, expect, test, type Locator, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

type Seeded = { game: 'hearts' | 'spades' | 'euchre'; state: Record<string, unknown> }
const FIXTURES = JSON.parse(
  readFileSync(join(process.cwd(), 'e2e', 'fixtures', 'phone-states.json'), 'utf8'),
) as Record<string, Seeded>

function saveFor(seed: Seeded) {
  return { version: 2, gameId: seed.game, savedAt: Date.now(), state: seed.state }
}

async function openSeeded(page: Page, seed: Seeded, felt?: string) {
  await page.addInitScript(
    ([game, save, cloth]) => {
      localStorage.clear()
      for (const g of ['hearts', 'spades', 'euchre']) localStorage.setItem(`cardtable.coach.${g}.v1`, '1')
      localStorage.setItem('cardtable.coach.passAndPlay.v1', '1')
      localStorage.setItem(
        'cardtable.prefs.hearts.v3',
        JSON.stringify({
          gameSpeed: 'instant',
          soundEnabled: false,
          hapticsEnabled: false,
          autoFinishHand: true,
          ...(cloth ? { feltStyle: cloth } : {}),
        }),
      )
      localStorage.setItem(`cardtable.game.${game}.v2`, JSON.stringify(save))
    },
    [seed.game, saveFor(seed), felt ?? ''] as const,
  )
  await page.goto('./')
  await page.locator(`.home__game-tile--${seed.game}`).first().click()
  await expect(page.locator('.table-screen')).toBeVisible()
}

function shot(page: Page, name: string) {
  const which = process.env.LAYOUT_SHOTS
  if (which !== 'before' && which !== 'after' && which !== 'round2' && which !== 'round3' && which !== 'round4' && which !== 'round5') return Promise.resolve()
  const dir = join(process.cwd(), 'docs', 'releases', '0.3.106', 'layout', which)
  mkdirSync(dir, { recursive: true })
  return page.screenshot({ path: join(dir, name) })
}

async function boxHits(page: Page, subject: string, targets: string) {
  return page.evaluate(
    ([subjectSel, targetSel]) => {
      const a = document.querySelector(subjectSel)?.getBoundingClientRect()
      if (!a || a.width < 1 || a.height < 1) return { missing: true, hits: [] as string[], areas: [] as { name: string; w: number; h: number }[] }
      const hits: string[] = []
      const areas: { name: string; w: number; h: number }[] = []
      for (const el of document.querySelectorAll(targetSel)) {
        const b = el.getBoundingClientRect()
        if (b.width < 1 || b.height < 1) continue
        const style = getComputedStyle(el)
        if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) continue
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
        if (x > 1 && y > 1) {
          const name = (el.getAttribute('aria-label') || el.className.toString()).slice(0, 48)
          hits.push(name)
          areas.push({ name, w: Math.round(x), h: Math.round(y) })
        }
      }
      return { missing: false, hits, areas }
    },
    [subject, targets] as const,
  )
}

async function shown(locator: Locator) {
  if ((await locator.count()) === 0) return false
  return locator.first().isVisible().catch(() => false)
}

async function act(page: Page) {
  const playable = page.locator('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to play"]')
  const discard = page.locator('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to discard"]')
  const passCard = page.locator('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to select"]')
  const skip = page.getByRole('button', { name: 'Skip tips' })
  const cont = page.getByRole('button', { name: /^(Continue|Ready to play|Next hand|Play again|Add to hand)$/ })
  const partner = page.getByRole('button', { name: 'With partner', exact: true })
  const suit = page.getByRole('button', { name: /Name \w+ trump/ })
  const order = page.getByRole('button', { name: /^(Order up|Pick up|Pass)$/ })
  const passDir = page.getByRole('button', { name: /^Pass (Left|Right|Across)$/ })
  const lock = page.getByRole('button', { name: /^Lock in/ })
  const pick = page.locator('.spades-bid__pick').first()
  if (await shown(skip)) await skip.click()
  else if ((await playable.count()) > 0) {
    await playable.first().focus()
    await page.keyboard.press('Enter')
  } else if ((await discard.count()) > 0) {
    await discard.first().focus()
    await page.keyboard.press('Enter')
  } else if ((await passCard.count()) > 0 && (await shown(passDir)) && (await passDir.first().isEnabled())) {
    await passDir.first().click()
  } else if ((await passCard.count()) > 0) {
    await passCard.first().focus()
    await page.keyboard.press('Enter')
  } else if (await shown(cont)) {
    // The recap dismisses itself. A stability wait must not outlive the button.
    await cont.first().click({ timeout: 1500 }).catch((err: unknown) => {
      if (!(err instanceof errors.TimeoutError)) throw err
    })
  } else if (await shown(partner)) await partner.click()
  else if (await shown(suit)) await suit.first().click()
  else if (await shown(order)) await order.first().click()
  else if (await shown(lock)) {
    if (await lock.first().isEnabled()) await lock.first().click()
    else if (await shown(pick)) await pick.click()
  }
}

test.describe('layout 0.3.106', () => {
  test('wood and card back return 200', async ({ page }) => {
    test.setTimeout(90_000)
    const seen: string[] = []
    page.on('response', (res) => {
      const url = res.url()
      if (!/wood\.svg|back\.svg/.test(url)) return
      const type = res.headers()['content-type'] ?? ''
      seen.push(`${res.status()} ${type} ${url}`)
    })
    await openSeeded(page, FIXTURES.euchreRound1Order)
    await expect(page.locator('.table-screen')).toBeVisible()
    await page.waitForTimeout(600)
    const bad = seen.filter(
      (line) => !line.startsWith('200 image/') || line.includes('/assets/textures/') || line.includes('/assets/cards/'),
    )
    console.log(`assets ${JSON.stringify(seen)}`)
    await shot(page, 'assets-table.png')
    expect(seen.some((line) => line.includes('wood.svg')), 'wood.svg was never requested').toBe(true)
    expect(seen.some((line) => line.includes('back.svg')), 'back.svg was never requested').toBe(true)
    expect(bad, 'wood or card back 404').toEqual([])
  })

  test.describe('achievement toast stays off the header', () => {
    for (const size of [
      { width: 360, height: 640 },
      { width: 375, height: 560 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      test(`header controls at ${size.width}x${size.height}`, async ({ page }) => {
        test.setTimeout(90_000)
        await page.setViewportSize(size)
        await openSeeded(page, FIXTURES.euchreRound1Order)
        await page.evaluate(() => {
          const el = document.createElement('div')
          el.className = 'ach-toast ach-toast--gold'
          el.style.animation = 'none'
          el.innerHTML = '<span class="ach-toast__icon">🃏</span><div class="ach-toast__body"><span class="ach-toast__label">Achievement unlocked</span><strong class="ach-toast__title">Dealt In</strong><span class="ach-toast__desc">Complete your first hand.</span></div>'
          document.body.appendChild(el)
        })
        const geom = await boxHits(
          page,
          '.ach-toast',
          '.table-top button',
        )
        console.log(`ach ${size.width} ${JSON.stringify(geom)}`)
        await shot(page, `ach-${size.width}x${size.height}.png`)
        expect(geom.missing, 'toast missing').toBe(false)
        expect(geom.hits, 'toast covers a header control').toEqual([])
        await page.getByRole('button', { name: 'Menu' }).click()
        await expect(page.getByRole('dialog', { name: 'Game menu' })).toBeVisible()
      })
    }
  })

  test.describe('update notice', () => {
    test.use({ serviceWorkers: 'block' })

    test.beforeEach(async ({ page }) => {
      await page.route('**/version.json', (route) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ version: '9.9.9' }),
        }),
      )
    })

    for (const size of [
      { width: 360, height: 640, name: 'phone' },
      { width: 375, height: 560, name: 'phone' },
      { width: 390, height: 844, name: 'phone' },
      { width: 768, height: 1024, name: 'tablet' },
      { width: 1280, height: 800, name: 'desk' },
    ]) {
      test(`table at ${size.width}x${size.height}`, async ({ page }) => {
        test.setTimeout(90_000)
        await page.setViewportSize(size)
        await openSeeded(page, FIXTURES.euchreRound1Order)
        await expect(page.locator('.pwa-tip--update')).toBeVisible()
        const targets =
          size.name === 'desk'
            ? '.match-strip__kicker, .drama-banner, .seat--north, .seat--north .seat__name'
            : size.name === 'tablet'
              ? '.match-strip__kicker, .match-strip__chip'
              : '.match-strip, .seat--north'
        const geom = await boxHits(page, '.pwa-tip--update', targets)
        const hand = await boxHits(
          page,
          '.pwa-tip--update',
          '.table-hand .card, .hand__slot, .table-top button, .table-top__title',
        )
        console.log(`notice ${size.width} ${JSON.stringify(geom)} hand ${JSON.stringify(hand)}`)
        await shot(page, `notice-${size.width}x${size.height}.png`)
        expect(geom.hits, 'notice covers the strip, Scott, chips, or a banner').toEqual([])
        expect(hand.hits, 'notice covers the hand or the header').toEqual([])
        const title = page.locator('.pwa-tip--update .pwa-tip__title')
        await expect(title).toHaveText('Update ready')
        const clipped = await title.evaluate((el) => el.scrollWidth > el.clientWidth + 1)
        expect(clipped, 'notice title is clipped').toBe(false)
      })
    }

    for (const size of [
      { width: 1280, height: 800 },
      { width: 360, height: 640 },
      { width: 375, height: 560 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
    ]) {
      test(`home at ${size.width}x${size.height}`, async ({ page }) => {
        test.setTimeout(60_000)
        await page.setViewportSize(size)
        await page.goto('./')
        const bar = page.locator('.pwa-tip--update')
        await expect(bar, 'update bar never appeared').toBeVisible()
        await expect(page.locator('.home__version')).toBeVisible()
        await expect(page.locator('.home__career')).toBeVisible()
        await expect(page.locator('.home__game-tile--hearts')).toBeVisible()
        await expect(page.locator('.home__game-tile--spades')).toBeVisible()
        await expect(page.locator('.home__game-tile--euchre')).toBeVisible()
        const geom = await boxHits(
          page,
          '.pwa-tip--update',
          '.home__version, .home__career, .home__game-tile--hearts, .home__game-tile--spades, .home__game-tile--euchre',
        )
        const barBox = await bar.boundingBox()
        console.log(`notice home ${size.width}x${size.height} bar ${JSON.stringify(barBox)} ${JSON.stringify(geom)}`)
        await shot(page, `notice-home-${size.width}x${size.height}.png`)
        expect(geom.missing, 'update bar has no box').toBe(false)
        expect(geom.hits, 'notice covers the stamp, a game tile, or career').toEqual([])
        if (size.width >= 800) {
          await page.evaluate(() => {
            const home = document.querySelector('.home') as HTMLElement
            home.scrollTop = home.scrollHeight
          })
          await shot(page, `notice-home-bottom-${size.width}x${size.height}.png`)
          return
        }

        const metrics = await page.evaluate(() => {
          const home = document.querySelector('.home') as HTMLElement
          const bar = document.querySelector('.pwa-tip--update')!.getBoundingClientRect()
          const cs = getComputedStyle(home)
          const felt = document.querySelector('.home__felt')?.getBoundingClientRect()
          return {
            paddingBottom: parseFloat(cs.paddingBottom),
            minHeight: cs.minHeight,
            height: cs.height,
            clientHeight: home.clientHeight,
            scrollHeight: home.scrollHeight,
            barH: Math.round(bar.height),
            barTop: Math.round(bar.top),
            feltH: felt ? Math.round(felt.height) : 0,
          }
        })
        console.log(`notice home pad ${size.width}x${size.height} ${JSON.stringify(metrics)}`)

        const daily = await page.evaluate(() => {
          const home = document.querySelector('.home') as HTMLElement
          const rows = [...document.querySelectorAll('.home__daily-btn')]
          return rows.map((el) => {
            home.scrollTop = 0
            const bar = document.querySelector('.pwa-tip--update')!.getBoundingClientRect()
            const before = el.getBoundingClientRect()
            const need = before.bottom - bar.top
            if (need > 1) home.scrollTop += need
            const after = el.getBoundingClientRect()
            const barNow = document.querySelector('.pwa-tip--update')!.getBoundingClientRect()
            const x = Math.min(after.right, barNow.right) - Math.max(after.left, barNow.left)
            const y = Math.min(after.bottom, barNow.bottom) - Math.max(after.top, barNow.top)
            const name = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 42)
            return {
              name,
              beforeBottom: Math.round(before.bottom),
              afterBottom: Math.round(after.bottom),
              barTop: Math.round(barNow.top),
              overlap: x > 1 && y > 1 ? Math.round(y) : 0,
            }
          })
        })
        console.log(`notice home daily ${size.width}x${size.height} ${JSON.stringify(daily)}`)

        const install = await page.evaluate(() => {
          const home = document.querySelector('.home') as HTMLElement
          home.scrollTop = home.scrollHeight
          const el = document.querySelector('[aria-label="Install this app"]')
          const bar = document.querySelector('.pwa-tip--update')!.getBoundingClientRect()
          if (!el) return { missing: true, overlap: 999, bottom: 0, top: 0, barTop: Math.round(bar.top), text: '' }
          const after = el.getBoundingClientRect()
          const x = Math.min(after.right, bar.right) - Math.max(after.left, bar.left)
          const y = Math.min(after.bottom, bar.bottom) - Math.max(after.top, bar.top)
          return {
            missing: false,
            overlap: x > 1 && y > 1 ? Math.round(y) : 0,
            top: Math.round(after.top),
            bottom: Math.round(after.bottom),
            barTop: Math.round(bar.top),
            text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 48),
          }
        })
        console.log(`notice home install ${size.width}x${size.height} ${JSON.stringify(install)}`)
        await shot(page, `notice-home-bottom-${size.width}x${size.height}.png`)
        expect(metrics.paddingBottom + 0.5, 'home pad rule is shorter than the update bar').toBeGreaterThanOrEqual(
          metrics.barH,
        )
        expect(daily.length, 'daily-hand line is missing').toBeGreaterThan(0)
        expect(
          daily.filter((row) => row.overlap > 0),
          'daily-hand line stays under the update bar',
        ).toEqual([])
        expect(install.missing, 'install card is missing').toBe(false)
        expect(install.text.includes('Install on desktop'), 'install card title').toBe(true)
        expect(install.overlap, 'install card sits under the update bar').toBe(0)
        expect(install.bottom, 'install card bottom is below the bar').toBeLessThanOrEqual(install.barTop + 1)
      })
    }

    test('short phone euchre bid stays playable with the update bar', async ({ page }) => {
      test.setTimeout(240_000)
      const problems: string[] = []
      for (const size of [
        { width: 375, height: 560 },
        { width: 360, height: 640 },
        { width: 375, height: 600 },
        { width: 390, height: 844 },
        { width: 393, height: 852 },
        { width: 414, height: 896 },
        { width: 430, height: 932 },
        { width: 600, height: 800 },
        { width: 650, height: 900 },
        { width: 700, height: 900 },
        { width: 720, height: 900 },
        { width: 768, height: 1024 },
        { width: 560, height: 375 },
        { width: 667, height: 375 },
        { width: 812, height: 375 },
        { width: 844, height: 390 },
        { width: 1024, height: 768 },
      ]) {
        await page.setViewportSize(size)
        await openSeeded(page, FIXTURES.euchreRound1Order)
        await expect(page.locator('.pwa-tip--update'), 'update bar never appeared').toBeVisible()
        await expect(page.locator('.euchre-table-stage')).toBeVisible()
        const sample = await page.evaluate(() => {
          const box = (el: Element | null) => {
            if (!el) return null
            const r = el.getBoundingClientRect()
            if (r.width < 1 || r.height < 1) return null
            return {
              top: Math.round(r.top),
              bottom: Math.round(r.bottom),
              left: Math.round(r.left),
              right: Math.round(r.right),
              h: Math.round(r.height),
            }
          }
          const hit = (a: DOMRect | null, b: DOMRect | null) => {
            if (!a || !b) return null
            const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
            const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
            if (x > 1 && y > 1) return { w: Math.round(x), h: Math.round(y) }
            return null
          }
          const scott = document.querySelector('.seat--north')
          const kitty = document.querySelector('.euchre-kitty')
          const sheet = document.querySelector('.euchre-table-stage')
          const you = document.querySelector('.table-you .spades-hud')
          const youLabel = document.querySelector('.spades-hud__you')
          const bar = document.querySelector('.pwa-tip--update')
          const hand = document.querySelector('.table-hand .card, .hand__slot')
          const scottR = scott?.getBoundingClientRect() ?? null
          const kittyR = kitty?.getBoundingClientRect() ?? null
          const sheetR = sheet?.getBoundingClientRect() ?? null
          const youR = you?.getBoundingClientRect() ?? null
          const barR = bar?.getBoundingClientRect() ?? null
          const handR = hand?.getBoundingClientRect() ?? null
          const labelR = youLabel?.getBoundingClientRect() ?? null
          let youCenter = 'missing'
          if (labelR && labelR.width > 1) {
            const cx = labelR.left + labelR.width / 2
            const cy = labelR.top + labelR.height / 2
            const node = document.elementFromPoint(cx, cy)
            const onScreen = cy >= 0 && cy <= window.innerHeight && cx >= 0 && cx <= window.innerWidth
            youCenter = !onScreen ? 'offscreen' : node ? node.className.toString().slice(0, 48) : 'none'
          }
          const pad = parseFloat(getComputedStyle(document.querySelector('.table-screen')!).paddingBottom)
          const youVis =
            youR && labelR
              ? Math.min(labelR.bottom, window.innerHeight) - Math.max(labelR.top, 0)
              : 0
          const findBtn = (name: string) =>
            [...document.querySelectorAll('.euchre-trump button')].find(
              (b) => (b.textContent || '').replace(/\s+/g, ' ').trim() === name,
            ) ?? null
          const orderEl = findBtn('Order up')
          const passEl = findBtn('Pass')
          const orderR = orderEl?.getBoundingClientRect() ?? null
          const passR = passEl?.getBoundingClientRect() ?? null
          const onScreen = (el: Element | null, r: DOMRect | null, slack = 1) => {
            if (!el || !r || r.width < 1 || r.height < 1) return false
            const st = getComputedStyle(el)
            if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0) return false
            return r.top >= -slack && r.left >= -slack && r.bottom <= window.innerHeight + slack && r.right <= window.innerWidth + slack
          }
          const kittyLabel = document.querySelector('.euchre-kitty__label')
          return {
            pad,
            scott: box(scott),
            kitty: box(kitty),
            sheet: box(sheet),
            you: box(you),
            bar: box(bar),
            hand: box(hand),
            order: box(orderEl),
            pass: box(passEl),
            scottSheet: hit(scottR, sheetR),
            scottKitty: hit(scottR, kittyR),
            barScott: hit(barR, scottR),
            barKitty: hit(barR, kittyR),
            barSheet: hit(barR, sheetR),
            barYou: hit(barR, youR),
            barHand: hit(barR, handR),
            orderYou: hit(orderR, youR),
            passYou: hit(passR, youR),
            orderScott: hit(orderR, scottR),
            passScott: hit(passR, scottR),
            orderKitty: hit(orderR, kittyR),
            passKitty: hit(passR, kittyR),
            orderBar: hit(orderR, barR),
            passBar: hit(passR, barR),
            handYou: hit(handR, youR),
            kittyYou: hit(kittyR, youR),
            orderOn: onScreen(orderEl, orderR),
            passOn: onScreen(passEl, passR),
            scottOn: onScreen(scott, scottR, 0),
            kittyOn: onScreen(kitty, kittyR, 0),
            handOn: onScreen(hand, handR, 0),
            youCenter,
            youLabelSeen: labelR ? Math.round(youVis) : 0,
            youLabelH: labelR ? Math.round(labelR.height) : 0,
            kittyLabelPx: kittyLabel ? Math.round(parseFloat(getComputedStyle(kittyLabel).fontSize) * 100) / 100 : 0,
            kittyLabelText: (kittyLabel?.textContent || '').replace(/\s+/g, ' ').trim(),
          }
        })
        console.log(`bid ${size.width}x${size.height} ${JSON.stringify(sample)}`)
        await shot(page, `euchre-bid-${size.width}x${size.height}.png`)
        if (!sample.scott || !sample.kitty || !sample.sheet || !sample.you) {
          problems.push(`missing ${size.width}x${size.height} ${JSON.stringify(sample)}`)
        }
        if (sample.scottSheet || sample.scottKitty) {
          problems.push(`scott covered ${size.width}x${size.height} ${JSON.stringify({ sheet: sample.scottSheet, kitty: sample.scottKitty })}`)
        }
        if (sample.barScott || sample.barKitty || sample.barSheet || sample.barYou || sample.barHand) {
          problems.push(`bar covered ${size.width}x${size.height} ${JSON.stringify({ scott: sample.barScott, kitty: sample.barKitty, sheet: sample.barSheet, you: sample.barYou, hand: sample.barHand })}`)
        }
        if (!sample.youCenter.includes('spades-hud') || sample.youLabelSeen < sample.youLabelH - 1) {
          problems.push(`you bar hidden ${size.width}x${size.height} ${sample.youCenter} seen ${sample.youLabelSeen}`)
        }
        if (!sample.orderOn || !sample.passOn || !sample.scottOn || !sample.kittyOn || !sample.handOn) {
          problems.push(`bid buttons hidden ${size.width}x${size.height} order ${sample.orderOn} pass ${sample.passOn} scott ${sample.scottOn} kitty ${sample.kittyOn} hand ${sample.handOn} ${JSON.stringify({ order: sample.order, pass: sample.pass, kitty: sample.kitty, hand: sample.hand })}`)
        }
        const landscapeBid = size.height <= 420 || (size.width === 1024 && size.height === 768)
        if (landscapeBid && (sample.handYou || sample.kittyYou)) {
          problems.push(
            `bid stack covered ${size.width}x${size.height} ${JSON.stringify({ handYou: sample.handYou, kittyYou: sample.kittyYou })}`,
          )
        }
        if (
          sample.orderYou || sample.passYou ||
          sample.orderScott || sample.passScott ||
          sample.orderKitty || sample.passKitty ||
          sample.orderBar || sample.passBar
        ) {
          problems.push(
            `bid buttons covered ${size.width}x${size.height} ${JSON.stringify({
              orderYou: sample.orderYou,
              passYou: sample.passYou,
              orderScott: sample.orderScott,
              passScott: sample.passScott,
              orderKitty: sample.orderKitty,
              passKitty: sample.passKitty,
              orderBar: sample.orderBar,
              passBar: sample.passBar,
            })}`,
          )
        }
      }
      expect(problems, 'short phone bid is covered or the You bar is hidden').toEqual([])
    })

    test('tall euchre bid keeps the player bar under the order sheet', async ({ page }) => {
      test.setTimeout(180_000)
      const problems: string[] = []
      for (const size of [
        { width: 390, height: 844 },
        { width: 768, height: 1024 },
        { width: 1024, height: 1366 },
      ]) {
        await page.setViewportSize(size)
        await openSeeded(page, FIXTURES.euchreRound1Order)
        await expect(page.locator('.pwa-tip--update'), 'update bar never appeared').toBeVisible()
        await expect(page.locator('.euchre-table-stage')).toBeVisible()
        const sample = await page.evaluate(() => {
          const box = (sel: string) => {
            const el = document.querySelector(sel)
            if (!el) return null
            const r = el.getBoundingClientRect()
            if (r.width < 1 || r.height < 1) return null
            return {
              top: Math.round(r.top),
              bottom: Math.round(r.bottom),
              left: Math.round(r.left),
              right: Math.round(r.right),
            }
          }
          const hit = (
            a: { top: number; bottom: number; left: number; right: number } | null,
            b: { top: number; bottom: number; left: number; right: number } | null,
          ) => {
            if (!a || !b) return false
            return a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1
          }
          const scott = box('.seat--north')
          const kitty = box('.euchre-kitty')
          const sheet = box('.euchre-table-stage')
          const you = box('.table-you .spades-hud')
          const west = box('.seat--west')
          const east = box('.seat--east')
          const felt = scott && you ? you.top - scott.bottom : 0
          const above = scott && kitty ? kitty.top - scott.bottom : 0
          const below = sheet && you ? you.top - sheet.bottom : 0
          return {
            scott,
            kitty,
            sheet,
            you,
            west,
            east,
            felt,
            above,
            below,
            order: scott && kitty && sheet && you
              ? scott.bottom <= kitty.top + 1 && kitty.bottom <= sheet.top + 1 && sheet.bottom <= you.top + 1
              : false,
            seatHit: hit(kitty, west) || hit(kitty, east) || hit(sheet, west) || hit(sheet, east) || hit(kitty, scott) || hit(sheet, scott),
          }
        })
        if (!sample.scott || !sample.kitty || !sample.sheet || !sample.you) {
          problems.push(`missing ${size.width}x${size.height} ${JSON.stringify(sample)}`)
          continue
        }
        if (!sample.order) {
          problems.push(`order broken ${size.width}x${size.height} ${JSON.stringify(sample)}`)
        }
        if (sample.seatHit) {
          problems.push(`seat covered ${size.width}x${size.height} ${JSON.stringify(sample)}`)
        }
        if (sample.below > 24) {
          problems.push(
            `player detached ${size.width}x${size.height} below ${sample.below} above ${sample.above} felt ${sample.felt}`,
          )
        }
        if (size.width >= 768 && sample.west && sample.east) {
          const westH = sample.west.bottom - sample.west.top
          const eastH = sample.east.bottom - sample.east.top
          if (westH < 140 || eastH < 140) {
            problems.push(
              `side seat collapsed ${size.width}x${size.height} west ${westH} east ${eastH}`,
            )
          }
        }
      }
      expect(problems, 'tall bid stack detaches the player bar or covers a seat').toEqual([])
    })

    test('euchre phone lead info stays visible and clear with the update bar', async ({ page }) => {
      test.setTimeout(240_000)
      const problems: string[] = []
      for (const size of [
        { width: 360, height: 640 },
        { width: 375, height: 560 },
        { width: 390, height: 844 },
        { width: 768, height: 1024 },
      ]) {
        await page.setViewportSize(size)
        await openSeeded(page, FIXTURES.euchreRound1Order)
        await expect(page.locator('.pwa-tip--update'), `update bar never appeared at ${size.width}`).toBeVisible()
        const deadline = Date.now() + 70_000
        let sawLead = false
        let sawPills = false
        let sawOne = false
        while (Date.now() < deadline && !(sawLead && sawPills && (size.width !== 768 || sawOne))) {
          const sample = await page.evaluate(() => {
            const yourTurn = Boolean(
              document.querySelector('.table-screen--euchre.table-screen--your-turn:not(.table-screen--euchre-bid)'),
            )
            if (!yourTurn) return { yourTurn: false as const }
            const boxOf = (el: Element | null) => {
              if (!el) return null
              const r = el.getBoundingClientRect()
              if (r.width < 1 || r.height < 1) return null
              return {
                top: Math.round(r.top),
                bottom: Math.round(r.bottom),
                left: Math.round(r.left),
                right: Math.round(r.right),
                w: Math.round(r.width),
                h: Math.round(r.height),
              }
            }
            const hitsOf = (el: Element | null, sel: string) => {
              const hits: { name: string; w: number; h: number }[] = []
              if (!el) return hits
              const a = el.getBoundingClientRect()
              if (a.width < 1 || a.height < 1) return hits
              const stA = getComputedStyle(el)
              if (stA.visibility === 'hidden' || stA.display === 'none' || Number(stA.opacity) === 0) return hits
              for (const node of document.querySelectorAll(sel)) {
                if (node === el || el.contains(node) || node.contains(el)) continue
                const b = node.getBoundingClientRect()
                if (b.width < 1 || b.height < 1) continue
                const st = getComputedStyle(node)
                if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0) continue
                const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
                const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
                if (x > 1 && y > 1) {
                  hits.push({
                    name: (node.getAttribute('aria-label') || (node as HTMLElement).className.toString()).slice(0, 42),
                    w: Math.round(x),
                    h: Math.round(y),
                  })
                }
              }
              return hits
            }
            const blockers = '.your-turn-banner, .table-you .spades-hud, .undo-play-btn, .hand__slot, [data-trick-card], [data-trick-card] .card__corner--br, .table-you .status-bar'
            const line = document.querySelector('.table-grid__center > .spades-status')
            const text = (line?.textContent || '').replace(/\s+/g, ' ').trim()
            const cards = document.querySelectorAll('[data-trick-card]').length
            const pills = [...document.querySelectorAll('.trick__lead, .trick__winning')]
            const status = document.querySelector('.trick__status')
            const leadReady = Boolean(line) && cards === 0 && /^You lead/i.test(text)
            const pillReady = pills.length > 0 && cards > 0
            const bar = document.querySelector('.pwa-tip--update')
            const hand = document.querySelector('.table-hand .card, .hand__slot')
            const trick = document.querySelector('[data-trick-card]')
            const hitPair = (a: Element | null, b: Element | null) => {
              if (!a || !b) return null
              const ar = a.getBoundingClientRect()
              const br = b.getBoundingClientRect()
              if (ar.width < 1 || br.width < 1) return null
              const x = Math.min(ar.right, br.right) - Math.max(ar.left, br.left)
              const y = Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top)
              if (x > 1 && y > 1) return { w: Math.round(x), h: Math.round(y) }
              return null
            }
            return {
              yourTurn: true as const,
              cards,
              leadReady,
              pillReady,
              barHand: hitPair(bar, hand),
              barTrick: trick ? hitPair(bar, trick) : null,
              lead: leadReady
                ? {
                    text,
                    vis: getComputedStyle(line!).visibility,
                    box: boxOf(line),
                    turn: boxOf(document.querySelector('.your-turn-banner')),
                    you: boxOf(document.querySelector('.table-you .spades-hud, .table-you .status-bar')),
                    felt: boxOf(document.querySelector('.trick__felt')),
                    north: boxOf(document.querySelector('.seat--north')),
                    hits: hitsOf(line, blockers),
                  }
                : null,
              pills: pillReady
                ? {
                    vis: status ? getComputedStyle(status).visibility : 'missing',
                    status: boxOf(status),
                    corner: boxOf(document.querySelector('[data-trick-card] .card__corner--br')),
                    turn: boxOf(document.querySelector('.your-turn-banner')),
                    you: boxOf(document.querySelector('.table-you .spades-hud, .table-you .status-bar')),
                    hits: pills.flatMap((el) => hitsOf(el, blockers)),
                  }
                : null,
            }
          })
          if (sample.yourTurn && sample.leadReady && sample.lead && !sawLead) {
            sawLead = true
            console.log(`euchre phone lead bar ${size.width}x${size.height} ${JSON.stringify(sample.lead)} handBar ${JSON.stringify(sample.barHand)}`)
            await shot(page, `euchre-lead-bar-${size.width}x${size.height}.png`)
            const above = sample.lead.box && sample.lead.turn ? sample.lead.box.bottom <= sample.lead.turn.top + 1 : false
            if (sample.lead.vis !== 'visible' || sample.lead.hits.length > 0 || !above || sample.barHand) {
              problems.push(`lead bar ${size.width}x${size.height} above ${above} ${JSON.stringify(sample.lead)} handBar ${JSON.stringify(sample.barHand)}`)
            }
          }
          if (sample.yourTurn && sample.pillReady && sample.pills && !sawPills) {
            sawPills = true
            console.log(`euchre phone pills bar ${size.width}x${size.height} ${JSON.stringify(sample.pills)} trickBar ${JSON.stringify(sample.barTrick)}`)
            await shot(page, `euchre-pills-bar-${size.width}x${size.height}.png`)
            if (sample.pills.vis !== 'visible' || sample.pills.hits.length > 0 || sample.barTrick || sample.barHand) {
              problems.push(`pills bar ${size.width}x${size.height} ${JSON.stringify(sample.pills)} trickBar ${JSON.stringify(sample.barTrick)} handBar ${JSON.stringify(sample.barHand)}`)
            }
          }
          if (
            size.width === 768 &&
            sample.yourTurn &&
            sample.pillReady &&
            sample.cards === 1 &&
            sample.pills &&
            !sawOne
          ) {
            sawOne = true
            console.log(`euchre phone pills bar one ${size.width}x${size.height} ${JSON.stringify(sample.pills)}`)
            await shot(page, `euchre-pills-bar-${size.width}x${size.height}-c1.png`)
            if (sample.pills.vis !== 'visible' || sample.pills.hits.length > 0) {
              problems.push(`one card pills bar ${size.width}x${size.height} ${JSON.stringify(sample.pills)}`)
            }
          }
          if (sawLead && sawPills && (size.width !== 768 || sawOne)) break
          await act(page)
          await page.waitForTimeout(size.width === 768 && !sawOne ? 16 : 40)
        }
        if (!sawLead) problems.push(`You lead never showed with the bar at ${size.width}x${size.height}`)
        if (!sawPills) problems.push(`pills never showed with the bar at ${size.width}x${size.height}`)
        if (size.width === 768 && !sawOne) problems.push('one card pills never showed with the bar at 768')
      }
      expect(problems, 'euchre lead info with the update bar is hidden or covered').toEqual([])
    })
  })

  test('mid width euchre bid stays playable without the update bar', async ({ page }) => {
    test.setTimeout(240_000)
    const problems: string[] = []
    for (const size of [
      { width: 375, height: 560 },
      { width: 360, height: 640 },
      { width: 375, height: 600 },
      { width: 390, height: 844 },
      { width: 393, height: 852 },
      { width: 414, height: 896 },
      { width: 430, height: 932 },
      { width: 600, height: 800 },
      { width: 650, height: 900 },
      { width: 700, height: 900 },
      { width: 720, height: 900 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES.euchreRound1Order)
      if (await page.locator('.pwa-tip--update').count()) {
        problems.push(`bar showed ${size.width}x${size.height}`)
        continue
      }
      await expect(page.locator('.euchre-table-stage')).toBeVisible()
      const sample = await page.evaluate(() => {
        const hit = (a: DOMRect | null, b: DOMRect | null) => {
          if (!a || !b) return null
          const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
          const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
          if (x > 1 && y > 1) return { w: Math.round(x), h: Math.round(y) }
          return null
        }
        const box = (el: Element | null) => {
          if (!el) return null
          const r = el.getBoundingClientRect()
          return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: Math.round(r.height) }
        }
        const findBtn = (name: string) =>
          [...document.querySelectorAll('.euchre-trump button')].find(
            (b) => (b.textContent || '').replace(/\s+/g, ' ').trim() === name,
          ) ?? null
        const orderEl = findBtn('Order up')
        const passEl = findBtn('Pass')
        const orderR = orderEl?.getBoundingClientRect() ?? null
        const passR = passEl?.getBoundingClientRect() ?? null
        const youR = document.querySelector('.table-you .spades-hud')?.getBoundingClientRect() ?? null
        const scottR = document.querySelector('.seat--north')?.getBoundingClientRect() ?? null
        const kittyR = document.querySelector('.euchre-kitty')?.getBoundingClientRect() ?? null
        const fully = (r: DOMRect | null) =>
          Boolean(r && r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth && r.height > 1)
        return {
          order: box(orderEl),
          pass: box(passEl),
          you: box(document.querySelector('.table-you .spades-hud')),
          orderYou: hit(orderR, youR),
          passYou: hit(passR, youR),
          orderScott: hit(orderR, scottR),
          passScott: hit(passR, scottR),
          orderKitty: hit(orderR, kittyR),
          passKitty: hit(passR, kittyR),
          orderOn: fully(orderR),
          passOn: fully(passR),
        }
      })
      console.log(`bid nobar ${size.width}x${size.height} ${JSON.stringify(sample)}`)
      if (!sample.orderOn || !sample.passOn || sample.orderYou || sample.passYou || sample.orderScott || sample.passScott || sample.orderKitty || sample.passKitty) {
        problems.push(`nobar bid ${size.width}x${size.height} ${JSON.stringify(sample)}`)
      }
    }
    expect(problems, 'mid width bid is covered without the update bar').toEqual([])
  })

  test('info toast stays off the header and says You pass', async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width: 375, height: 560 })
    await openSeeded(page, FIXTURES.euchreRound1Order)
    await page.getByRole('button', { name: 'Pass', exact: true }).click()
    const toast = page.locator('.toast')
    await expect(toast).toBeVisible()
    await toast.evaluate((el) => {
      const node = el as HTMLElement
      node.style.animation = 'none'
      node.style.opacity = '1'
    })
    const text = (await toast.innerText()).replace(/\s+/g, ' ')
    console.log(`toast text ${text}`)
    await shot(page, 'toast-375x560.png')
    const geom = await boxHits(page, '.toast', '.table-top button, .table-top__title')
    console.log(`toast hits ${JSON.stringify(geom)}`)
    expect(text).not.toMatch(/You bids|You leads|You passes|You picks/)
    expect(geom.hits, 'toast covers the header').toEqual([])
  })

  test('spades undo row stays off the HUD', async ({ page }) => {
    test.setTimeout(120_000)
    for (const size of [
      { width: 360, height: 640 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES.spadesBid)
      const deadline = Date.now() + 70_000
      let saw = false
      while (Date.now() < deadline && !saw) {
        const undo = page.locator('.undo-play-btn')
        if (await shown(undo)) {
          const geom = await boxHits(page, '.undo-play-btn', '.spades-hud__score, .spades-hud__chip, .your-turn-banner')
          const turn = await boxHits(page, '.your-turn-banner', '.spades-hud__score, .spades-hud__chip')
          console.log(`spades undo ${size.width} ${JSON.stringify({ undo: geom, turn })}`)
          await shot(page, `spades-undo-${size.width}x${size.height}.png`)
          expect(geom.hits.filter((h) => !h.includes('your-turn')), 'undo covers the HUD').toEqual([])
          expect(turn.hits, 'your turn covers the HUD').toEqual([])
          saw = true
          break
        }
        await act(page)
        await page.waitForTimeout(40)
      }
      expect(saw, `undo never showed at ${size.width}`).toBe(true)
    }
  })

  test('hearts pass button stays off the hand', async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width: 375, height: 560 })
    await openSeeded(page, FIXTURES.heartsPass)
    const button = page.getByRole('button', { name: /^Pass (Left|Right|Across)$/ })
    await expect(button).toBeVisible()
    const geom = await page.evaluate(() => {
      const btn = document.querySelector('.pass-ui__cta')!.getBoundingClientRect()
      const slots = [...document.querySelectorAll('.hand__slot')].map((el) => el.getBoundingClientRect())
      const hits = slots.filter((b) => {
        const x = Math.min(btn.right, b.right) - Math.max(btn.left, b.left)
        const y = Math.min(btn.bottom, b.bottom) - Math.max(btn.top, b.top)
        return x > 1 && y > 1
      })
      const viewH = window.innerHeight
      const viewW = window.innerWidth
      return {
        btnTop: Math.round(btn.top),
        btnBottom: Math.round(btn.bottom),
        handTop: slots.length ? Math.round(Math.min(...slots.map((b) => b.top))) : null,
        offscreen: btn.bottom > viewH + 1 || btn.right > viewW + 1 || btn.top < -1,
        hits: hits.length,
      }
    })
    const banner = await boxHits(page, '.pass-ui__banner', '.table-top__title, .table-top button')
    const round = await boxHits(page, '.pass-ui__round', '.table-top__title')
    const roundStrip = await boxHits(page, '.pass-ui__round', '.match-strip')
    const strip = (await page.locator('.match-strip').innerText()).replace(/\s+/g, ' ')
    console.log(`pass ${JSON.stringify(geom)} banner ${JSON.stringify(banner)} round ${JSON.stringify(round)} stripHit ${JSON.stringify(roundStrip)} strip ${strip}`)
    await shot(page, 'hearts-pass-375x560.png')
    expect(geom.hits, 'pass button covers the hand').toBe(0)
    expect(geom.offscreen, 'pass button is off screen').toBe(false)
    expect(banner.hits, 'pass banner covers the title').toEqual([])
    expect(round.missing, 'hand badge is missing').toBe(false)
    expect(round.hits, 'hand badge covers the title').toEqual([])
    expect(roundStrip.missing, 'hand badge is missing').toBe(false)
    expect(roundStrip.hits, 'hand badge covers the stats strip').toEqual([])
    expect(strip, 'hand number left the match strip').toMatch(/Hand/i)
  })

  test('hearts fan does not cover undo', async ({ page }) => {
    test.setTimeout(120_000)
    await page.setViewportSize({ width: 375, height: 560 })
    await openSeeded(page, FIXTURES.heartsPass)
    const deadline = Date.now() + 80_000
    let saw = false
    while (Date.now() < deadline && !saw) {
      if (await shown(page.locator('.undo-play-btn'))) {
        const geom = await boxHits(page, '.hand__slot', '.undo-play-btn, .your-turn-banner')
        console.log(`hearts undo ${JSON.stringify(geom)}`)
        await shot(page, 'hearts-turn-375x560.png')
        expect(geom.hits, 'hand covers undo or your turn').toEqual([])
        saw = true
        break
      }
      await act(page)
      await page.waitForTimeout(40)
    }
    expect(saw, 'hearts undo never showed').toBe(true)
  })

  test('desktop lead and winning pills stay off the YOU bar', async ({ page }) => {
    test.setTimeout(240_000)
    const problems: string[] = []
    for (const game of ['hearts', 'spades', 'euchre'] as const) {
      const seed = game === 'hearts' ? FIXTURES.heartsPass : game === 'spades' ? FIXTURES.spadesBid : FIXTURES.euchreRound1Order
      for (const width of [1024, 1280]) {
        await page.setViewportSize({ width, height: width === 1024 ? 768 : 800 })
        await openSeeded(page, seed)
        const deadline = Date.now() + 50_000
        let saw = false
        let sawYouLead = false
        const seenCards = new Set<number>()
        while (Date.now() < deadline && !saw) {
          if (game === 'euchre' && !sawYouLead) {
            const lead = await page.evaluate(() => {
              const el = document.querySelector('.table-grid__center > .spades-status') as HTMLElement | null
              const text = (el?.textContent || '').replace(/\s+/g, ' ').trim()
              const cards = document.querySelectorAll('[data-trick-card]').length
              const bidding = Boolean(document.querySelector('.table-screen--euchre-bid'))
              if (!el || bidding || cards > 0 || !/^You lead/i.test(text)) return { ready: false as const }
              const a = el.getBoundingClientRect()
              const hits: { name: string; w: number; h: number }[] = []
              for (const node of document.querySelectorAll('.spades-hud, .table-you .status-bar, .your-turn-banner')) {
                const b = node.getBoundingClientRect()
                if (b.width < 1 || b.height < 1) continue
                const st = getComputedStyle(node)
                if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0) continue
                const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
                const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
                if (x > 1 && y > 1) {
                  hits.push({
                    name: (node.getAttribute('aria-label') || node.className.toString()).slice(0, 40),
                    w: Math.round(x),
                    h: Math.round(y),
                  })
                }
              }
              const you = document.querySelector('.table-you .status-bar')?.getBoundingClientRect()
              return {
                ready: true as const,
                text,
                vis: getComputedStyle(el).visibility,
                top: Math.round(a.top),
                bottom: Math.round(a.bottom),
                youTop: you ? Math.round(you.top) : null,
                youBottom: you ? Math.round(you.bottom) : null,
                hits,
              }
            })
            if (lead.ready) {
              sawYouLead = true
              console.log(`desktop you lead ${width} ${JSON.stringify(lead)}`)
              await shot(page, `euchre-you-lead-${width}.png`)
              if (lead.vis !== 'visible' || lead.hits.length > 0) problems.push(`you lead ${width} ${JSON.stringify(lead)}`)
            }
          }
          if (game === 'euchre') {
            const frame = await page.evaluate(() => {
              const trick = document.querySelector('.trick')
              if (!trick || trick.classList.contains('trick--collect')) return { ready: false as const }
              const live = (el: Element) => {
                const st = getComputedStyle(el)
                return st.visibility !== 'hidden' && st.display !== 'none' && Number(st.opacity) > 0.9 && !el.classList.contains('trick__play--hidden')
              }
              const round = (el: Element) => {
                const r = el.getBoundingClientRect()
                return {
                  top: Math.round(r.top),
                  bottom: Math.round(r.bottom),
                  left: Math.round(r.left),
                  right: Math.round(r.right),
                  w: Math.round(r.width),
                  h: Math.round(r.height),
                }
              }
              const overlap = (a: DOMRect, b: DOMRect) => {
                const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
                const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
                if (x > 1 && y > 1) return { w: Math.round(x), h: Math.round(y) }
                return null
              }
              const plays = [...document.querySelectorAll('[data-trick-card]')].filter(live)
              const pills = [...document.querySelectorAll('.trick__lead, .trick__winning')].filter(live)
              if (plays.length === 0 || pills.length === 0) return { ready: false as const }
              const faces = plays
                .map((play) => ({ play, face: play.querySelector('.card') }))
                .filter((row): row is { play: Element; face: Element } => Boolean(row.face) && live(row.face!))
              const faceHits = pills.flatMap((pill) => {
                const a = pill.getBoundingClientRect()
                return faces.flatMap(({ play, face }) => {
                  const area = overlap(a, face.getBoundingClientRect())
                  return area
                    ? [{ pill: pill.className.toString().slice(0, 24), id: play.getAttribute('data-trick-card'), ...area }]
                    : []
                })
              })
              const youNodes = [...document.querySelectorAll('.spades-hud, .table-you .status-bar')].filter(live)
              const youHits = pills.flatMap((pill) => {
                const a = pill.getBoundingClientRect()
                return youNodes.flatMap((node) => {
                  const area = overlap(a, node.getBoundingClientRect())
                  return area ? [{ name: (node.getAttribute('aria-label') || node.className.toString()).slice(0, 32), ...area }] : []
                })
              })
              const corners = plays.flatMap((play) => [...play.querySelectorAll('.card__corner--br, .card__corner--tl')])
              const cornerHits = pills.flatMap((pill) => {
                const a = pill.getBoundingClientRect()
                return corners.flatMap((corner) => {
                  const area = overlap(a, corner.getBoundingClientRect())
                  return area ? [area] : []
                })
              })
              const felt = document.querySelector('.trick__felt')
              return {
                ready: true as const,
                cards: plays.length,
                faceHits,
                youHits,
                cornerHits,
                pills: pills.map(round),
                faces: faces.map(({ play, face }) => ({
                  id: play.getAttribute('data-trick-card'),
                  seat: play.getAttribute('data-trick-seat'),
                  ...round(face),
                })),
                felt: felt ? round(felt) : null,
                status: round(document.querySelector('.trick__status')!),
              }
            })
            if (frame.ready && frame.cards >= 1 && frame.cards <= 4 && !seenCards.has(frame.cards)) {
              seenCards.add(frame.cards)
              console.log(`pills euchre ${width} c${frame.cards} ${JSON.stringify(frame)}`)
              await shot(page, `pills-euchre-${width}-c${frame.cards}.png`)
              if (frame.faceHits.length > 0 || frame.youHits.length > 0 || frame.cornerHits.length > 0) {
                problems.push(
                  `euchre ${width} c${frame.cards} face ${JSON.stringify(frame.faceHits)} you ${JSON.stringify(frame.youHits)} index ${JSON.stringify(frame.cornerHits)}`,
                )
              }
            }
            if (seenCards.size === 4) {
              saw = true
              break
            }
            await act(page)
            await page.waitForTimeout(16)
            continue
          }
          const count = await page.locator('.trick__lead, .trick__winning').count()
          if (count > 0) {
            const geom = await boxHits(page, '.trick__status', '.spades-hud, .table-you .status-bar')
            const corners = await boxHits(page, '.trick__status', '[data-trick-card] .card__corner--br, [data-trick-card] .card__corner--tl')
            const boxes = await page.evaluate(() => {
              const round = (el: Element | null) => {
                if (!el) return null
                const r = el.getBoundingClientRect()
                return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }
              }
              return {
                status: round(document.querySelector('.trick__status')),
                corner: round(document.querySelector('[data-trick-card] .card__corner--br')),
                card: round(document.querySelector('[data-trick-card]')),
                you: round(document.querySelector('.table-you .status-bar')),
              }
            })
            const dim = await page.locator('.trick__winning').evaluateAll((els) =>
              els.map((el) => Number(getComputedStyle(el).opacity)),
            )
            console.log(`pills ${game} ${width} ${JSON.stringify(geom)} corners ${JSON.stringify(corners)} boxes ${JSON.stringify(boxes)} dim ${JSON.stringify(dim)}`)
            await shot(page, `pills-${game}-${width}.png`)
            expect(geom.hits, `${game} pills cover the YOU bar`).toEqual([])
            expect(dim.every((n) => n > 0.9), `${game} winning pill is dim`).toBe(true)
            saw = true
            break
          }
          await act(page)
          await page.waitForTimeout(40)
        }
        expect(saw, `${game} pills never showed at ${width}`).toBe(true)
        if (game === 'euchre' && !sawYouLead) problems.push(`You lead never showed at ${width}`)
        if (game === 'euchre' && seenCards.size < 4) problems.push(`euchre ${width} saw cards ${[...seenCards].sort().join(',')}`)
      }
    }
    expect(problems, 'euchre lead line or pills cover the YOU bar, a card face, or a card index').toEqual([])
  })

  test('euchre phone lead info stays visible and clear', async ({ page }) => {
    test.setTimeout(240_000)
    const problems: string[] = []
    for (const size of [
      { width: 360, height: 640 },
      { width: 375, height: 560 },
      { width: 390, height: 844 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES.euchreRound1Order)
      const deadline = Date.now() + 70_000
      let sawLead = false
      let sawPills = false
      let sawOne = false
      while (Date.now() < deadline && !(sawLead && sawPills && (size.width !== 768 || sawOne))) {
        const sample = await page.evaluate(() => {
          const yourTurn = Boolean(
            document.querySelector('.table-screen--euchre.table-screen--your-turn:not(.table-screen--euchre-bid)'),
          )
          if (!yourTurn) return { yourTurn: false as const }
          const boxOf = (el: Element | null) => {
            if (!el) return null
            const r = el.getBoundingClientRect()
            if (r.width < 1 || r.height < 1) return null
            return {
              top: Math.round(r.top),
              bottom: Math.round(r.bottom),
              left: Math.round(r.left),
              right: Math.round(r.right),
              w: Math.round(r.width),
              h: Math.round(r.height),
            }
          }
          const hitsOf = (el: Element | null, sel: string) => {
            const hits: { name: string; w: number; h: number }[] = []
            if (!el) return hits
            const a = el.getBoundingClientRect()
            if (a.width < 1 || a.height < 1) return hits
            for (const node of document.querySelectorAll(sel)) {
              if (node === el || el.contains(node) || node.contains(el)) continue
              const b = node.getBoundingClientRect()
              if (b.width < 1 || b.height < 1) continue
              const st = getComputedStyle(node)
              if (st.visibility === 'hidden' || st.display === 'none' || Number(st.opacity) === 0) continue
              const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
              const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
              if (x > 1 && y > 1) {
                hits.push({
                  name: (node.getAttribute('aria-label') || (node as HTMLElement).className.toString()).slice(0, 42),
                  w: Math.round(x),
                  h: Math.round(y),
                })
              }
            }
            return hits
          }
          const blockers = '.your-turn-banner, .table-you .spades-hud, .undo-play-btn, .hand__slot, [data-trick-card], [data-trick-card] .card__corner--br, .table-you .status-bar'
          const line = document.querySelector('.table-grid__center > .spades-status')
          const text = (line?.textContent || '').replace(/\s+/g, ' ').trim()
          const cards = document.querySelectorAll('[data-trick-card]').length
          const pills = [...document.querySelectorAll('.trick__lead, .trick__winning')]
          const status = document.querySelector('.trick__status')
          const leadReady = Boolean(line) && cards === 0 && /^You lead/i.test(text)
          const pillReady = pills.length > 0 && cards > 0
          return {
            yourTurn: true as const,
            cards,
            leadReady,
            pillReady,
            lead: leadReady
              ? {
                  text,
                  vis: getComputedStyle(line!).visibility,
                  box: boxOf(line),
                  turn: boxOf(document.querySelector('.your-turn-banner')),
                  hits: hitsOf(line, blockers),
                }
              : null,
            pills: pillReady
              ? {
                  vis: status ? getComputedStyle(status).visibility : 'missing',
                  status: boxOf(status),
                  corner: boxOf(document.querySelector('[data-trick-card] .card__corner--br')),
                  turn: boxOf(document.querySelector('.your-turn-banner')),
                  hits: pills.flatMap((el) => hitsOf(el, blockers)),
                }
              : null,
          }
        })
        if (sample.yourTurn && sample.leadReady && sample.lead && !sawLead) {
          sawLead = true
          console.log(`euchre phone lead ${size.width}x${size.height} ${JSON.stringify(sample.lead)}`)
          await shot(page, `euchre-lead-${size.width}x${size.height}.png`)
          if (sample.lead.vis !== 'visible' || sample.lead.hits.length > 0) {
            problems.push(`lead ${size.width}x${size.height} ${JSON.stringify(sample.lead)}`)
          }
        }
        if (sample.yourTurn && sample.pillReady && sample.pills && !sawPills) {
          sawPills = true
          console.log(`euchre phone pills ${size.width}x${size.height} ${JSON.stringify(sample.pills)}`)
          await shot(page, `euchre-pills-${size.width}x${size.height}.png`)
          if (sample.pills.vis !== 'visible' || sample.pills.hits.length > 0) {
            problems.push(`pills ${size.width}x${size.height} ${JSON.stringify(sample.pills)}`)
          }
        }
        if (
          size.width === 768 &&
          sample.yourTurn &&
          sample.pillReady &&
          sample.cards === 1 &&
          sample.pills &&
          !sawOne
        ) {
          sawOne = true
          console.log(`euchre phone pills one ${size.width}x${size.height} ${JSON.stringify(sample.pills)}`)
          await shot(page, `euchre-pills-${size.width}x${size.height}-c1.png`)
          if (sample.pills.vis !== 'visible' || sample.pills.hits.length > 0) {
            problems.push(`one card pills ${size.width}x${size.height} ${JSON.stringify(sample.pills)}`)
          }
        }
        if (sawLead && sawPills && (size.width !== 768 || sawOne)) break
        await act(page)
        await page.waitForTimeout(size.width === 768 && !sawOne ? 16 : 40)
      }
      if (!sawLead) problems.push(`You lead never showed at ${size.width}x${size.height}`)
      if (!sawPills) problems.push(`pills never showed at ${size.width}x${size.height}`)
      if (size.width === 768 && !sawOne) problems.push('one card pills never showed at 768')
    }
    expect(problems, 'euchre lead info is hidden or covers the hand, the dock, or Your turn').toEqual([])
  })

  test('hearts racing bar stays on screen', async ({ page }) => {
    test.setTimeout(90_000)
    const seed: Seeded = JSON.parse(JSON.stringify(FIXTURES.heartsPass))
    seed.state.phase = 'playing'
    seed.state.racingOut = true
    for (const width of [360, 375, 390]) {
      await page.setViewportSize({ width, height: width === 375 ? 560 : 640 })
      await openSeeded(page, seed)
      const bar = page.locator('.status-bar--racing')
      await expect(bar).toBeVisible()
      const geom = await bar.evaluate((el) => {
        const r = el.getBoundingClientRect()
        const bits = [...el.querySelectorAll('.status-bar__score, .status-bar__pill')].map((node) => {
          const b = node.getBoundingClientRect()
          return {
            name: node.className.toString().slice(0, 40),
            left: Math.round(b.left),
            right: Math.round(b.right),
            inside: b.left >= r.left - 1 && b.right <= r.right + 1 && b.right <= window.innerWidth + 1,
          }
        })
        return {
          barRight: Math.round(r.right),
          view: window.innerWidth,
          off: r.right > window.innerWidth + 1 || r.left < -1,
          bits,
        }
      })
      console.log(`racing ${width} ${JSON.stringify(geom)}`)
      await shot(page, `racing-${width}.png`)
      expect(geom.off, 'racing bar runs off the screen').toBe(false)
      expect(geom.bits.every((b) => b.inside), 'score or a suit pill is clipped').toBe(true)
    }
  })

  test('hearts house rules stay inside the card', async ({ page }) => {
    test.setTimeout(90_000)
    for (const width of [360, 375]) {
      await page.setViewportSize({ width, height: 640 })
      await page.goto('./')
      await page.getByRole('button', { name: 'Settings' }).click()
      await page.getByRole('tab', { name: /Hearts/ }).click()
      const moon = page.getByText('Shoot the moon', { exact: true })
      await moon.scrollIntoViewIfNeeded()
      const geom = await page.evaluate(() => {
        const card = document.querySelector('.settings__card:has(.settings__inset)') as HTMLElement | null
        const labels = [...document.querySelectorAll('.settings__inset .settings__label')].map((el) => {
          const node = el as HTMLElement
          const r = node.getBoundingClientRect()
          return {
            text: node.textContent,
            left: Math.round(r.left),
            clipped: node.scrollWidth > node.clientWidth + 1,
          }
        })
        const cardBox = card?.getBoundingClientRect()
        const selects = [...document.querySelectorAll('.settings__inset .settings__select')].map((el) => {
          const r = el.getBoundingClientRect()
          return {
            right: Math.round(r.right),
            past: cardBox ? r.right > cardBox.right + 1 : true,
          }
        })
        const pageWide = document.documentElement.scrollWidth > window.innerWidth + 1
        return { labels, selects, pageWide, cardRight: cardBox ? Math.round(cardBox.right) : null }
      })
      console.log(`settings ${width} ${JSON.stringify(geom)}`)
      await shot(page, `settings-${width}.png`)
      expect(geom.pageWide, 'settings page scrolls sideways').toBe(false)
      expect(geom.labels.every((l) => !l.clipped), 'a house rule label is clipped').toBe(true)
      expect(geom.selects.every((s) => !s.past), 'a dropdown pokes past the card').toBe(true)
    }
  })

  test('spot sizes and sand and black felts', async ({ page }) => {
    test.setTimeout(120_000)
    for (const size of [
      { width: 430, height: 932 },
      { width: 1024, height: 768 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES.euchreRound1Order)
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)
      console.log(`spot ${size.width}x${size.height} wide ${wide}`)
      await shot(page, `spot-${size.width}x${size.height}.png`)
      expect(wide, `page scrolls sideways at ${size.width}`).toBe(false)
      await expect(page.locator('.table-top__title')).toBeVisible()
    }
    for (const felt of ['sand', 'black'] as const) {
      await page.setViewportSize({ width: 1280, height: 800 })
      await openSeeded(page, FIXTURES.euchreRound1Order, felt)
      const got = await page.locator('.table-screen').getAttribute('data-felt')
      console.log(`felt ${felt} ${got}`)
      await shot(page, `felt-${felt}-1280.png`)
      expect(got, `${felt} felt did not apply`).toBe(felt)
    }
  })
})
