import { errors, expect, test, type Page } from '@playwright/test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

type Seeded = { game: 'hearts' | 'spades' | 'euchre'; state: Record<string, unknown> }
type Row = {
  game: string
  phase: string
  viewport: string
  bar: 'on' | 'off'
  result: 'pass' | 'fail' | 'not reached'
  failure: string
}

const FIXTURES = JSON.parse(
  readFileSync(join(process.cwd(), 'e2e', 'fixtures', 'phone-states.json'), 'utf8'),
) as Record<string, Seeded>

const PORTRAIT = [
  [320, 568],
  [360, 640],
  [375, 667],
  [375, 560],
  [390, 844],
  [414, 896],
  [430, 932],
  [600, 800],
  [700, 900],
  [768, 1024],
  [820, 1180],
  [1024, 1366],
] as const

const LANDSCAPE = [
  [568, 320],
  [667, 375],
  [740, 360],
  [812, 375],
  [844, 390],
  [926, 428],
  [932, 430],
  [960, 540],
  [1024, 768],
  [1280, 800],
  [1440, 900],
] as const

const VIEWPORTS = [
  ...PORTRAIT.map(([width, height]) => ({ width, height, orientation: 'portrait' as const })),
  ...LANDSCAPE.map(([width, height]) => ({ width, height, orientation: 'landscape' as const })),
]

const OUT = join(process.cwd(), 'docs', 'releases', '0.3.106', 'layout', 'final', 'matrix.md')

function saveFor(seed: Seeded) {
  return { version: 2, gameId: seed.game, savedAt: Date.now(), state: seed.state }
}

function writeSummary(rows: Row[]) {
  mkdirSync(join(OUT, '..'), { recursive: true })
  const pass = rows.filter((row) => row.result === 'pass').length
  const fail = rows.filter((row) => row.result === 'fail').length
  const missed = rows.filter((row) => row.result === 'not reached').length
  const lines = [
    '# Layout matrix',
    '',
    `Passed ${pass} / ${rows.length}. Failed ${fail}. Not reached ${missed}.`,
    '',
    '| game | phase | viewport | bar | result | first failure |',
    '| --- | --- | --- | --- | --- | --- |',
    ...rows.map((row) => {
      const failure = row.failure.replace(/\|/g, '/').replace(/\n/g, ' ')
      return `| ${row.game} | ${row.phase} | ${row.viewport} | ${row.bar} | ${row.result} | ${failure} |`
    }),
    '',
  ]
  writeFileSync(OUT, lines.join('\n'))
}

async function openSeeded(page: Page, seed: Seeded) {
  await page.evaluate(
    ({ game, save }) => {
      localStorage.clear()
      for (const id of ['hearts', 'spades', 'euchre']) {
        localStorage.setItem(`cardtable.coach.${id}.v1`, '1')
      }
      localStorage.setItem('cardtable.coach.passAndPlay.v1', '1')
      localStorage.setItem(
        'cardtable.prefs.hearts.v3',
        JSON.stringify({
          gameSpeed: 'instant',
          soundEnabled: false,
          hapticsEnabled: false,
          autoFinishHand: true,
        }),
      )
      localStorage.setItem(`cardtable.game.${game}.v2`, JSON.stringify(save))
    },
    { game: seed.game, save: saveFor(seed) },
  )
  await page.goto('./')
  await page.locator(`.home__game-tile--${seed.game}`).first().click()
  await page.locator('.table-screen').waitFor({ state: 'visible' })
}

async function sample(page: Page) {
  return page.evaluate(() => {
    const visible = (el: Element | null) => {
      if (!el) return false
      const st = getComputedStyle(el)
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false
      const r = el.getBoundingClientRect()
      return r.width > 1 && r.height > 1
    }
    const boxOf = (el: Element) => {
      const r = el.getBoundingClientRect()
      return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height }
    }
    const first = (sel: string) => {
      for (const el of document.querySelectorAll(sel)) {
        if (visible(el)) return el
      }
      return null
    }
    const union = (sel: string) => {
      const nodes = [...document.querySelectorAll(sel)].filter(visible)
      if (nodes.length === 0) return null
      let top = Infinity
      let left = Infinity
      let bottom = -Infinity
      let right = -Infinity
      for (const el of nodes) {
        const r = el.getBoundingClientRect()
        top = Math.min(top, r.top)
        left = Math.min(left, r.left)
        bottom = Math.max(bottom, r.bottom)
        right = Math.max(right, r.right)
      }
      return { top, bottom, left, right, w: right - left, h: bottom - top }
    }
    const hit = (
      a: { top: number; bottom: number; left: number; right: number },
      b: { top: number; bottom: number; left: number; right: number },
    ) => {
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left)
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (x > 1 && y > 1) return { w: Math.round(x), h: Math.round(y) }
      return null
    }
    const regions: { name: string; box: { top: number; bottom: number; left: number; right: number } }[] = []
    const add = (name: string, el: Element | null) => {
      if (!el) return
      regions.push({ name, box: boxOf(el) })
    }
    add('header', first('.table-top'))
    add('strip', first('.match-strip'))
    add('north', first('.seat--north'))
    add('west', first('.seat--west'))
    add('east', first('.seat--east'))
    add('kitty', first('.euchre-kitty'))
    add('sheet', first('.euchre-trump, .pass-stage, .spades-bid'))
    add('trick', first('.trick__felt'))
    add('lead', first('.table-grid__center > .spades-status'))
    const pills = union('.trick__lead, .trick__winning')
    if (pills) regions.push({ name: 'pills', box: pills })
    add('you', first('.spades-hud, .status-bar'))
    add('turn', first('.your-turn-banner'))
    add('hand', first('.hand'))
    add('bar', first('.pwa-tip--update'))

    const failures: string[] = []
    for (let i = 0; i < regions.length; i += 1) {
      for (let j = i + 1; j < regions.length; j += 1) {
        const area = hit(regions[i].box, regions[j].box)
        if (area) failures.push(`${regions[i].name} over ${regions[j].name} ${area.w}x${area.h}`)
      }
    }

    const onScreen = (r: DOMRect) =>
      r.left >= -1 && r.top >= -1 && r.right <= window.innerWidth + 1 && r.bottom <= window.innerHeight + 1

    const pointOk = (el: Element, x: number, y: number) => {
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return false
      const top = document.elementFromPoint(x, y)
      if (!top) return false
      if (top === el || el.contains(top)) return true
      const overlay = first('.overlay')
      return Boolean(overlay && !overlay.contains(el) && overlay.contains(top))
    }
    const controlOk = (el: Element) => {
      const r = el.getBoundingClientRect()
      if (!onScreen(r)) return 'off screen'
      // Stay inside a round control. A 4px corner probe misses a 44px circle.
      const inset = Math.min(r.width, r.height) * 0.3
      const points = [
        [r.left + r.width / 2, r.top + r.height / 2],
        [r.left + inset, r.top + inset],
        [r.right - inset, r.top + inset],
        [r.left + inset, r.bottom - inset],
        [r.right - inset, r.bottom - inset],
      ]
      if (points.some(([x, y]) => !pointOk(el, x, y))) return 'covered'
      return ''
    }

    const youLabel = first('.spades-hud__you')
    if (youLabel) {
      const problem = controlOk(youLabel)
      if (problem) failures.push(`you label ${problem}`)
    } else if (!first('.spades-hud, .status-bar')) {
      failures.push('you bar missing')
    }

    const buttons = [...document.querySelectorAll('button, [role="button"]')].filter((el) => {
      if (!visible(el)) return false
      if (el.closest('.hand')) return false
      // Card faces shrink with the kitty and the trick. S2 owns seat overlaps.
      if (el.closest('.card')) return false
      if ((el as HTMLButtonElement).disabled) return false
      if (el.getAttribute('aria-hidden') === 'true') return false
      return true
    })
    for (const el of buttons) {
      const r = el.getBoundingClientRect()
      const name = (el.getAttribute('aria-label') || el.textContent || 'button').replace(/\s+/g, ' ').trim().slice(0, 40)
      if (r.width < 44 || r.height < 44) failures.push(`small ${name} ${Math.round(r.width)}x${Math.round(r.height)}`)
      const problem = controlOk(el)
      if (problem) failures.push(`${name} ${problem}`)
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim()
      if (/[A-Za-z]{2,}/.test(text)) {
        const range = document.createRange()
        range.selectNodeContents(el)
        const tr = range.getBoundingClientRect()
        if (tr.width > 1 && (tr.left < r.left + 6 - 0.5 || tr.right > r.right - 6 + 0.5)) {
          failures.push(`text edge ${name}`)
        }
        if (el.scrollWidth > el.clientWidth + 1) failures.push(`clipped ${name}`)
      }
    }

    const leadText = (first('.table-grid__center > .spades-status')?.textContent || '').replace(/\s+/g, ' ').trim()
    const cards = document.querySelectorAll('[data-trick-card]').length
    const overlayText = (first('.overlay')?.textContent || '').replace(/\s+/g, ' ').trim()
    return {
      failures,
      dealing: Boolean(document.querySelector('.table-screen--dealing')),
      order: Boolean(first('.euchre-trump') && [...document.querySelectorAll('button')].some((b) => /Order up/.test(b.textContent || ''))),
      pickup: Boolean([...document.querySelectorAll('button')].some((b) => visible(b) && /Pick up/.test(b.textContent || ''))),
      discard: Boolean(first('.euchre-trump--discard')),
      name: Boolean(first('.euchre-trump__suit-grid')),
      stuck: Boolean(first('.euchre-trump__stuck')),
      loner: Boolean(first('[aria-label="Loner choice"]')),
      pass: Boolean(first('.pass-stage')),
      spadesBid: Boolean(first('.spades-bid')),
      youLead: /^You lead/i.test(leadText) && cards === 0,
      cards,
      trickEnd: Boolean(first('.trick--collect')) || cards >= 4,
      handRecap: Boolean(first('.overlay')) && /hand|score|points|march|euchre|set/i.test(overlayText),
      bar: Boolean(first('.pwa-tip--update')),
    }
  })
}

async function act(page: Page) {
  const kind = await page.evaluate(() => {
    const visible = (el: Element | null) => {
      if (!el) return false
      const st = getComputedStyle(el)
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false
      const r = el.getBoundingClientRect()
      return r.width > 1 && r.height > 1
    }
    const btn = (re: RegExp) =>
      [...document.querySelectorAll('button')].find(
        (el) => visible(el) && re.test((el.textContent || '').trim()) && !(el as HTMLButtonElement).disabled,
      )
    if (btn(/^Skip tips$/)) return 'skip'
    if (document.querySelector('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to play"]')) return 'play'
    if (document.querySelector('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to discard"]')) return 'discard'
    if (
      document.querySelector('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to select"]') &&
      btn(/^Pass (Left|Right|Across)$/)
    ) {
      return 'passdir'
    }
    if (document.querySelector('.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to select"]')) return 'select'
    if (btn(/^(Continue|Ready to play|Next hand|Play again|Add to hand)$/)) return 'cont'
    if (btn(/^With partner$/)) return 'partner'
    if (btn(/^Name \w+ trump/)) return 'suit'
    if (btn(/^(Order up|Pick up|Pass)$/)) return 'order'
    const lock = btn(/^Lock in/)
    if (lock && !(lock as HTMLButtonElement).disabled) return 'lock'
    if (document.querySelector('.spades-bid__pick')) return 'pick'
    return 'none'
  })
  if (kind === 'none') return false
  const click = async (selector: string) => {
    await page.locator(selector).first().click({ timeout: 1500 }).catch((err: unknown) => {
      if (!(err instanceof errors.TimeoutError)) throw err
    })
  }
  if (kind === 'skip') await click('button:has-text("Skip tips")')
  else if (kind === 'play' || kind === 'discard' || kind === 'select') {
    const sel =
      kind === 'play'
        ? '.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to play"]'
        : kind === 'discard'
          ? '.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to discard"]'
          : '.hand--your-turn .hand__hit:not([disabled])[aria-label*="Tap to select"]'
    await page.locator(sel).first().focus()
    await page.keyboard.press('Enter')
  } else if (kind === 'passdir') await click('button:has-text("Pass")')
  else if (kind === 'cont') await click('button:has-text("Continue"), button:has-text("Ready to play"), button:has-text("Next hand"), button:has-text("Play again"), button:has-text("Add to hand")')
  else if (kind === 'partner') await click('button:has-text("With partner")')
  else if (kind === 'suit') await click('button:has-text("trump")')
  else if (kind === 'order') await click('button:has-text("Order up"), button:has-text("Pick up"), button:has-text("Pass")')
  else if (kind === 'lock') await click('button:has-text("Lock in")')
  else if (kind === 'pick') await click('.spades-bid__pick')
  return true
}

test.describe('layout matrix', () => {
  test.use({ serviceWorkers: 'block' })

  test('generated table matrix', async ({ page }) => {
    test.setTimeout(3_600_000)
    const rows: Row[] = []
    let wantBar = false
    await page.route('**/version.json', (route) => {
      if (!wantBar) return route.continue()
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ version: '9.9.9' }),
      })
    })
    await page.goto('./')

    const push = (game: string, phase: string, viewport: string, bar: 'on' | 'off', seen: boolean, failures: string[], why: string) => {
      if (!seen) {
        rows.push({ game, phase, viewport, bar, result: 'not reached', failure: why })
        return
      }
      rows.push({
        game,
        phase,
        viewport,
        bar,
        result: failures.length ? 'fail' : 'pass',
        failure: failures[0] || '',
      })
    }

    for (const size of VIEWPORTS) {
      for (const barOn of [false, true]) {
        const viewport = `${size.width}x${size.height}`
        const bar: 'on' | 'off' = barOn ? 'on' : 'off'
        console.log(`matrix ${viewport} bar ${bar}`)
        await page.setViewportSize({ width: size.width, height: size.height })
        wantBar = barOn

        const visit = async (fixture: string) => {
          await openSeeded(page, FIXTURES[fixture])
          if (barOn) {
            await page.locator('.pwa-tip--update').waitFor({ state: 'visible', timeout: 8000 }).catch(() => undefined)
          }
          return sample(page)
        }

        const noteBar = (shot: Awaited<ReturnType<typeof sample>>) => {
          const failures = [...shot.failures]
          if (barOn && !shot.bar) failures.unshift('update bar missing')
          if (!barOn && shot.bar) failures.unshift('update bar showed while off')
          return failures
        }

        const order = await visit('euchreRound1Order')
        const orderFail = noteBar(order)
        push('euchre', 'first frame', viewport, bar, true, orderFail, 'table did not open')
        push('euchre', 'deal', viewport, bar, order.dealing, orderFail, 'instant speed skips the deal animation')
        push('euchre', 'order', viewport, bar, order.order, orderFail, 'order sheet was not on the first frame')

        const pickup = await visit('euchreRound1Pickup')
        push('euchre', 'pickup', viewport, bar, pickup.pickup || pickup.order, noteBar(pickup), 'pickup sheet was not shown')

        let discard = await visit('euchreDealerDiscard')
        if (!discard.discard) {
          for (let i = 0; i < 6 && !discard.discard; i += 1) {
            if (!(await act(page))) break
            discard = await sample(page)
          }
        }
        push('euchre', 'discard', viewport, bar, discard.discard, noteBar(discard), 'discard sheet was not shown after the recap')

        const seen = new Set<string>()
        const recordPlay = async (game: string, shot: Awaited<ReturnType<typeof sample>>) => {
          const failures = noteBar(shot)
          if (shot.youLead && !seen.has('you lead')) {
            seen.add('you lead')
            push(game, 'you lead', viewport, bar, true, failures, '')
          }
          for (const n of [1, 2, 3]) {
            const phase = `trick ${n}`
            if (shot.cards === n && !seen.has(phase)) {
              seen.add(phase)
              push(game, phase, viewport, bar, true, failures, '')
            }
          }
          if (shot.trickEnd && !seen.has('trick end')) {
            seen.add('trick end')
            push(game, 'trick end', viewport, bar, true, failures, '')
          }
          if (shot.handRecap && !seen.has('hand recap')) {
            seen.add('hand recap')
            push(game, 'hand recap', viewport, bar, true, failures, '')
          }
        }

        seen.clear()
        for (let i = 0; i < 28; i += 1) {
          const shot = await sample(page)
          await recordPlay('euchre', shot)
          if (seen.has('you lead') && seen.has('trick 1') && seen.has('trick 2') && seen.has('trick 3') && seen.has('trick end')) break
          if (!(await act(page))) await page.waitForTimeout(40)
        }
        for (const phase of ['you lead', 'trick 1', 'trick 2', 'trick 3', 'trick end']) {
          if (!seen.has(phase)) push('euchre', phase, viewport, bar, false, [], 'step limit before the phase appeared')
        }

        const name = await visit('euchreRound2Name')
        push('euchre', 'name trump', viewport, bar, name.name, noteBar(name), 'suit grid was not shown')
        const stuck = await visit('euchreRound2Stick')
        push('euchre', 'stuck', viewport, bar, stuck.stuck || stuck.name, noteBar(stuck), 'stuck dealer sheet was not shown')
        const loner = await visit('euchreLoner')
        push('euchre', 'loner', viewport, bar, loner.loner, noteBar(loner), 'loner sheet was not shown')
        const recap = await visit('euchreHandResult')
        push('euchre', 'hand recap', viewport, bar, recap.handRecap, noteBar(recap), 'hand result overlay was not shown')

        const hearts = await visit('heartsPass')
        push('hearts', 'pass', viewport, bar, hearts.pass, noteBar(hearts), 'pass sheet was not shown')
        seen.clear()
        for (let i = 0; i < 36; i += 1) {
          const shot = await sample(page)
          await recordPlay('hearts', shot)
          if (seen.has('you lead') && seen.has('trick 1') && seen.has('trick 2') && seen.has('trick 3') && seen.has('trick end')) break
          if (!(await act(page))) await page.waitForTimeout(40)
        }
        for (const phase of ['you lead', 'trick 1', 'trick 2', 'trick 3', 'trick end', 'hand recap']) {
          if (!seen.has(phase)) push('hearts', phase, viewport, bar, false, [], 'step limit before the phase appeared')
        }

        const spades = await visit('spadesBid')
        push('spades', 'bid', viewport, bar, spades.spadesBid, noteBar(spades), 'bid sheet was not shown')
        seen.clear()
        for (let i = 0; i < 36; i += 1) {
          const shot = await sample(page)
          await recordPlay('spades', shot)
          if (seen.has('trick 1') && seen.has('trick 2') && seen.has('trick 3') && seen.has('trick end')) break
          if (!(await act(page))) await page.waitForTimeout(40)
        }
        for (const phase of ['trick 1', 'trick 2', 'trick 3', 'trick end', 'hand recap']) {
          if (!seen.has(phase)) push('spades', phase, viewport, bar, false, [], 'step limit before the phase appeared')
        }

        writeSummary(rows)
      }
    }

    writeSummary(rows)
    const failed = rows.filter((row) => row.result === 'fail')
    const missed = rows.filter((row) => row.result === 'not reached')
    const offenders = [...failed, ...missed]
      .slice(0, 20)
      .map((row) => `${row.game} ${row.phase} ${row.viewport} bar ${row.bar} ${row.result}`)
    expect(
      failed.length + missed.length,
      `${failed.length} failed and ${missed.length} not reached. First cells: ${offenders.join('; ')}`,
    ).toBe(0)
  })
})
