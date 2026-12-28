import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

type Seeded = { game: 'hearts' | 'spades' | 'euchre'; state: unknown }
const FIXTURES = JSON.parse(
  readFileSync(join(process.cwd(), 'e2e', 'fixtures', 'phone-states.json'), 'utf8'),
) as Record<string, Seeded>

const PHONES = [
  { width: 375, height: 560 },
  { width: 375, height: 667 },
  { width: 390, height: 664 },
  { width: 430, height: 740 },
]

type Box = { name: string; left: number; top: number; right: number; bottom: number; seat?: string }

function saveFor(seed: Seeded) {
  return { version: 2, gameId: seed.game, savedAt: Date.now(), state: seed.state }
}

async function openSeeded(page: Page, seed: Seeded) {
  await page.addInitScript(
    ([game, save]) => {
      if (sessionStorage.getItem('cp_seeded')) return
      sessionStorage.setItem('cp_seeded', '1')
      localStorage.clear()
      for (const g of ['hearts', 'spades', 'euchre']) localStorage.setItem(`cardtable.coach.${g}.v1`, '1')
      localStorage.setItem('cardtable.coach.passAndPlay.v1', '1')
      localStorage.setItem(
        'cardtable.prefs.hearts.v3',
        JSON.stringify({ gameSpeed: 'instant', soundEnabled: false, hapticsEnabled: false }),
      )
      localStorage.setItem(`cardtable.game.${game}.v2`, JSON.stringify(save))
    },
    [seed.game, saveFor(seed)] as const,
  )
  await page.goto('./')
  await page.locator(`.home__game-tile--${seed.game}`).first().click()
}

async function shown(locator: ReturnType<Page['locator']>) {
  if ((await locator.count()) === 0) return false
  return locator.first().isVisible().catch(() => false)
}

function shotDir() {
  const which = process.env.FIX_ROUND2_SHOTS
  if (which !== 'before' && which !== 'after') return null
  const dir = join(process.cwd(), 'docs', 'releases', '0.3.105', 'fix-round2', which)
  mkdirSync(dir, { recursive: true })
  return dir
}

async function act(page: Page, skipPlay = false) {
  const playable = page.locator('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to play"]')
  const discard = page.locator('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to discard"]')
  const passCard = page.locator('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to select"]')
  const skip = page.getByRole('button', { name: 'Skip tips' })
  const cont = page.getByRole('button', { name: /^(Continue|Ready to play)$/ })
  const partner = page.getByRole('button', { name: 'With partner', exact: true })
  const suit = page.getByRole('button', { name: /Name \w+ trump/ })
  const order = page.getByRole('button', { name: /^(Order up|Pick up|Pass)$/ })
  const passDir = page.getByRole('button', { name: /^Pass (Left|Right|Across)$/ })
  const addCards = page.getByRole('button', { name: 'Add to hand', exact: true })
  const lock = page.getByRole('button', { name: /^Lock in/ })
  const pick = page.locator('.spades-bid__pick').first()
  if (await shown(skip)) await skip.click()
  else if (await shown(addCards)) await addCards.click()
  else if (!skipPlay && (await playable.count()) > 0) {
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
  } else if (await shown(cont)) await cont.first().click({ timeout: 1_500 }).catch(() => undefined)
  else if (await shown(partner)) await partner.click({ timeout: 1_500 }).catch(() => undefined)
  else if (await shown(suit)) await suit.first().click({ timeout: 1_500 }).catch(() => undefined)
  else if (await shown(order)) await order.first().click({ timeout: 1_500 }).catch(() => undefined)
  else if (await shown(lock)) {
    if (await lock.first().isEnabled()) await lock.first().click()
    else if (await shown(pick)) await pick.click()
  }
}

type HandSample = {
  n: number
  cardTop: number
  visible: number
  clearanceMin: number
  clearanceMax: number
  rankBottom: number
  railH: number
  dockH: number
}

function overlaps(a: Box, b: Box) {
  const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
  const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
  return x > 1 && y > 1
}

async function measurePlay(page: Page) {
  return page.evaluate(() => {
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect()
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }
    }
    const live = (el: Element | null) => {
      if (!el) return null
      const style = getComputedStyle(el)
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) return null
      const r = rect(el)
      if (r.width < 1 || r.height < 1) return null
      return r
    }
    const trick = document.querySelector('.trick')
    const collecting = Boolean(trick?.classList.contains('trick--collect'))
    const boxes: Box[] = []
    const push = (name: string, el: Element | null, seat?: string) => {
      const r = live(el)
      if (!r) return
      boxes.push({ name, left: r.left, top: r.top, right: r.right, bottom: r.bottom, seat })
    }
    push('undo', document.querySelector('.undo-play-btn'))
    push('turn', document.querySelector('.your-turn-banner'))
    push('you', document.querySelector('.table-you .spades-hud'))
    push('leads', document.querySelector('.table-grid__center > .spades-status'))
    if (!collecting) {
      for (const el of document.querySelectorAll('.trick__status > *')) {
        push(`status:${(el.textContent || '').trim().slice(0, 24)}`, el)
      }
      for (const el of document.querySelectorAll('[data-trick-card]')) {
        const seat = el.getAttribute('data-trick-seat') ?? ''
        push(`card:${el.getAttribute('data-trick-card')}`, el, seat)
      }
    }
    const slots = [...document.querySelectorAll('.table-hand .hand__slot')]
    const you = live(document.querySelector('.table-you .spades-hud'))
    const ranks: number[] = []
    let rankBottom = 0
    if (you) {
      for (const slot of slots) {
        const rank = live(slot.querySelector('.card__corner--tl .card__rank'))
        if (!rank) continue
        ranks.push(rank.top - you.bottom)
        rankBottom = Math.max(rankBottom, rank.bottom)
      }
    }
    const first = slots[0] ? rect(slots[0]) : null
    const rail = live(document.querySelector('.table-hand--euchre-rail'))
    const dock = live(document.querySelector('.table-you'))
    const seatName: Record<string, string> = { '1': 'west', '2': 'north', '3': 'east' }
    return {
      collecting,
      bidding: Boolean(document.querySelector('.table-screen--euchre-bid')),
      yourTurn: Boolean(document.querySelector('.hand--your-turn')),
      undo: Boolean(live(document.querySelector('.undo-play-btn'))),
      hand: slots.length,
      trickCards: collecting ? -1 : document.querySelectorAll('[data-trick-card]').length,
      boxes,
      seatName,
      cardTop: first ? Math.round(first.top * 10) / 10 : null,
      visible: first ? Math.round((window.innerHeight - first.top) * 10) / 10 : null,
      clearanceMin: ranks.length ? Math.round(Math.min(...ranks) * 10) / 10 : null,
      clearanceMax: ranks.length ? Math.round(Math.max(...ranks) * 10) / 10 : null,
      rankBottom: Math.round(rankBottom * 10) / 10,
      railH: rail ? Math.round(rail.height * 10) / 10 : null,
      dockH: dock ? Math.round(dock.height * 10) / 10 : null,
      leads: (document.querySelector('.table-grid__center > .spades-status')?.textContent || '').trim(),
    }
  })
}

test.describe('euchre action row stays clear of the trick', () => {
  for (const size of PHONES) {
    test(`row, pills, and hand at ${size.width}x${size.height}`, async ({ page }) => {
      test.setTimeout(180_000)
      await page.setViewportSize(size)
      await openSeeded(page, FIXTURES.euchreRound1Order)
      const dir = shotDir()
      const seen = new Map<number, string[]>()
      const hands = new Map<number, HandSample>()
      const railHeights: number[] = []
      let undoResult: { ok: boolean; before: number; after: number; error?: string } | null = null
      let shotFollow = false
      let shotLead = false
      let shotTwo = false
      let lastKey = ''
      const deadline = Date.now() + 150_000
      const playable = page.locator('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to play"]')
      const nextHand = page.getByRole('button', { name: 'Next hand', exact: true })
      while (Date.now() < deadline) {
        if (seen.size === 4 && hands.size === 5 && undoResult?.ok) break
        if (await shown(page.getByRole('button', { name: /Play again|New match/ }))) break
        if (await shown(nextHand)) {
          await nextHand.click()
          lastKey = ''
          await page.waitForTimeout(40)
          continue
        }
        const snap = await measurePlay(page)
        const key = `${snap.yourTurn}:${snap.hand}:${snap.trickCards}:${snap.undo}:${snap.collecting}`
        if (snap.yourTurn && !snap.collecting && !snap.bidding && snap.trickCards >= 0) {
          if (snap.hand >= 1 && snap.hand <= 5 && snap.railH != null) railHeights.push(snap.railH)
          if (
            snap.hand >= 1 &&
            snap.hand <= 5 &&
            snap.cardTop != null &&
            snap.visible != null &&
            snap.clearanceMin != null &&
            snap.clearanceMax != null &&
            snap.dockH != null &&
            snap.railH != null &&
            !hands.has(snap.hand)
          ) {
            hands.set(snap.hand, {
              n: snap.hand,
              cardTop: snap.cardTop,
              visible: snap.visible,
              clearanceMin: snap.clearanceMin,
              clearanceMax: snap.clearanceMax,
              rankBottom: snap.rankBottom,
              railH: snap.railH,
              dockH: snap.dockH,
            })
          }
          if (snap.trickCards <= 3 && snap.boxes.some((b) => b.name === 'turn') && !seen.has(snap.trickCards)) {
            const hits: string[] = []
            const boxes = snap.boxes
            for (let i = 0; i < boxes.length; i++) {
              for (let j = i + 1; j < boxes.length; j++) {
                const a = boxes[i]
                const b = boxes[j]
                if (a.name.startsWith('card:') && b.name.startsWith('card:')) continue
                if (!overlaps(a, b)) continue
                const x = Math.round((Math.min(a.right, b.right) - Math.max(a.left, b.left)) * 10) / 10
                const y = Math.round((Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) * 10) / 10
                hits.push(`${a.name} vs ${b.name} ${x}x${y}`)
              }
            }
            for (const card of boxes.filter((b) => b.name.startsWith('card:') && (b.seat === '1' || b.seat === '2' || b.seat === '3'))) {
              for (const row of boxes.filter((b) => b.name === 'undo' || b.name === 'turn')) {
                if (overlaps(card, row) && !hits.includes(`${row.name} vs ${card.name}`) && !hits.includes(`${card.name} vs ${row.name}`)) {
                  hits.push(`${row.name} vs ${card.name}`)
                }
              }
            }
            seen.set(snap.trickCards, hits)
          }
          if (dir && snap.hand === 5 && snap.trickCards === 0 && !shotLead) {
            shotLead = true
            await page.screenshot({ path: join(dir, `euchre-lead-5-${size.width}x${size.height}.png`) })
          }
          if (dir && snap.hand === 4 && snap.undo && snap.trickCards > 0 && !shotFollow) {
            shotFollow = true
            await page.screenshot({ path: join(dir, `euchre-follow-undo-4-${size.width}x${size.height}.png`) })
          }
          if (dir && snap.hand === 2 && !shotTwo) {
            shotTwo = true
            await page.screenshot({ path: join(dir, `euchre-two-2-${size.width}x${size.height}.png`) })
          }
          if (key === lastKey) {
            if (undoResult == null && snap.undo && snap.hand >= 1) {
              const before = snap.hand
              try {
                await page.locator('.undo-play-btn').click({ timeout: 3000 })
                await page.waitForFunction(
                  (n) => document.querySelectorAll('.table-hand .hand__slot').length === n,
                  before + 1,
                  { timeout: 4000 },
                )
                const after = await page.locator('.table-hand .hand__slot').count()
                undoResult = { ok: true, before, after }
              } catch (error) {
                undoResult = { ok: false, before, after: before, error: String(error).split('\n')[0] }
              }
              lastKey = ''
              continue
            }
            if ((await playable.count()) > 0) {
              await playable.first().focus()
              await page.keyboard.press('Enter')
            }
          }
        } else {
          await act(page, true)
        }
        lastKey = key
        await page.waitForTimeout(40)
      }
      const handRows = [5, 4, 3, 2, 1].map((n) => hands.get(n) ?? null)
      const railSet = [...new Set(railHeights.map((h) => Math.round(h)))]
      console.log(
        `row ${size.width}x${size.height} tricks ${JSON.stringify([...seen.entries()])} hands ${JSON.stringify(handRows)} rails ${JSON.stringify(railSet)} undo ${JSON.stringify(undoResult)} shots ${shotLead}/${shotFollow}/${shotTwo}`,
      )
      expect([...seen.keys()].sort(), 'saw a turn at trick sizes 0, 1, 2, and 3').toEqual([0, 1, 2, 3])
      for (const [count, hits] of seen) {
        expect(hits, `trick ${count}: overlapping boxes`).toEqual([])
      }
      expect(handRows.every(Boolean), 'saw every hand size 5 to 1').toBe(true)
      const minVisible = size.height <= 560 ? 100 : 120
      for (const row of handRows) {
        if (!row) continue
        expect(row.visible, `${row.n} cards: visible height`).toBeGreaterThanOrEqual(minVisible)
        expect(row.clearanceMin, `${row.n} cards: rank is not covered by the YOU bar`).toBeGreaterThanOrEqual(-1)
        expect(row.rankBottom, `${row.n} cards: rank stays in the viewport`).toBeLessThanOrEqual(size.height)
      }
      expect(railSet.length, 'rail height stays fixed').toBeLessThanOrEqual(1)
      expect(undoResult?.ok, `undo grows the hand (${undoResult?.error ?? 'missing'})`).toBe(true)
      expect(undoResult && undoResult.after - undoResult.before, 'undo adds one card').toBe(1)
    })
  }
})

test.describe('desktop update notice stays off the chips', () => {
  test.use({ serviceWorkers: 'block' })

  test('notice at 1280x800', async ({ page }) => {
    test.setTimeout(90_000)
    await page.route('**/version.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ version: '9.9.9' }),
      }),
    )
    await page.setViewportSize({ width: 1280, height: 800 })
    await openSeeded(page, FIXTURES.euchreRound1Order)
    const reload = page.getByRole('button', { name: 'Reload now' })
    await expect(reload).toBeVisible()
    await expect(page.locator('.match-strip')).toBeVisible()
    await expect(page.locator('.table-hand .hand__slot').first()).toBeVisible()
    const geom = await page.evaluate(() => {
      const notice = document.querySelector('.pwa-tip--update')!.getBoundingClientRect()
      // The strip element is full width. Its chips sit on the left, so a
      // centered bar can cross the empty middle without covering a chip.
      const targets = [
        ...document.querySelectorAll('.status-bar'),
        ...document.querySelectorAll('.match-strip__kicker'),
        ...document.querySelectorAll('.match-strip__chip'),
        ...document.querySelectorAll('.match-strip .euchre-trump-chip'),
        ...document.querySelectorAll('.table-hand .hand__slot'),
      ]
      const hits: string[] = []
      for (const el of targets) {
        const b = el.getBoundingClientRect()
        const x = Math.min(notice.right, b.right) - Math.max(notice.left, b.left)
        const y = Math.min(notice.bottom, b.bottom) - Math.max(notice.top, b.top)
        if (x > 1 && y > 1) hits.push(el.className.toString().slice(0, 40))
      }
      const round = (n: number) => Math.round(n * 10) / 10
      return {
        width: round(notice.width),
        left: round(notice.left),
        top: round(notice.top),
        bottom: round(notice.bottom),
        hits,
      }
    })
    console.log(`desktop notice ${JSON.stringify(geom)}`)
    expect(geom.width, 'notice width').toBeLessThanOrEqual(420)
    expect(geom.hits, 'notice covers chips or the hand').toEqual([])
  })
})
