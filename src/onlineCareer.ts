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
  /** Match this note belongs to. A newer session does not keep showing it. */
  matchKey?: string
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
  /** Highest hand seen in this match. A drop back to hand 1 is a new match. */
  maxHandSeen: number
  /** True after this phone saw the match end, even if the result did not count. */
  sawEnd: boolean
  /** Opening deal print, used only while the first deal is still untouched. */
  openingPrint: string
  openingPhase: string
  touchedAt: number
  hearts: HeartsMatchTrack
  spades: SpadesMatchTrack
  euchre: EuchreMatchTrack
}

export interface OnlineCareerLedger {
  credited: string[]
  rooms: Record<string, RoomSession>
  lastNote: Record<string, OnlineCareerNote>
  /** Per-room generation. A higher generation replaces the note, including a clear. */
  noteRev?: Record<string, number>
}

type Ledger = OnlineCareerLedger

function emptyLedger(): Ledger {
  return { credited: [], rooms: {}, lastNote: {}, noteRev: {} }
}

function loadNoteRev(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {}
  const out: Record<string, number> = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) out[key] = value
  }
  return out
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
      noteRev: loadNoteRev(parsed.noteRev),
    }
  } catch {
    return emptyLedger()
  }
}

function uniq(keys: string[]): string[] {
  return [...new Set(keys)]
}

function mergeSession(stored: RoomSession, incoming: RoomSession): RoomSession {
  if ((incoming.nonce ?? 1) !== (stored.nonce ?? 1)) {
    return (incoming.nonce ?? 1) > (stored.nonce ?? 1) ? incoming : stored
  }
  const newer = (incoming.touchedAt ?? 0) >= (stored.touchedAt ?? 0) ? incoming : stored
  const older = newer === incoming ? stored : incoming
  return {
    ...older,
    ...newer,
    creditedHands: [...new Set([...(stored.creditedHands ?? []), ...(incoming.creditedHands ?? [])])],
    matchCredited: Boolean(stored.matchCredited || incoming.matchCredited),
    sawEnd: Boolean(stored.sawEnd || incoming.sawEnd),
    maxHandSeen: Math.max(stored.maxHandSeen ?? 0, incoming.maxHandSeen ?? 0),
    seatedAtStart: Boolean(stored.seatedAtStart || incoming.seatedAtStart),
    leftEarly: Boolean(newer.leftEarly),
    touchedAt: Math.max(stored.touchedAt ?? 0, incoming.touchedAt ?? 0),
  }
}

function mergeLedgers(base: Ledger, incoming: Ledger): Ledger {
  const rooms: Record<string, RoomSession> = { ...base.rooms }
  for (const [code, session] of Object.entries(incoming.rooms ?? {})) {
    const prev = rooms[code]
    rooms[code] = prev ? mergeSession(prev, session) : session
  }
  return {
    credited: uniq([...(base.credited ?? []), ...(incoming.credited ?? [])]).slice(-MAX_CREDITED),
    rooms,
    noteRev: mergeNoteRev(base.noteRev, incoming.noteRev),
    lastNote: mergeNotes(base, incoming),
  }
}

function mergeNoteRev(
  base: Record<string, number> | undefined,
  incoming: Record<string, number> | undefined,
): Record<string, number> {
  const out: Record<string, number> = { ...(base ?? {}) }
  for (const [code, rev] of Object.entries(incoming ?? {})) {
    if (typeof rev !== 'number' || !Number.isFinite(rev)) continue
    out[code] = Math.max(out[code] ?? 0, rev)
  }
  return out
}

function mergeNotes(base: Ledger, incoming: Ledger): Record<string, OnlineCareerNote> {
  const lastNote: Record<string, OnlineCareerNote> = { ...(base.lastNote ?? {}) }
  const skip = new Set<string>()
  const codes = new Set<string>([
    ...Object.keys(base.noteRev ?? {}),
    ...Object.keys(incoming.noteRev ?? {}),
  ])
  for (const code of codes) {
    const baseRev = base.noteRev?.[code] ?? 0
    const incomingRev = incoming.noteRev?.[code] ?? 0
    if (baseRev === incomingRev) continue
    skip.add(code)
    if (incomingRev > baseRev) {
      const next = incoming.lastNote?.[code]
      if (next) lastNote[code] = next
      else delete lastNote[code]
    }
  }
  for (const code of Object.keys(incoming.rooms ?? {})) {
    if (skip.has(code)) continue
    const next = incoming.lastNote?.[code]
    const prev = lastNote[code]
    if (next) {
      lastNote[code] = prev?.kind === 'counted' && next.kind !== 'counted' ? prev : next
    } else if (prev?.kind !== 'counted') {
      delete lastNote[code]
    }
  }
  for (const [code, note] of Object.entries(incoming.lastNote ?? {})) {
    if (skip.has(code)) continue
    const prev = lastNote[code]
    lastNote[code] = prev?.kind === 'counted' && note.kind !== 'counted' ? prev : note
  }
  return lastNote
}

function saveLedger(ledger: Ledger): void {
  try {
    const merged = mergeLedgers(loadLedger(), ledger)
    localStorage.setItem(
      ONLINE_CAREER_KEY,
      JSON.stringify({
        credited: merged.credited.slice(-MAX_CREDITED),
        rooms: merged.rooms,
        lastNote: merged.lastNote,
        noteRev: merged.noteRev ?? {},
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

function noteVisible(ledger: Ledger, room: string): OnlineCareerNote | null {
  const note = ledger.lastNote[room]
  if (!note) return null
  if (note.matchKey) {
    const session = ledger.rooms[room]
    if (session?.matchKey && session.matchKey !== note.matchKey) return null
  }
  return note
}

export function careerNoteForRoom(room: string | null | undefined): OnlineCareerNote | null {
  if (!room) return null
  const ledger = loadLedger()
  return noteVisible(ledger, room.toUpperCase())
}

/** Drop a recap note so the next session cannot show it. A newer generation wins a merge. */
function clearRoomNote(ledger: Ledger, room: string): void {
  if (!ledger.lastNote[room]) return
  const rev = (ledger.noteRev?.[room] ?? 0) + 1
  ledger.noteRev = { ...(ledger.noteRev ?? {}), [room]: rev }
  delete ledger.lastNote[room]
}

function putRoomNote(ledger: Ledger, room: string, note: OnlineCareerNote): void {
  const matchKey = ledger.rooms[room]?.matchKey
  const next: OnlineCareerNote = matchKey ? { ...note, matchKey } : { ...note }
  const prev = ledger.lastNote[room]
  if (prev && prev.kind === next.kind && prev.text === next.text && prev.matchKey === next.matchKey) return
  const rev = (ledger.noteRev?.[room] ?? 0) + 1
  ledger.noteRev = { ...(ledger.noteRev ?? {}), [room]: rev }
  ledger.lastNote[room] = next
}

export function countedCareerNote(): OnlineCareerNote {
  return {
    kind: 'counted',
    text: 'Counted toward your career stats.',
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
  ledger.credited = uniq([...fresh.credited, ...ledger.credited, key])
  const merged = mergeLedgers(fresh, ledger)
  ledger.rooms = merged.rooms
  ledger.lastNote = merged.lastNote
  ledger.noteRev = merged.noteRev
  saveLedger(ledger)
  const again = loadLedger()
  ledger.credited = again.credited
  ledger.rooms = again.rooms
  ledger.lastNote = again.lastNote
  ledger.noteRev = again.noteRev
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

function trickCount(view: ProjectedState): number {
  const current = view.state.currentTrick?.length ?? 0
  const done = view.state.completedTricks?.length ?? 0
  return current + done
}

/** First deal of a match, before a card is played or a Hearts pass lands. */
function dealUntouched(view: ProjectedState): boolean {
  return openingLive(view) && trickCount(view) === 0
}

function fingerprint(room: string, view: ProjectedState): string {
  const you = view.viewerSeat
  const cards = [...view.state.players[you].hand.map((c) => c.id)].sort().join(',')
  const names = ([0, 1, 2, 3] as Seat[]).map((s) => view.state.players[s].name).join('|')
  const opener =
    view.gameId === 'hearts' ? view.state.passDirection : String(view.state.dealer)
  return `${room}|${view.gameId}|${view.state.phase}|${opener}|${cards}|${names}`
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
    maxHandSeen: view.state.handNumber,
    sawEnd: matchOver(view),
    openingPrint: dealUntouched(view) ? fingerprint(room, view) : '',
    openingPhase: view.state.phase,
    touchedAt: Date.now(),
    hearts: defaultHeartsMatchTrack(),
    spades: defaultSpadesMatchTrack(),
    euchre: defaultEuchreMatchTrack(),
  }
}

function progressedOrClosed(prev: RoomSession): boolean {
  return Boolean(
    prev.sawEnd ||
      prev.matchCredited ||
      (prev.maxHandSeen ?? 0) > 1 ||
      (prev.creditedHands?.length ?? 0) > 0,
  )
}

function isNewMatch(prev: RoomSession, room: string, view: ProjectedState): boolean {
  if (prev.gameId !== view.gameId) return true
  // Rematch or restart: the room deals hand 1 again after this match moved on or ended.
  if (openingLive(view) && progressedOrClosed(prev)) return true
  // Reconnect landed mid-rematch, after this phone had already seen the last match end.
  if (prev.sawEnd && !matchOver(view)) return true
  // Same opening phase, still no cards played, but the deal itself changed.
  if (
    dealUntouched(view) &&
    prev.openingPrint &&
    view.state.phase === prev.openingPhase &&
    fingerprint(room, view) !== prev.openingPrint
  ) {
    return true
  }
  return false
}

function sessionFor(ledger: Ledger, room: string, view: ProjectedState, seated: boolean): RoomSession {
  const prev = ledger.rooms[room]
  if (!prev || prev.gameId !== view.gameId) {
    const next = freshSession(room, view, seated && satFromTheStart(view), 1)
    ledger.rooms[room] = next
    if (prev || ledger.lastNote[room]) clearRoomNote(ledger, room)
    return next
  }
  if (isNewMatch(prev, room, view)) {
    const next = freshSession(room, view, seated && satFromTheStart(view), (prev.nonce ?? 1) + 1)
    ledger.rooms[room] = next
    clearRoomNote(ledger, room)
    return next
  }
  prev.maxHandSeen = Math.max(prev.maxHandSeen ?? 0, view.state.handNumber)
  prev.touchedAt = Date.now()
  if (matchOver(view)) prev.sawEnd = true
  if (!prev.openingPrint && dealUntouched(view)) {
    prev.openingPrint = fingerprint(room, view)
    prev.openingPhase = view.state.phase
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

  if (seated && session.leftEarly) {
    session.leftEarly = false
    session.touchedAt = Date.now()
    if (ledger.lastNote[room]?.kind === 'abandoned') clearRoomNote(ledger, room)
  }

  if (!seated) {
    ledger.rooms[room] = session
    saveLedger(ledger)
    return { ...empty, note: noteVisible(ledger, room) }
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
      putRoomNote(ledger, room, countedCareerNote())
    } else if (session.matchCredited) {
      putRoomNote(ledger, room, countedCareerNote())
    }
  } else if (matchOver(view) && !session.seatedAtStart) {
    putRoomNote(ledger, room, lateCareerNote())
  }

  ledger.rooms[room] = session
  saveLedger(ledger)
  return {
    creditedHand,
    creditedMatch,
    unlocks,
    note: noteVisible(ledger, room),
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
  session.touchedAt = Date.now()
  ledger.rooms[code] = session
  putRoomNote(ledger, code, {
    kind: 'abandoned',
    text: 'You left before the match ended, so the result did not count.',
  })
  saveLedger(ledger)
}

export function resetOnlineCareerLedger(): void {
  try {
    localStorage.removeItem(ONLINE_CAREER_KEY)
  } catch {
    /* ignore */
  }
}
