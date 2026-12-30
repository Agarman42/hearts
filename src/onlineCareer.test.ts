import { afterEach, describe, expect, it } from 'vitest'
import type { Seat } from './core/types'
import { loadStats, resetStats } from './stats'
import {
  careerNoteForRoom,
  markOnlineMatchAbandoned,
  observeOnlineCareer,
  resetOnlineCareerLedger,
} from './onlineCareer'
import type { ProjectedState } from './multiplayer/protocol'

afterEach(() => {
  resetStats('hearts')
  resetStats('spades')
  resetStats('euchre')
  resetOnlineCareerLedger()
})

function heartsPlayers(you: Seat, scores: [number, number, number, number], humanSeat: Seat) {
  const names = ['Ada', 'Bea', 'Cal', 'Dee']
  const players = {} as ProjectedState extends { gameId: 'hearts' } ? never : never
  void players
  const out = {} as Record<
    Seat,
    {
      name: string
      isHuman: boolean
      hand: { id: string }[]
      totalScore: number
      handPoints: number
      hasQueen: boolean
      cardCount: number
    }
  >
  for (const seat of [0, 1, 2, 3] as Seat[]) {
    out[seat] = {
      name: names[seat]!,
      isHuman: seat === humanSeat,
      hand: seat === you ? [{ id: `c${seat}` }] : [],
      totalScore: scores[seat],
      handPoints: scores[seat],
      hasQueen: false,
      cardCount: seat === you ? 1 : 0,
    }
  }
  return out
}

function heartsView(opts: {
  you?: Seat
  phase?: string
  handNumber?: number
  scores?: [number, number, number, number]
  winner?: Seat | null
  matchComplete?: boolean
  moonShooter?: Seat | null
}): ProjectedState {
  const you = opts.you ?? 1
  const scores = opts.scores ?? [10, 4, 20, 18]
  return {
    gameId: 'hearts',
    viewerSeat: you,
    state: {
      phase: opts.phase ?? 'playing',
      handNumber: opts.handNumber ?? 1,
      dealer: 0,
      winner: opts.winner ?? null,
      matchComplete: opts.matchComplete ?? false,
      moonShooter: opts.moonShooter ?? null,
      handScores: { 0: scores[0], 1: scores[1], 2: scores[2], 3: scores[3] },
      players: heartsPlayers(you, scores, you),
      rules: { raceTo: 100 },
    },
  } as unknown as ProjectedState
}

function spadesView(opts: {
  you?: Seat
  phase?: string
  winner?: 'ns' | 'ew' | null
  matchComplete?: boolean
}): ProjectedState {
  const you = opts.you ?? 2
  return {
    gameId: 'spades',
    viewerSeat: you,
    state: {
      phase: opts.phase ?? 'bidding',
      handNumber: 1,
      dealer: 0,
      winner: opts.winner ?? null,
      matchComplete: opts.matchComplete ?? false,
      teamScores: { ns: 120, ew: 80 },
      handScores: { ns: 40, ew: 20 },
      lastHandSummary: null,
      bids: {},
      rules: { raceTo: 250 },
      players: {
        0: { name: 'Ada', isHuman: you === 0, hand: [], tricksWon: 0, bid: 3, nil: false, cardCount: 0 },
        1: { name: 'Bea', isHuman: you === 1, hand: [], tricksWon: 0, bid: 3, nil: false, cardCount: 0 },
        2: { name: 'Cal', isHuman: you === 2, hand: [{ id: 's2' }], tricksWon: 4, bid: 4, nil: false, cardCount: 1 },
        3: { name: 'Dee', isHuman: you === 3, hand: [], tricksWon: 0, bid: 2, nil: false, cardCount: 0 },
      },
    },
  } as unknown as ProjectedState
}

function euchreView(opts: {
  you?: Seat
  phase?: string
  winner?: 'ns' | 'ew' | null
  matchComplete?: boolean
}): ProjectedState {
  const you = opts.you ?? 3
  return {
    gameId: 'euchre',
    viewerSeat: you,
    state: {
      phase: opts.phase ?? 'bidding',
      handNumber: 1,
      dealer: 0,
      winner: opts.winner ?? null,
      matchComplete: opts.matchComplete ?? false,
      teamScores: { ns: 4, ew: 10 },
      maker: you,
      makerTeam: you === 0 || you === 2 ? 'ns' : 'ew',
      loner: false,
      lastHandSummary: {
        makerTeam: 'ew',
        makerTricks: 3,
        marched: false,
        euchred: false,
        loner: false,
      },
      rules: { raceTo: 10 },
      players: {
        0: { name: 'Ada', isHuman: you === 0, hand: [], cardCount: 0 },
        1: { name: 'Bea', isHuman: you === 1, hand: [], cardCount: 0 },
        2: { name: 'Cal', isHuman: you === 2, hand: [], cardCount: 0 },
        3: { name: 'Dee', isHuman: you === 3, hand: [{ id: 'e3' }], cardCount: 1 },
      },
    },
  } as unknown as ProjectedState
}

describe('online career credit', () => {
  it('credits a finished Hearts match for the local seat, including a win streak', () => {
    observeOnlineCareer({ room: 'ABCD', view: heartsView({ phase: 'passing' }), mySeat: 1 })
    const first = observeOnlineCareer({
      room: 'ABCD',
      view: heartsView({
        phase: 'game_over',
        winner: 1,
        matchComplete: true,
        scores: [40, 12, 55, 48],
      }),
      mySeat: 1,
    })
    expect(first.creditedMatch).toBe(true)
    expect(loadStats('hearts').matchesPlayed).toBe(1)
    expect(loadStats('hearts').matchesWon).toBe(1)
    expect(loadStats('hearts').winStreak).toBe(1)
    expect(loadStats('hearts').recentMatches[0]?.online).toBe(true)
    expect(careerNoteForRoom('ABCD')?.kind).toBe('counted')
  })

  it('does not count the same match twice after a reload or a second observe', () => {
    observeOnlineCareer({ room: 'ABCD', view: heartsView({ phase: 'passing' }), mySeat: 1 })
    const end = heartsView({
      phase: 'game_over',
      winner: 1,
      matchComplete: true,
      scores: [40, 12, 55, 48],
    })
    observeOnlineCareer({ room: 'ABCD', view: end, mySeat: 1 })
    const again = observeOnlineCareer({ room: 'ABCD', view: end, mySeat: 1 })
    expect(again.creditedMatch).toBe(false)
    expect(loadStats('hearts').matchesPlayed).toBe(1)
  })

  it('credits Spades and Euchre from the viewer partnership, not seat 0', () => {
    observeOnlineCareer({ room: 'SPAD', view: spadesView({ phase: 'bidding' }), mySeat: 2 })
    observeOnlineCareer({
      room: 'SPAD',
      view: spadesView({ phase: 'game_over', winner: 'ns', matchComplete: true }),
      mySeat: 2,
    })
    expect(loadStats('spades').matchesWon).toBe(1)

    observeOnlineCareer({ room: 'EUCH', view: euchreView({ phase: 'bidding' }), mySeat: 3 })
    observeOnlineCareer({
      room: 'EUCH',
      view: euchreView({ phase: 'game_over', winner: 'ew', matchComplete: true }),
      mySeat: 3,
    })
    expect(loadStats('euchre').matchesWon).toBe(1)
    expect(loadStats('euchre').matchesPlayed).toBe(1)
  })

  it('does not award a match result to a late joiner', () => {
    observeOnlineCareer({
      room: 'LATE',
      view: heartsView({ phase: 'playing', handNumber: 3 }),
      mySeat: 1,
    })
    const end = observeOnlineCareer({
      room: 'LATE',
      view: heartsView({
        phase: 'game_over',
        handNumber: 4,
        winner: 1,
        matchComplete: true,
      }),
      mySeat: 1,
    })
    expect(end.creditedMatch).toBe(false)
    expect(loadStats('hearts').matchesPlayed).toBe(0)
    expect(careerNoteForRoom('LATE')?.kind).toBe('late')
  })

  it('does not count an abandoned match', () => {
    observeOnlineCareer({ room: 'QUIT', view: heartsView({ phase: 'passing' }), mySeat: 1 })
    markOnlineMatchAbandoned('QUIT')
    observeOnlineCareer({
      room: 'QUIT',
      view: heartsView({ phase: 'game_over', winner: 1, matchComplete: true }),
      mySeat: 1,
    })
    expect(loadStats('hearts').matchesPlayed).toBe(0)
  })

  it('counts a rematch as a new match', () => {
    observeOnlineCareer({ room: 'RMAT', view: heartsView({ phase: 'passing' }), mySeat: 1 })
    observeOnlineCareer({
      room: 'RMAT',
      view: heartsView({ phase: 'game_over', winner: 0, matchComplete: true }),
      mySeat: 1,
    })
    expect(loadStats('hearts').matchesPlayed).toBe(1)
    observeOnlineCareer({
      room: 'RMAT',
      view: heartsView({ phase: 'passing', scores: [0, 0, 0, 0] }),
      mySeat: 1,
    })
    observeOnlineCareer({
      room: 'RMAT',
      view: heartsView({
        phase: 'game_over',
        winner: 1,
        matchComplete: true,
        scores: [30, 8, 41, 22],
      }),
      mySeat: 1,
    })
    expect(loadStats('hearts').matchesPlayed).toBe(2)
    expect(loadStats('hearts').matchesWon).toBe(1)
  })
})
