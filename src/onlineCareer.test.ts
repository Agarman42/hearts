import { afterEach, describe, expect, it } from 'vitest'
import type { Seat } from './core/types'
import { loadStats, resetStats } from './stats'
import {
  careerNoteForRoom,
  loadOnlineCareerLedger,
  markOnlineMatchAbandoned,
  observeOnlineCareer,
  resetOnlineCareerLedger,
  saveOnlineCareerLedger,
} from './onlineCareer'
import type { ProjectedState } from './multiplayer/protocol'

afterEach(() => {
  resetStats('hearts')
  resetStats('spades')
  resetStats('euchre')
  resetOnlineCareerLedger()
})

function heartsPlayers(
  you: Seat,
  scores: [number, number, number, number],
  humanSeat: Seat | null,
  cardTag = 'c',
) {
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
      isHuman: humanSeat != null && seat === humanSeat,
      hand: seat === you ? [{ id: `${cardTag}${seat}` }] : [],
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
  humanSeat?: Seat | null
  cardTag?: string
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
      passDirection: 'left',
      winner: opts.winner ?? null,
      matchComplete: opts.matchComplete ?? false,
      moonShooter: opts.moonShooter ?? null,
      handScores: { 0: scores[0], 1: scores[1], 2: scores[2], 3: scores[3] },
      players: heartsPlayers(you, scores, opts.humanSeat === undefined ? you : opts.humanSeat, opts.cardTag ?? 'c'),
      currentTrick: [],
      completedTricks: [],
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
    expect(again.note?.kind).toBe('counted')
    expect(careerNoteForRoom('ABCD')?.text).toBe('Counted toward your career stats.')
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
      view: heartsView({
        phase: 'game_over',
        winner: 1,
        matchComplete: true,
        humanSeat: null,
      }),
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
    expect(careerNoteForRoom('RMAT')?.kind).toBe('counted')
    const credited = loadOnlineCareerLedger().credited.length
    observeOnlineCareer({
      room: 'RMAT',
      view: heartsView({ phase: 'passing', scores: [0, 0, 0, 0] }),
      mySeat: 1,
    })
    expect(careerNoteForRoom('RMAT')).toBeNull()
    expect(loadOnlineCareerLedger().credited.length).toBe(credited)
    expect(loadStats('hearts').matchesPlayed).toBe(1)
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
    expect(careerNoteForRoom('RMAT')?.kind).toBe('counted')
  })

  it('counts a rematch for a late joiner, including every rematch hand', () => {
    observeOnlineCareer({
      room: 'LATE',
      view: heartsView({ phase: 'playing', handNumber: 3 }),
      mySeat: 1,
    })
    observeOnlineCareer({
      room: 'LATE',
      view: heartsView({
        phase: 'hand_result',
        handNumber: 3,
        scores: [12, 8, 20, 16],
      }),
      mySeat: 1,
    })
    observeOnlineCareer({
      room: 'LATE',
      view: heartsView({
        phase: 'game_over',
        handNumber: 4,
        winner: 1,
        matchComplete: true,
      }),
      mySeat: 1,
    })
    expect(loadStats('hearts').matchesPlayed).toBe(0)

    observeOnlineCareer({
      room: 'LATE',
      view: heartsView({ phase: 'passing', scores: [0, 0, 0, 0], cardTag: 'r' }),
      mySeat: 1,
    })
    observeOnlineCareer({
      room: 'LATE',
      view: heartsView({
        phase: 'hand_result',
        handNumber: 1,
        scores: [4, 2, 10, 8],
        cardTag: 'r',
      }),
      mySeat: 1,
    })
    const rematch = observeOnlineCareer({
      room: 'LATE',
      view: heartsView({
        phase: 'game_over',
        handNumber: 2,
        winner: 1,
        matchComplete: true,
        scores: [20, 6, 30, 24],
        cardTag: 'r',
      }),
      mySeat: 1,
    })
    expect(rematch.creditedMatch).toBe(true)
    expect(loadStats('hearts').matchesPlayed).toBe(1)
    expect(loadStats('hearts').matchesWon).toBe(1)
    expect(loadStats('hearts').handsPlayed).toBeGreaterThanOrEqual(2)
  })

  it('starts a new session when a match is restarted before it finished', () => {
    observeOnlineCareer({
      room: 'RST',
      view: heartsView({ phase: 'passing', cardTag: 'a' }),
      mySeat: 1,
    })
    observeOnlineCareer({
      room: 'RST',
      view: heartsView({ phase: 'playing', handNumber: 2, cardTag: 'a' }),
      mySeat: 1,
    })
    observeOnlineCareer({
      room: 'RST',
      view: heartsView({ phase: 'passing', scores: [0, 0, 0, 0], cardTag: 'b' }),
      mySeat: 1,
    })
    const end = observeOnlineCareer({
      room: 'RST',
      view: heartsView({
        phase: 'game_over',
        winner: 1,
        matchComplete: true,
        scores: [18, 4, 22, 16],
        cardTag: 'b',
      }),
      mySeat: 1,
    })
    expect(end.creditedMatch).toBe(true)
    expect(loadStats('hearts').matchesPlayed).toBe(1)
  })

  it('counts the next match after this phone spectated the last one', () => {
    observeOnlineCareer({
      room: 'SPEC',
      view: heartsView({ phase: 'passing', humanSeat: null }),
      mySeat: 1,
    })
    observeOnlineCareer({
      room: 'SPEC',
      view: heartsView({
        phase: 'game_over',
        winner: 0,
        matchComplete: true,
        humanSeat: null,
      }),
      mySeat: 1,
    })
    expect(loadStats('hearts').matchesPlayed).toBe(0)
    observeOnlineCareer({
      room: 'SPEC',
      view: heartsView({ phase: 'passing', scores: [0, 0, 0, 0], cardTag: 'n' }),
      mySeat: 1,
    })
    const end = observeOnlineCareer({
      room: 'SPEC',
      view: heartsView({
        phase: 'game_over',
        winner: 1,
        matchComplete: true,
        scores: [22, 8, 30, 18],
        cardTag: 'n',
      }),
      mySeat: 1,
    })
    expect(end.creditedMatch).toBe(true)
    expect(loadStats('hearts').matchesPlayed).toBe(1)
  })

  it('counts the result when a player leaves and sits back down in the same match', () => {
    observeOnlineCareer({ room: 'BACK', view: heartsView({ phase: 'passing' }), mySeat: 1 })
    markOnlineMatchAbandoned('BACK')
    expect(careerNoteForRoom('BACK')?.kind).toBe('abandoned')
    observeOnlineCareer({
      room: 'BACK',
      view: heartsView({ phase: 'playing', handNumber: 2 }),
      mySeat: 1,
    })
    expect(loadOnlineCareerLedger().rooms.BACK?.leftEarly).toBe(false)
    expect(careerNoteForRoom('BACK')?.kind).not.toBe('abandoned')
    const end = observeOnlineCareer({
      room: 'BACK',
      view: heartsView({
        phase: 'game_over',
        handNumber: 3,
        winner: 1,
        matchComplete: true,
        scores: [30, 10, 40, 28],
      }),
      mySeat: 1,
    })
    expect(end.creditedMatch).toBe(true)
    expect(loadStats('hearts').matchesPlayed).toBe(1)
    expect(careerNoteForRoom('BACK')?.kind).toBe('counted')
  })

  it('does not bump the match nonce on repeated hand 1 snapshots', () => {
    const open = heartsView({ phase: 'passing' })
    observeOnlineCareer({ room: 'SNAP', view: open, mySeat: 1 })
    const first = loadOnlineCareerLedger().rooms.SNAP?.nonce
    observeOnlineCareer({ room: 'SNAP', view: open, mySeat: 1 })
    observeOnlineCareer({ room: 'SNAP', view: open, mySeat: 1 })
    expect(loadOnlineCareerLedger().rooms.SNAP?.nonce).toBe(first)
    expect(loadStats('hearts').matchesPlayed).toBe(0)
  })

  it('keeps credited keys when another tab saves an older ledger', () => {
    observeOnlineCareer({ room: 'TABS', view: heartsView({ phase: 'passing' }), mySeat: 1 })
    const stale = loadOnlineCareerLedger()
    observeOnlineCareer({
      room: 'TABS',
      view: heartsView({
        phase: 'game_over',
        winner: 1,
        matchComplete: true,
        scores: [40, 12, 55, 48],
      }),
      mySeat: 1,
    })
    expect(loadStats('hearts').matchesPlayed).toBe(1)
    saveOnlineCareerLedger(stale)
    const again = observeOnlineCareer({
      room: 'TABS',
      view: heartsView({
        phase: 'game_over',
        winner: 1,
        matchComplete: true,
        scores: [40, 12, 55, 48],
      }),
      mySeat: 1,
    })
    expect(again.creditedMatch).toBe(false)
    expect(loadStats('hearts').matchesPlayed).toBe(1)
    expect(loadOnlineCareerLedger().credited.length).toBeGreaterThan(0)
    expect(careerNoteForRoom('TABS')?.kind).toBe('counted')
  })

  it('clears the counted note when Spades or Euchre starts another deal', () => {
    observeOnlineCareer({ room: 'SPAD', view: spadesView({ phase: 'bidding' }), mySeat: 2 })
    observeOnlineCareer({
      room: 'SPAD',
      view: spadesView({ phase: 'game_over', winner: 'ns', matchComplete: true }),
      mySeat: 2,
    })
    expect(careerNoteForRoom('SPAD')?.kind).toBe('counted')
    observeOnlineCareer({ room: 'SPAD', view: spadesView({ phase: 'bidding' }), mySeat: 2 })
    expect(careerNoteForRoom('SPAD')).toBeNull()
    expect(loadStats('spades').matchesPlayed).toBe(1)

    observeOnlineCareer({ room: 'EUCH', view: euchreView({ phase: 'bidding' }), mySeat: 3 })
    observeOnlineCareer({
      room: 'EUCH',
      view: euchreView({ phase: 'game_over', winner: 'ew', matchComplete: true }),
      mySeat: 3,
    })
    expect(careerNoteForRoom('EUCH')?.kind).toBe('counted')
    observeOnlineCareer({ room: 'EUCH', view: euchreView({ phase: 'bidding' }), mySeat: 3 })
    expect(careerNoteForRoom('EUCH')).toBeNull()
    expect(loadStats('euchre').matchesPlayed).toBe(1)
    expect(loadOnlineCareerLedger().credited.length).toBeGreaterThan(0)
  })

  it('does not show a previous room note when creating or joining another room', () => {
    observeOnlineCareer({ room: 'OLD1', view: heartsView({ phase: 'passing' }), mySeat: 1 })
    observeOnlineCareer({
      room: 'OLD1',
      view: heartsView({ phase: 'game_over', winner: 1, matchComplete: true, scores: [40, 12, 55, 48] }),
      mySeat: 1,
    })
    expect(careerNoteForRoom('OLD1')?.kind).toBe('counted')
    observeOnlineCareer({ room: 'NEW1', view: heartsView({ phase: 'passing', cardTag: 'n' }), mySeat: 1 })
    expect(careerNoteForRoom('NEW1')).toBeNull()
    expect(careerNoteForRoom('OLD1')?.kind).toBe('counted')
    expect(loadStats('hearts').matchesPlayed).toBe(1)
  })

  it('clears the note after leaving a finished match and starting another session in that room', () => {
    observeOnlineCareer({ room: 'NEXT', view: heartsView({ phase: 'passing', cardTag: 'a' }), mySeat: 1 })
    observeOnlineCareer({
      room: 'NEXT',
      view: heartsView({
        phase: 'game_over',
        winner: 1,
        matchComplete: true,
        scores: [40, 12, 55, 48],
        cardTag: 'a',
      }),
      mySeat: 1,
    })
    expect(careerNoteForRoom('NEXT')?.kind).toBe('counted')
    markOnlineMatchAbandoned('NEXT')
    expect(careerNoteForRoom('NEXT')?.kind).toBe('counted')
    observeOnlineCareer({
      room: 'NEXT',
      view: heartsView({ phase: 'passing', scores: [0, 0, 0, 0], cardTag: 'b' }),
      mySeat: 1,
    })
    expect(careerNoteForRoom('NEXT')).toBeNull()
    expect(loadStats('hearts').matchesPlayed).toBe(1)
  })

  it('keeps the counted note across a reload of the same finished match, and a stale save cannot restore it after a new deal', () => {
    observeOnlineCareer({ room: 'KEEP', view: heartsView({ phase: 'passing' }), mySeat: 1 })
    const end = heartsView({
      phase: 'game_over',
      winner: 1,
      matchComplete: true,
      scores: [40, 12, 55, 48],
    })
    observeOnlineCareer({ room: 'KEEP', view: end, mySeat: 1 })
    const finished = loadOnlineCareerLedger()
    observeOnlineCareer({ room: 'KEEP', view: end, mySeat: 1 })
    expect(careerNoteForRoom('KEEP')?.kind).toBe('counted')
    expect(loadStats('hearts').matchesPlayed).toBe(1)

    observeOnlineCareer({
      room: 'KEEP',
      view: heartsView({ phase: 'passing', scores: [0, 0, 0, 0], cardTag: 'z' }),
      mySeat: 1,
    })
    expect(careerNoteForRoom('KEEP')).toBeNull()
    saveOnlineCareerLedger(finished)
    expect(careerNoteForRoom('KEEP')).toBeNull()
    expect(loadStats('hearts').matchesPlayed).toBe(1)
    expect(loadOnlineCareerLedger().credited.length).toBeGreaterThan(0)
  })
})
