import * as E from '../src/games/euchre/engine'
import * as S from '../src/games/spades/engine'
import * as H from '../src/games/hearts/engine'
import type { EuchreState } from '../src/games/euchre/engine'
import type { HeartsState } from '../src/games/hearts/engine'
import type { SpadesState } from '../src/games/spades/engine'
import type { Seat } from '../src/core/types'

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

export type GameKey = 'hearts' | 'spades' | 'euchre'
export type Seeded = { game: GameKey; state: unknown }

function tryUntil<T>(fn: () => T | null, tries = 500): T {
  for (let i = 0; i < tries; i++) {
    const out = fn()
    if (out) return out
  }
  throw new Error('could not build the requested table state')
}

/** Fresh Euchre hand. The dealer after the deal is `dealerBefore + 1`. */
function euchreDeal(dealerBefore: number) {
  const base = E.startNewGame(E.createInitialState())
  return E.dealHand({ ...base, dealer: dealerBefore as Seat, handNumber: 3 })
}

function passAll(s: ReturnType<typeof euchreDeal>, seats: number[]) {
  let out = s
  for (const seat of seats) out = E.passBid(out, seat as Seat)
  return out
}

function stepEuchre(s: EuchreState): EuchreState {
  if (s.awaitingTrumpAck) return E.ackTrumpCall(s)
  if (s.awaitingDiscardAck) return E.ackDiscardComplete(s)
  if (s.awaitingLonerAck) return E.ackLonerChoice(s)
  if (s.phase === 'trick_reveal') return E.advanceAfterTrick(s)
  if (s.phase === 'loner_choice' && s.whoseTurn === 0) return E.withPartner(s, 0)
  if (s.phase === 'discard' && s.whoseTurn === 0) {
    const card = s.players[0].hand.find((c) => c.id !== s.pickedUpCard?.id)
    if (!card) throw new Error('no discard card')
    return E.discardCard(s, 0, card)
  }
  if (s.phase === 'playing' && s.whoseTurn === 0) {
    const legal = E.getLegalForHuman(s, 0)
    if (!legal[0]) throw new Error('no legal euchre card')
    return E.tryPlayCard(s, 0, legal[0])
  }
  const next = E.runAiTurn(s)
  if (next === s) throw new Error(`euchre stuck ${s.phase} seat ${s.whoseTurn}`)
  return next
}

/** Human orders, the dealer discards, and play starts with an empty trick. */
function euchreOpening(dealerBefore: number): EuchreState {
  return tryUntil(() => {
    try {
      let s = euchreDeal(dealerBefore)
      let guard = 0
      while (s.phase === 'bidding' && s.biddingRound === 1 && s.whoseTurn !== 0 && guard++ < 6) {
        const seat = s.whoseTurn
        if (seat == null) return null
        const next = E.passBid(s, seat)
        if (next === s || next.whoseTurn === seat || next.phase !== 'bidding') return null
        s = next
      }
      if (!(s.phase === 'bidding' && s.biddingRound === 1 && s.whoseTurn === 0)) return null
      s = E.orderUp(s, 0)
      if (s.phase !== 'discard') return null
      s = E.ackTrumpCall(s)
      guard = 0
      while (s.phase !== 'playing' && guard++ < 10) s = stepEuchre(s)
      if (s.awaitingLonerAck) s = E.ackLonerChoice(s)
      if (s.awaitingDiscardAck) s = E.ackDiscardComplete(s)
      if (s.awaitingTrumpAck) s = E.ackTrumpCall(s)
      if (s.phase !== 'playing' || s.currentTrick.length !== 0) return null
      if (s.awaitingTrumpAck || s.awaitingDiscardAck || s.awaitingLonerAck) return null
      return s
    } catch {
      return null
    }
  })
}

/** `cards` already on the table, and it is the human's turn to play the next one. */
function euchreTrick(cards: number): EuchreState {
  // Leader is (dealer + 1). Dealer after the deal is dealerBefore + 1, so the
  // opening leader is (dealerBefore + 2) % 4. Pick the leader `cards` seats
  // before the human so the human is next once that many cards are down.
  const leader = (4 - cards) % 4
  const dealerBefore = (leader + 2) % 4
  let s = euchreOpening(dealerBefore)
  let guard = 0
  while (s.currentTrick.length < cards && guard++ < 6) {
    if (s.whoseTurn === 0 || s.phase !== 'playing') {
      throw new Error(`euchre trick ${cards} reached the human too early`)
    }
    s = E.runAiTurn(s)
  }
  if (s.phase !== 'playing' || s.whoseTurn !== 0 || s.currentTrick.length !== cards) {
    throw new Error(
      `euchre trick ${cards} is ${s.phase} turn ${s.whoseTurn} cards ${s.currentTrick.length}`,
    )
  }
  return s
}

function euchreYouLead(): EuchreState {
  const s = euchreOpening(2)
  if (s.whoseTurn !== 0 || !/^You lead\./.test(s.message ?? '')) {
    throw new Error(`euchre you lead missing: turn ${s.whoseTurn} msg ${s.message}`)
  }
  return s
}

function euchreTrickEnd(): EuchreState {
  let s = euchreYouLead()
  let guard = 0
  while (s.phase !== 'trick_reveal' && guard++ < 8) s = stepEuchre(s)
  if (s.phase !== 'trick_reveal' || (s.lastTrick?.plays.length ?? 0) < 4) {
    throw new Error(`euchre trick end is ${s.phase} plays ${s.lastTrick?.plays.length ?? 0}`)
  }
  return s
}

function euchrePlayedRecap(): EuchreState {
  let s = euchreYouLead()
  let guard = 0
  while (s.phase !== 'hand_result' && guard++ < 40) s = stepEuchre(s)
  if (s.phase !== 'hand_result' || s.matchComplete) {
    throw new Error(`euchre recap is ${s.phase} match ${s.matchComplete}`)
  }
  return s
}

function finishHeartsPass(s: HeartsState): HeartsState | null {
  try {
    if (s.phase === 'passing') {
      const need = s.rules.passCount
      let guard = 0
      while (s.players[0].selectedPass.length < need && guard++ < 8) {
        const card = s.players[0].hand.find(
          (c) => !s.players[0].selectedPass.some((p) => p.id === c.id),
        )
        if (!card) return null
        s = H.togglePassCard(s, card)
      }
      s = H.confirmPass(s)
    }
    if (s.phase === 'receiving') s = H.acceptReceived(s)
    if (s.awaitingPassAck) s = H.ackPassComplete(s)
    if (s.phase !== 'playing' || s.currentTrick.length !== 0 || s.awaitingPassAck) return null
    return s
  } catch {
    return null
  }
}

function heartsLead(leader: Seat): HeartsState {
  return tryUntil(() => {
    const dealt = finishHeartsPass(H.startNewGame(H.createInitialState()))
    if (!dealt || dealt.whoseTurn !== leader) return null
    return dealt
  })
}

function stepHearts(s: HeartsState): HeartsState {
  if (s.phase === 'trick_reveal') return H.advanceAfterTrick(s)
  if (s.awaitingPassAck) return H.ackPassComplete(s)
  if (s.phase === 'playing' && s.whoseTurn === 0) {
    const legal = H.getLegalForHuman(s, 0)
    if (!legal[0]) throw new Error('no legal hearts card')
    return H.tryPlayCard(s, 0, legal[0])
  }
  const next = H.runAiTurn(s)
  if (next === s) throw new Error(`hearts stuck ${s.phase} seat ${s.whoseTurn}`)
  return next
}

function heartsTrick(cards: number): HeartsState {
  const leader = ((4 - cards) % 4) as Seat
  let s = heartsLead(leader)
  let guard = 0
  while (s.currentTrick.length < cards && guard++ < 6) {
    if (s.whoseTurn === 0 || s.phase !== 'playing') {
      throw new Error(`hearts trick ${cards} reached the human too early`)
    }
    const next = H.runAiTurn(s)
    if (next === s) throw new Error('hearts ai did not play')
    s = next
  }
  if (s.phase !== 'playing' || s.whoseTurn !== 0 || s.currentTrick.length !== cards || s.racingOut) {
    throw new Error(
      `hearts trick ${cards} is ${s.phase} turn ${s.whoseTurn} cards ${s.currentTrick.length}`,
    )
  }
  return s
}

function heartsYouLead(): HeartsState {
  const s = heartsLead(0)
  if (s.whoseTurn !== 0 || s.currentTrick.length !== 0 || s.awaitingPassAck) {
    throw new Error('hearts you lead was not the opening lead')
  }
  return s
}

function heartsTrickEnd(): HeartsState {
  let s = heartsYouLead()
  let guard = 0
  while (s.phase !== 'trick_reveal' && guard++ < 8) s = stepHearts(s)
  if (s.phase !== 'trick_reveal' || (s.lastTrick?.plays.length ?? 0) < 4) {
    throw new Error(`hearts trick end is ${s.phase}`)
  }
  return s
}

function heartsRecap(): HeartsState {
  let s = heartsYouLead()
  let guard = 0
  while (s.phase !== 'hand_result' && guard++ < 120) s = stepHearts(s)
  if (s.phase !== 'hand_result' || s.matchComplete) {
    throw new Error(`hearts recap is ${s.phase} match ${s.matchComplete}`)
  }
  return s
}

function spadesOpening(dealerBefore: number): SpadesState {
  const base = S.startNewGame(S.createInitialState())
  let s = S.dealHand({ ...base, dealer: dealerBefore as Seat, handNumber: 3 })
  if (s.phase === 'bidding') {
    if (s.whoseTurn !== 0) throw new Error(`spades bid seat is ${s.whoseTurn}`)
    s = S.submitBid(s, 0, 3)
  }
  if (s.phase !== 'playing' || s.currentTrick.length !== 0) {
    throw new Error(`spades did not start play: ${s.phase}`)
  }
  return s
}

function stepSpades(s: SpadesState): SpadesState {
  if (s.phase === 'trick_reveal') return S.advanceAfterTrick(s)
  if (s.phase === 'playing' && s.whoseTurn === 0) {
    const legal = S.getLegalForHuman(s, 0)
    if (!legal[0]) throw new Error('no legal spades card')
    return S.tryPlayCard(s, 0, legal[0])
  }
  const next = S.runAiTurn(s)
  if (next === s) throw new Error(`spades stuck ${s.phase} seat ${s.whoseTurn}`)
  return next
}

function spadesTrick(cards: number): SpadesState {
  // dealHand adds 1 to the dealer, and the leader is the seat after that.
  // Opening leader = (dealerBefore + 2) % 4.
  const leader = (4 - cards) % 4
  const dealerBefore = (leader + 2) % 4
  let s = spadesOpening(dealerBefore)
  if (s.whoseTurn !== leader) {
    throw new Error(`spades leader is ${s.whoseTurn}, wanted ${leader}`)
  }
  let guard = 0
  while (s.currentTrick.length < cards && guard++ < 6) {
    if (s.whoseTurn === 0 || s.phase !== 'playing') {
      throw new Error(`spades trick ${cards} reached the human too early`)
    }
    const next = S.runAiTurn(s)
    if (next === s) throw new Error('spades ai did not play')
    s = next
  }
  if (s.phase !== 'playing' || s.whoseTurn !== 0 || s.currentTrick.length !== cards) {
    throw new Error(
      `spades trick ${cards} is ${s.phase} turn ${s.whoseTurn} cards ${s.currentTrick.length}`,
    )
  }
  return s
}

function spadesTrickEnd(): SpadesState {
  let s = spadesTrick(1)
  let guard = 0
  while (s.phase !== 'trick_reveal' && guard++ < 8) s = stepSpades(s)
  if (s.phase !== 'trick_reveal' || (s.lastTrick?.plays.length ?? 0) < 4) {
    throw new Error(`spades trick end is ${s.phase}`)
  }
  return s
}

function spadesRecap(): SpadesState {
  let s = spadesTrick(1)
  let guard = 0
  while (s.phase !== 'hand_result' && guard++ < 120) s = stepSpades(s)
  if (s.phase !== 'hand_result' || s.matchComplete) {
    throw new Error(`spades recap is ${s.phase} match ${s.matchComplete}`)
  }
  return s
}

export const SCENARIOS = {
  // Human is first to bid, dealer is seat 3 (Heather).
  euchreRound1Order: (): Seeded => ({ game: 'euchre', state: euchreDeal(2) }),
  // Human is the dealer and everyone passed: Pick up / Pass.
  euchreRound1Pickup: (): Seeded => ({
    game: 'euchre',
    state: tryUntil(() => {
      const s = passAll(euchreDeal(3), [1, 2, 3])
      return s.phase === 'bidding' && s.biddingRound === 1 && s.whoseTurn === 0 && s.dealer === 0
        ? s
        : null
    }),
  }),
  // Human dealer ordered up, and the trump-call recap is already dismissed.
  euchreDealerDiscard: (): Seeded => ({
    game: 'euchre',
    state: tryUntil(() => {
      const bid = passAll(euchreDeal(3), [1, 2, 3])
      if (!(bid.phase === 'bidding' && bid.whoseTurn === 0 && bid.dealer === 0)) return null
      const s = E.ackTrumpCall(E.orderUp(bid, 0))
      return s.phase === 'discard' && s.whoseTurn === 0 && s.dealer === 0 && !s.awaitingTrumpAck
        ? s
        : null
    }),
  }),
  // Round 2, human first to name trump (the reported live bug).
  euchreRound2Name: (): Seeded => ({
    game: 'euchre',
    state: tryUntil(() => {
      const s = passAll(euchreDeal(2), [0, 1, 2, 3])
      return s.biddingRound === 2 && s.whoseTurn === 0 ? s : null
    }),
  }),
  // Round 2, human is the stuck dealer: name trump only, no Pass.
  euchreRound2Stick: (): Seeded => ({
    game: 'euchre',
    state: tryUntil(() => {
      // After the dealer's pass the engine clears the passes and sets whoseTurn to the dealer.
      const s = passAll(euchreDeal(3), [1, 2, 3, 0, 1, 2, 3, 0])
      return s.biddingRound === 2 && s.whoseTurn === 0 && s.dealer === 0 && s.passedThisRound.length === 0
        ? s
        : null
    }),
  }),
  // Human ordered up (AI dealer discards) then picks Go alone / With partner.
  euchreLoner: (): Seeded => {
    let s = E.orderUp(euchreDeal(2), 0)
    for (let i = 0; i < 6; i++) {
      if (s.awaitingTrumpAck) s = E.ackTrumpCall(s)
      if (s.phase === 'discard' && s.whoseTurn !== 0) s = E.runAiTurn(s)
      if (s.awaitingDiscardAck) s = E.ackDiscardComplete(s)
    }
    return { game: 'euchre', state: s }
  },
  euchreYouLead: (): Seeded => ({ game: 'euchre', state: euchreYouLead() }),
  euchreTrick1: (): Seeded => ({ game: 'euchre', state: euchreTrick(1) }),
  euchreTrick2: (): Seeded => ({ game: 'euchre', state: euchreTrick(2) }),
  euchreTrick3: (): Seeded => ({ game: 'euchre', state: euchreTrick(3) }),
  euchreTrickEnd: (): Seeded => ({ game: 'euchre', state: euchreTrickEnd() }),
  spadesBid: (): Seeded => {
    const base = S.startNewGame(S.createInitialState())
    return { game: 'spades', state: S.dealHand({ ...base, dealer: 3, handNumber: 3 }) }
  },
  spadesTrick1: (): Seeded => ({ game: 'spades', state: spadesTrick(1) }),
  spadesTrick2: (): Seeded => ({ game: 'spades', state: spadesTrick(2) }),
  spadesTrick3: (): Seeded => ({ game: 'spades', state: spadesTrick(3) }),
  spadesTrickEnd: (): Seeded => ({ game: 'spades', state: spadesTrickEnd() }),
  spadesHandRecap: (): Seeded => ({ game: 'spades', state: spadesRecap() }),
  heartsPass: (): Seeded => {
    let s = H.startNewGame(H.createInitialState())
    for (const c of s.players[0].hand.slice(0, 3)) s = H.togglePassCard(s, c)
    return { game: 'hearts', state: s }
  },
  heartsYouLead: (): Seeded => ({ game: 'hearts', state: heartsYouLead() }),
  heartsTrick1: (): Seeded => ({ game: 'hearts', state: heartsTrick(1) }),
  heartsTrick2: (): Seeded => ({ game: 'hearts', state: heartsTrick(2) }),
  heartsTrick3: (): Seeded => ({ game: 'hearts', state: heartsTrick(3) }),
  heartsTrickEnd: (): Seeded => ({ game: 'hearts', state: heartsTrickEnd() }),
  heartsHandRecap: (): Seeded => ({ game: 'hearts', state: heartsRecap() }),
  euchreHandResult: (): Seeded => ({ game: 'euchre', state: euchrePlayedRecap() }),
  euchreFinalHand: (): Seeded => handResult(true),
} as const

function handResult(matchComplete: boolean): Seeded {
  const base = euchreDeal(2)
  const ns = matchComplete ? 10 : 1
  const summary = {
    makerTeam: 'ns' as const,
    makerTricks: matchComplete ? 5 : 3,
    marched: matchComplete,
    euchred: false,
    loner: false,
    points: { ns: matchComplete ? 2 : 1, ew: 0 },
    matchTotals: { ns, ew: 0 },
  }
  return {
    game: 'euchre',
    state: {
      ...base,
      phase: 'hand_result',
      trump: 'hearts' as const,
      maker: 0 as const,
      makerTeam: 'ns' as const,
      teamScores: { ns, ew: 0 },
      handPoints: summary.points,
      lastHandSummary: summary,
      winner: matchComplete ? ('ns' as const) : null,
      matchComplete,
      whoseTurn: null,
      upcard: null,
      kitty: [],
      message: matchComplete ? 'Match over' : 'Hand over',
    },
  }
}

const fixturePath = 'e2e/fixtures/phone-states.json'
// Deals call Math.random. Rebuilding a named fixture changes the cards and
// the bid toast that the e2e tests look for. Keep a snapshot already on disk.
// Delete one key from the file to rebuild that key.
const previous: Record<string, Seeded> = existsSync(fixturePath)
  ? (JSON.parse(readFileSync(fixturePath, 'utf8')) as Record<string, Seeded>)
  : {}
const out: Record<string, Seeded> = {}
for (const [name, build] of Object.entries(SCENARIOS)) out[name] = previous[name] ?? build()
mkdirSync('e2e/fixtures', { recursive: true })
writeFileSync(fixturePath, JSON.stringify(out))
for (const [name, seed] of Object.entries(out)) {
  const state = seed.state as {
    phase?: string
    whoseTurn?: number | null
    currentTrick?: unknown[]
    message?: string | null
    matchComplete?: boolean
    awaitingTrumpAck?: boolean
  }
  console.log(
    `${name}: ${state.phase} turn ${state.whoseTurn ?? '-'} cards ${state.currentTrick?.length ?? 0} match ${Boolean(state.matchComplete)} ack ${Boolean(state.awaitingTrumpAck)} msg ${JSON.stringify(state.message ?? '')}`,
  )
}
console.log('wrote', Object.keys(out).join(', '))
