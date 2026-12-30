/** Credit a finished friends match to this phone's career, once. */

import type { Seat } from './core/types'
import { partnershipOf } from './core/partnership'
import {
  checkHandAchievements,
  checkMatchAchievements,
  handInputFromState,
  type Achievement,
} from './achievements'
import {
  checkEuchreHandAchievements,
  checkEuchreMatchAchievements,
  euchreHandInputFromState,
} from './achievements/euchre'
import {
  checkSpadesHandAchievements,
  checkSpadesMatchAchievements,
  spadesHandInputFromState,
} from './achievements/spades'
import type { GameId } from './games/registry'
import { teamHandResult } from './games/spades/scoring'
import { recordGoalEvent } from './goals'
import {
  defaultEuchreMatchTrack,
  defaultHeartsMatchTrack,
  defaultSpadesMatchTrack,
  type EuchreMatchTrack,
  type HeartsMatchTrack,
  type SpadesMatchTrack,
} from './matchTrack'
import type { ProjectedState } from './multiplayer/protocol'
import {
  recordEuchreHandEnd,
  recordHandEnd,
  recordMatchEnd,
  recordSpadesHandEnd,
} from './stats'

export const ONLINE_CAREER_KEY = 'cardparlour.onlineCareer.v1'

const MAX_CREDITED = 240

export type OnlineCareerKind = 'counted' | 'late' | 'abandoned' | 'watching'

export interface OnlineCareerNote {
  kind: OnlineCareerKind
  text: string
}

export interface OnlineCareerResult {
  creditedHand: boolean
  creditedMatch: boolean
  unlocks: Achievement[]
  note: OnlineCareerNote | null
}

interface RoomSession {
  matchKey: string
  gameId: GameId
  seatedAtStart: boolean
  creditedHands: number[]
  matchCredited: boolean
  leftEarly: boolean
  nonce: number
  hearts: HeartsMatchTrack
  spades: SpadesMatchTrack
  euchre: EuchreMatchTrack
}

export interface OnlineCareerLedger {
  credited: string[]
  rooms: Record<string, RoomSession>
  lastNote: Record<string, OnlineCareerNote>
}

type Ledger = OnlineCareerLedger

function emptyLedger(): Ledger {
  return { credited: [], rooms: {}, lastNote: {} }
}

function loadLedger(): Ledger {
  try {
    const raw = localStorage.getItem(ONLINE_CAREER_KEY)
    if (!raw) return emptyLedger()
    const parsed = JSON.parse(raw) as Partial<Ledger>
    return {
      credited: Array.isArray(parsed.credited)
        ? parsed.credited.filter((k) => typeof k === 'string').slice(-MAX_CREDITED)
        : [],
      rooms:
        parsed.rooms && typeof parsed.rooms === 'object'
          ? (parsed.rooms as Record<string, RoomSession>)
          : {},
      lastNote:
        parsed.lastNote && typeof parsed.lastNote === 'object'
          ? (parsed.lastNote as Record<string, OnlineCareerNote>)
          : {},
    }
  } catch {
    return emptyLedger()
  }
}

function saveLedger(ledger: Ledger): void {
  try {
    localStorage.setItem(
      ONLINE_CAREER_KEY,
      JSON.stringify({
        credited: ledger.credited.slice(-MAX_CREDITED),
        rooms: ledger.rooms,
        lastNote: ledger.lastNote,
      }),
    )
  } catch {
    /* ignore */
  }
}

export function loadOnlineCareerLedger(): Ledger {
  return loadLedger()
}

export function saveOnlineCareerLedger(ledger: Ledger): void {
  saveLedger(ledger)
}

export function careerNoteForRoom(room: string | null | undefined): OnlineCareerNote | null {
  if (!room) return null
  return loadLedger().lastNote[room.toUpperCase()] ?? null
}

export function countedCareerNote(): OnlineCareerNote {
  return {
    kind: 'counted',
    text: 'Counted toward career on this phone.',
  }
}

export function lateCareerNote(): OnlineCareerNote {
  return {
    kind: 'late',
    text: 'Hands you sat counted. This match started before you sat, so the result did not.',
  }
}

function claim(ledger: Ledger, key: string): boolean {
  const fresh = loadLedger()
  if (fresh.credited.includes(key) || ledger.credited.includes(key)) return false
  ledger.credited = [...fresh.credited, ...ledger.credited.filter((k) => !fresh.credited.includes(k)), key]
  ledger.rooms = { ...fresh.rooms, ...ledger.rooms }
  ledger.lastNote = { ...fresh.lastNote, ...ledger.lastNote }
  saveLedger(ledger)
  const again = loadLedger()
  return again.credited.includes(key)
}

function openingLive(view: ProjectedState): boolean {
  if (view.state.handNumber !== 1) return false
  if (matchOver(view)) return false
  if (view.state.phase === 'hand_result') return false
  return true
}

function satFromTheStart(view: ProjectedState): boolean {
  return view.state.handNumber === 1 && !matchOver(view)
}

function matchOver(view: ProjectedState): boolean {
  return view.state.phase === 'game_over' || Boolean(view.state.matchComplete && view.state.winner != null)
}

function fingerprint(room: string, view: ProjectedState): string {
  const you = view.viewerSeat
  const cards = [...view.state.players[you].hand.map((c) => c.id)].sort().join(',')
  const names = ([0, 1, 2, 3] as Seat[]).map((s) => view.state.players[s].name).join('|')
  const opener =
    view.gameId === 'hearts' ? view.state.passDirection : String(view.state.dealer)
  return `${room}|${view.gameId}|${opener}|${cards}|${names}`
}

function endFingerprint(room: string, view: ProjectedState): string {
  if (view.gameId === 'hearts') {
    const scores = ([0, 1, 2, 3] as Seat[]).map((s) => view.state.players[s].totalScore).join('-')
    return `${room}|hearts|end|${view.state.winner}|${scores}|${view.state.handNumber}`
  }
  const ns = view.state.teamScores.ns
  const ew = view.state.teamScores.ew
  return `${room}|${view.gameId}|end|${view.state.winner}|${ns}-${ew}|${view.state.handNumber}`
}

function freshSession(
  room: string,
  view: ProjectedState,
  seatedAtStart: boolean,
  nonce: number,
): RoomSession {
  const base = openingLive(view) ? fingerprint(room, view) : endFingerprint(room, view)
  return {
    matchKey: `${base}|${nonce}`,
    gameId: view.gameId,
    seatedAtStart,
    creditedHands: [],
    matchCredited: false,
    leftEarly: false,
    nonce,
    hearts: defaultHeartsMatchTrack(),
    spades: defaultSpadesMatchTrack(),
    euchre: defaultEuchreMatchTrack(),
  }
}

function sessionFor(ledger: Ledger, room: string, view: ProjectedState, seated: boolean): RoomSession {
  const prev = ledger.rooms[room]
  const liveOpen = openingLive(view)
  if (!prev || prev.gameId !== view.gameId) {
    const next = freshSession(room, view, seated && satFromTheStart(view), 1)
    ledger.rooms[room] = next
    return next
  }
  if (liveOpen && (prev.matchCredited || prev.leftEarly)) {
    const next = freshSession(room, view, seated && satFromTheStart(view), (prev.nonce ?? 1) + 1)
    ledger.rooms[room] = next
    return next
  }
  return prev
}

function creditHeartsHand(
  view: Extract<ProjectedState, { gameId: 'hearts' }>,
  session: RoomSession,
): Achievement[] {
  const you = view.viewerSeat
  const human = view.state.players[you]
  const handPts = view.state.handScores?.[you] ?? human.handPoints
  const mt = session.hearts
  mt.hands += 1
  if (handPts === 0) mt.zeroHands += 1
  if (!human.hasQueen) mt.queenFreeHands += 1
  if (view.state.moonShooter === you) mt.moonsByHuman += 1
  if (view.state.moonShooter != null && view.state.moonShooter !== you) mt.hadOpponentMoon = true
  const leader = Math.min(...([0, 1, 2, 3] as const).map((s) => view.state.players[s].totalScore))
  const deficit = human.totalScore - leader
  if (deficit > mt.maxDeficit) mt.maxDeficit = deficit

  const stats = recordHandEnd({
    humanPoints: handPts,
    humanTookQueen: human.hasQueen,
    moonShooter: view.state.moonShooter,
    humanSeat: you,
  })
  recordGoalEvent({ metric: 'hands_played' })
  if (handPts === 0) recordGoalEvent({ metric: 'clean_hands' })
  if (!human.hasQueen) recordGoalEvent({ metric: 'queen_free_hands' })
  if (handPts > 0 && handPts <= 5) recordGoalEvent({ metric: 'hands_under_five' })
  if (view.state.moonShooter === you) recordGoalEvent({ metric: 'moons_shot' })
  return checkHandAchievements(
    handInputFromState(view.state, mt.zeroHands, mt.queenFreeHands, mt.hadOpponentMoon, mt.maxDeficit, you),
    stats,
  )
}

function creditSpadesHand(
  view: Extract<ProjectedState, { gameId: 'spades' }>,
  session: RoomSession,
): Achievement[] {
  const you = view.viewerSeat
  const yourTeam = partnershipOf(you)
  const mt = session.spades
  mt.hands += 1
  const handPts = view.state.handScores?.[yourTeam] ?? 0
  if (view.state.teamScores[yourTeam] < mt.prevTeamScore + handPts) mt.hadBagPenalty = true
  mt.prevTeamScore = view.state.teamScores[yourTeam]

  const handInput = spadesHandInputFromState(view.state, undefined, you)
  const summary = view.state.lastHandSummary
  const teamSet = summary ? teamHandResult(yourTeam, summary) === 'set' : false
  const oppTeam = yourTeam === 'ns' ? 'ew' : 'ns'
  const setThem = summary ? teamHandResult(oppTeam, summary) === 'set' : false
  const hadBagPenalty = (summary?.teams[yourTeam].bagPenalty ?? 0) > 0
  const humanNilMade = handInput.humanNil && handInput.humanTricks === 0
  const stats = recordSpadesHandEnd({
    humanNil: handInput.humanNil,
    humanNilMade,
    humanBlindNil: handInput.humanBlindNil,
    humanBlindNilMade: humanNilMade && handInput.humanBlindNil,
    teamMadeBid: handInput.teamMadeBid,
    teamSet,
    hadBagPenalty,
  })
  recordGoalEvent({ metric: 'hands_played' }, 'spades')
  if (handInput.teamMadeBid) recordGoalEvent({ metric: 'team_bid_made' }, 'spades')
  if (setThem) recordGoalEvent({ metric: 'team_set' }, 'spades')
  if (handInput.humanNil && handInput.humanTricks === 0) {
    recordGoalEvent({ metric: 'nil_made' }, 'spades')
    if (handInput.humanBlindNil) recordGoalEvent({ metric: 'blind_nil_made' }, 'spades')
  }
  return checkSpadesHandAchievements(handInput, stats)
}

function creditEuchreHand(
  view: Extract<ProjectedState, { gameId: 'euchre' }>,
  session: RoomSession,
): Achievement[] {
  session.euchre.hands += 1
  const handInput = euchreHandInputFromState(view.state, undefined, view.viewerSeat)
  const stats = recordEuchreHandEnd(handInput)
  recordGoalEvent({ metric: 'hands_played' }, 'euchre')
  if (handInput.humanOrdered && handInput.makerTricks >= 3) {
    recordGoalEvent({ metric: 'orders_made' }, 'euchre')
  }
  if (handInput.defendedEuchre) recordGoalEvent({ metric: 'euchres_made' }, 'euchre')
  if (handInput.marched && handInput.humanTeamMaker) {
    recordGoalEvent({ metric: 'marches_made' }, 'euchre')
  }
  if (handInput.loner && handInput.marched && handInput.humanOrdered) {
    recordGoalEvent({ metric: 'loners_made' }, 'euchre')
  }
  return checkEuchreHandAchievements(handInput, stats)
}

function creditHeartsMatch(
  view: Extract<ProjectedState, { gameId: 'hearts' }>,
  session: RoomSession,
): Achievement[] {
  const you = view.viewerSeat
  const winner = view.state.winner
  if (winner == null) return []
  const humanScore = view.state.players[you].totalScore
  const winnerScore = view.state.players[winner].totalScore
  const won = winner === you
  const mt = session.hearts
  const handsInMatch = mt.hands || view.state.handNumber
  const stats = recordMatchEnd({
    humanWon: won,
    humanScore,
    winnerScore,
    handsInMatch,
    moonsInMatch: mt.moonsByHuman,
    cleanHandsInMatch: mt.zeroHands,
    online: true,
  })
  recordGoalEvent({ metric: 'matches_played' })
  if (won) recordGoalEvent({ metric: 'matches_won' })
  return checkMatchAchievements(
    {
      humanWon: won,
      humanScore,
      zeroHandsThisMatch: mt.zeroHands,
      queenFreeHandsThisMatch: mt.queenFreeHands,
      moonsByHumanThisMatch: mt.moonsByHuman,
      matchHadOpponentMoon: mt.hadOpponentMoon,
      handsInMatch,
      maxDeficitThisMatch: mt.maxDeficit,
    },
    stats,
  )
}

function creditSpadesMatch(
  view: Extract<ProjectedState, { gameId: 'spades' }>,
  session: RoomSession,
): Achievement[] {
  const you = view.viewerSeat
  const yourTeam = partnershipOf(you)
  const winner = view.state.winner
  if (winner == null) return []
  const humanWon = winner === yourTeam
  const mt = session.spades
  const handsInMatch = mt.hands || view.state.handNumber
  const stats = recordMatchEnd(
    {
      humanWon,
      humanScore: view.state.teamScores[yourTeam],
      winnerScore: view.state.teamScores[winner],
      handsInMatch,
      moonsInMatch: 0,
      cleanHandsInMatch: 0,
      online: true,
    },
    'spades',
  )
  recordGoalEvent({ metric: 'matches_played' }, 'spades')
  if (humanWon) recordGoalEvent({ metric: 'matches_won' }, 'spades')
  return checkSpadesMatchAchievements(
    {
      humanWon,
      teamScore: view.state.teamScores[yourTeam],
      raceTo: view.state.rules?.raceTo ?? 500,
      hadBagPenalty: mt.hadBagPenalty,
      handsInMatch,
    },
    stats,
  )
}

function creditEuchreMatch(
  view: Extract<ProjectedState, { gameId: 'euchre' }>,
  session: RoomSession,
): Achievement[] {
  const you = view.viewerSeat
  const yourTeam = partnershipOf(you)
  const winner = view.state.winner
  if (winner == null) return []
  const humanWon = winner === yourTeam
  const handsInMatch = session.euchre.hands || view.state.handNumber
  const stats = recordMatchEnd(
    {
      humanWon,
      humanScore: view.state.teamScores[yourTeam],
      winnerScore: view.state.teamScores[winner],
      handsInMatch,
      moonsInMatch: 0,
      cleanHandsInMatch: 0,
      online: true,
    },
    'euchre',
  )
  recordGoalEvent({ metric: 'matches_played' }, 'euchre')
  if (humanWon) recordGoalEvent({ metric: 'matches_won' }, 'euchre')
  return checkEuchreMatchAchievements(
    {
      humanWon,
      raceTo: view.state.rules.raceTo,
      handsInMatch,
    },
    stats,
  )
}

/**
 * Apply career credit for the current friends-table snapshot.
 * Abandoned matches do not write a match result. Late joiners keep hand credit only.
 */
export function observeOnlineCareer(opts: {
  room: string
  view: ProjectedState | null
  mySeat: Seat | null
}): OnlineCareerResult {
  const empty: OnlineCareerResult = {
    creditedHand: false,
    creditedMatch: false,
    unlocks: [],
    note: careerNoteForRoom(opts.room),
  }
  const room = opts.room.trim().toUpperCase()
  if (!room || !opts.view || opts.mySeat == null) return empty

  const view = opts.view
  const seated = Boolean(view.state.players[opts.mySeat]?.isHuman)
  const ledger = loadLedger()
  const session = sessionFor(ledger, room, view, seated)

  if (!seated) {
    saveLedger(ledger)
    return { ...empty, note: ledger.lastNote[room] ?? null }
  }

  const unlocks: Achievement[] = []
  let creditedHand = false
  let creditedMatch = false
  const handDone = view.state.phase === 'hand_result' || view.state.phase === 'game_over'

  if (handDone) {
    const handKey = `${session.matchKey}:h${view.state.handNumber}`
    if (!session.creditedHands.includes(view.state.handNumber) && claim(ledger, handKey)) {
      session.creditedHands.push(view.state.handNumber)
      creditedHand = true
      if (view.gameId === 'hearts') unlocks.push(...creditHeartsHand(view, session))
      else if (view.gameId === 'spades') unlocks.push(...creditSpadesHand(view, session))
      else unlocks.push(...creditEuchreHand(view, session))
    }
  }

  if (matchOver(view) && session.seatedAtStart && !session.leftEarly) {
    const matchKey = `${session.matchKey}:match`
    if (!session.matchCredited && claim(ledger, matchKey)) {
      session.matchCredited = true
      creditedMatch = true
      if (view.gameId === 'hearts') unlocks.push(...creditHeartsMatch(view, session))
      else if (view.gameId === 'spades') unlocks.push(...creditSpadesMatch(view, session))
      else unlocks.push(...creditEuchreMatch(view, session))
      ledger.lastNote[room] = countedCareerNote()
    } else if (session.matchCredited) {
      ledger.lastNote[room] = countedCareerNote()
    }
  } else if (matchOver(view) && !session.seatedAtStart) {
    ledger.lastNote[room] = lateCareerNote()
  }

  ledger.rooms[room] = session
  saveLedger(ledger)
  return {
    creditedHand,
    creditedMatch,
    unlocks,
    note: ledger.lastNote[room] ?? null,
  }
}

/** Leaving before the match ends drops the match result. Hands already finished stay. */
export function markOnlineMatchAbandoned(room: string | null | undefined): void {
  if (!room) return
  const code = room.trim().toUpperCase()
  const ledger = loadLedger()
  const session = ledger.rooms[code]
  if (!session || session.matchCredited) return
  session.leftEarly = true
  ledger.lastNote[code] = {
    kind: 'abandoned',
    text: 'You left before the match ended, so the result did not count.',
  }
  ledger.rooms[code] = session
  saveLedger(ledger)
}

export function resetOnlineCareerLedger(): void {
  try {
    localStorage.removeItem(ONLINE_CAREER_KEY)
  } catch {
    /* ignore */
  }
}
