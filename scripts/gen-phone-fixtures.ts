import * as E from '../src/games/euchre/engine'
import * as S from '../src/games/spades/engine'
import * as H from '../src/games/hearts/engine'

import { writeFileSync, mkdirSync } from 'node:fs'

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
  return E.dealHand({ ...base, dealer: dealerBefore as 0 | 1 | 2 | 3, handNumber: 3 })
}

function passAll(s: ReturnType<typeof euchreDeal>, seats: number[]) {
  let out = s
  for (const seat of seats) out = E.passBid(out, seat as 0 | 1 | 2 | 3)
  return out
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
  // Human dealer ordered up. The trump-call recap is still up; Continue reveals the discard.
  euchreDealerDiscard: (): Seeded => ({
    game: 'euchre',
    state: tryUntil(() => {
      const bid = passAll(euchreDeal(3), [1, 2, 3])
      if (!(bid.phase === 'bidding' && bid.whoseTurn === 0 && bid.dealer === 0)) return null
      const s = E.orderUp(bid, 0)
      return s.phase === 'discard' && s.whoseTurn === 0 && s.awaitingTrumpAck ? s : null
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
      return s.biddingRound === 2 && s.whoseTurn === 0 && s.dealer === 0 && s.passedThisRound.length === 0 ? s : null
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
  spadesBid: (): Seeded => {
    const base = S.startNewGame(S.createInitialState())
    return { game: 'spades', state: S.dealHand({ ...base, dealer: 3, handNumber: 3 }) }
  },
  heartsPass: (): Seeded => {
    let s = H.startNewGame(H.createInitialState())
    for (const c of s.players[0].hand.slice(0, 3)) s = H.togglePassCard(s, c)
    return { game: 'hearts', state: s }
  },
  euchreHandResult: (): Seeded => handResult(false),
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

const out: Record<string, Seeded> = {}
for (const [name, build] of Object.entries(SCENARIOS)) out[name] = build()
mkdirSync('e2e/fixtures', { recursive: true })
writeFileSync('e2e/fixtures/phone-states.json', JSON.stringify(out))
console.log('wrote', Object.keys(out).join(', '))
