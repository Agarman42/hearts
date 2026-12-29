import type { Seat } from '../core/types'
import { SEATS } from '../core/types'
import { DEFAULT_CHARACTER_IDS } from '../characters'
import type { SeatPrefs } from '../prefs'
import type { GameId } from '../games/registry'
import { namesForMatch } from './identity'
import {
  MP_AI_DELAY_MS,
  MP_BID_ACK_MS,
  MP_HAND_RECAP_MS,
  MP_TRICK_REVEAL_MS,
} from './pacing'
import { DEFAULT_HEARTS_RULES } from '../games/hearts/types'
import { defaultRoomRules } from './roomRules'
import { choosePassCards } from '../games/hearts/ai'
import {
  acceptReceivedForSeat,
  advanceAfterTrick as advanceHeartsTrick,
  completeAllAiPass,
  confirmPassForSeat,
  createInitialState as createHeartsState,
  dealHand as dealHearts,
  nextHand as nextHeartsHand,
  runAiTurn as runHeartsAi,
  runAutoTurn as runHeartsAuto,
  startNewGame as startHearts,
  type HeartsState,
} from '../games/hearts/engine'
import {
  advanceAfterTrick as advanceSpadesTrick,
  createInitialState as createSpadesState,
  dealHand as dealSpades,
  nextHand as nextSpadesHand,
  runAiTurn as runSpadesAi,
  startNewGame as startSpades,
  type SpadesState,
} from '../games/spades/engine'
import {
  ackDiscardComplete,
  ackLonerChoice,
  ackTrumpCall,
  advanceAfterTrick as advanceEuchreTrick,
  createInitialState as createEuchreState,
  dealHand as dealEuchre,
  nextHand as nextEuchreHand,
  runAiTurn as runEuchreAi,
  startNewGame as startEuchre,
  type EuchreState,
} from '../games/euchre/engine'
import { applyGameAction } from './apply'
import { canStart, createLobby, normalizeTurnClock, reduceLobby } from './lobby'
import { lateJoinSeat } from './seats'
import { projectForSeat } from './project'
import { cleanDisplayName } from '../displayName'
import type {
  ClientMessage,
  ErrorCode,
  GameBundle,
  LobbyState,
  PausedInfo,
  RoomRulesSnapshot,
  ServerMessage,
  TurnClockSetting,
} from './protocol'
import { PROTOCOL_VERSION } from './protocol'
import { HOST_HANDOFF_MS, SEAT_HOLD_MS } from './seatHold'
import { newPlayerToken } from './token'

export type DelayKind = 'ai' | 'recap' | 'lobby_disconnect' | 'match_disconnect' | 'turn_clock'

export type Outbox = {
  to: { playerId: string; msg: ServerMessage }[]
  delayMs?: { kind: DelayKind; ms: number; seat?: Seat }
}

export type RoomSessionCreateOpts = {
  code: string
  gameId: GameId
  hostId: string
  hostName: string
  aiDifficulty?: 'easy' | 'medium' | 'hard'
  /** Pre-minted host token from POST /rooms so a joiner cannot claim the host seat. */
  hostToken?: string
  rules?: RoomRulesSnapshot
  awaySeat?: 'ask' | 'bot'
  turnClock?: TurnClockSetting
}

export type RoomSessionJSON = {
  lobby: LobbyState
  tokens: Record<string, string>
  bundle: GameBundle | null
  seq: number
  lastClientSeq: Record<string, number>
  disconnectedAt: Record<string, number>
  pendingDelay: { kind: DelayKind; fireAt: number; seat?: Seat } | null
  pausedSeat?: Seat | null
  pausedUntil?: number | null
  replaceVotes?: Record<string, boolean>
  replaceSeat?: Seat | null
  spectators?: string[]
  idleSince?: number | null
  closed?: boolean
  /** When the current human obligation started. Missing on older rooms. */
  turnWait?: { key: string; since: number } | null
  waiters?: Record<string, string>
  clockHolds?: string[]
  clockHoldSince?: number | null
}

const LOBBY_GRACE_MS = SEAT_HOLD_MS
const MATCH_GRACE_MS = SEAT_HOLD_MS
const IDLE_CLOSE_MS = 10 * 60_000
/** Never arm the Durable Object alarm sooner than this. A wake of "now" hot-loops. */
const MIN_ALARM_MS = 250

/** A hello with no protocol is the client that is live today. */
function helloProtocolOk(protocol: number | undefined): boolean {
  if (protocol == null) return true
  return Number.isInteger(protocol) && protocol >= 1 && protocol <= PROTOCOL_VERSION
}

type IdentityPlayer = { isHuman: boolean; name: string; difficulty: 'easy' | 'medium' | 'hard' }

function seatOf(chairs: LobbyState['chairs'], playerId: string): Seat | null {
  for (const s of SEATS) {
    if (chairs[s]?.playerId === playerId) return s
  }
  return null
}

function mapFromRecord<V>(rec: Record<string, V>): Map<string, V> {
  return new Map(Object.entries(rec))
}

function recordFromMap<V>(map: Map<string, V>): Record<string, V> {
  return Object.fromEntries(map.entries())
}

function seatPrefsFromLobby(lobby: LobbyState): Record<Seat, SeatPrefs> {
  const names = namesForMatch(lobby)
  const seats = {} as Record<Seat, SeatPrefs>
  for (const seat of SEATS) {
    seats[seat] = {
      name: names[seat],
      difficulty: lobby.aiDifficulty,
      characterId: DEFAULT_CHARACTER_IDS[seat],
    }
  }
  return seats
}

function patchIdentities<T extends { players: Record<Seat, IdentityPlayer> }>(
  state: T,
  lobby: LobbyState,
  spectators: ReadonlySet<string>,
): T {
  const names = namesForMatch(lobby)
  const players = { ...state.players }
  for (const seat of SEATS) {
    const occ = lobby.chairs[seat]
    players[seat] = {
      ...players[seat],
      isHuman: occ != null && !spectators.has(occ.playerId),
      name: names[seat],
      difficulty: lobby.aiDifficulty,
    }
  }
  return { ...state, players }
}

function startBundle(lobby: LobbyState, spectators: ReadonlySet<string> = new Set()): GameBundle {
  const seats = seatPrefsFromLobby(lobby)
  // Engines hardcode isHuman to seat 0. Patch identities before the last
  // dealHand so auto-AI bids/passes skip real humans in other chairs.
  const rules = lobby.rules ?? defaultRoomRules(lobby.gameId)
  if (lobby.gameId === 'spades') {
    const spadesRules = rules.gameId === 'spades' ? rules.spades : undefined
    let state: SpadesState = createSpadesState({ seats, spadesRules })
    const opening = { handNumber: state.handNumber, dealer: state.dealer }
    state = startSpades(state)
    state = patchIdentities(state, lobby, spectators)
    state = dealSpades({ ...state, ...opening })
    return { gameId: 'spades', state }
  }
  if (lobby.gameId === 'euchre') {
    const euchreRules = rules.gameId === 'euchre' ? rules.euchre : undefined
    let state: EuchreState = createEuchreState({ seats, euchreRules })
    const opening = { handNumber: state.handNumber, dealer: state.dealer }
    state = startEuchre(state)
    state = patchIdentities(state, lobby, spectators)
    state = dealEuchre({ ...state, ...opening })
    return { gameId: 'euchre', state }
  }
  const heartsRules = rules.gameId === 'hearts' ? rules.hearts : DEFAULT_HEARTS_RULES
  let state: HeartsState = createHeartsState({ seats, rules: heartsRules })
  const openingHand = state.handNumber
  state = startHearts(state)
  state = patchIdentities(state, lobby, spectators)
  state = dealHearts({ ...state, handNumber: openingHand })
  return { gameId: 'hearts', state: fillAiPassSelections(state) }
}

function fillAiPassSelections(state: HeartsState): HeartsState {
  if (state.phase !== 'passing' || state.passDirection === 'hold') return state
  const passSelections = { ...state.passSelections }
  const players = { ...state.players }
  const need = state.rules.passCount
  for (const seat of SEATS) {
    if (players[seat].isHuman) continue
    if ((passSelections[seat]?.length ?? 0) === need) continue
    const picks = choosePassCards(players[seat].hand, players[seat].difficulty, need)
    passSelections[seat] = picks
    players[seat] = { ...players[seat], selectedPass: picks }
  }
  return { ...state, passSelections, players }
}

function runAi(bundle: GameBundle): GameBundle {
  if (bundle.gameId === 'spades') {
    return { gameId: 'spades', state: runSpadesAi(bundle.state) }
  }
  if (bundle.gameId === 'euchre') {
    return { gameId: 'euchre', state: runEuchreAi(bundle.state) }
  }
  return { gameId: 'hearts', state: runHeartsAi(bundle.state) }
}

function whoseTurn(bundle: GameBundle): Seat | null {
  return bundle.state.whoseTurn
}

function matchIsOver(bundle: GameBundle): boolean {
  const s = bundle.state
  return s.matchComplete === true || s.phase === 'game_over'
}

function isAiSeat(bundle: GameBundle, seat: Seat): boolean {
  return !bundle.state.players[seat].isHuman
}

function turnClockMs(setting: TurnClockSetting | undefined): number | null {
  if (setting === 'off') return null
  if (setting === 30) return 30_000
  return 60_000
}

function bundleMotion(bundle: GameBundle): string {
  const hands = SEATS.map((seat) => bundle.state.players[seat].hand.map((card) => card.id).join('.')).join('|')
  const trick = bundle.state.currentTrick.map((play) => play.card.id).join('.')
  let extra = ''
  if (bundle.gameId === 'hearts') {
    extra = SEATS.map((seat) => (bundle.state.passSelections[seat] ?? []).map((card) => card.id).join('.')).join(',')
    extra += SEATS.map((seat) => bundle.state.pendingReceives[seat]?.length ?? 0).join(',')
  } else if (bundle.gameId === 'spades') {
    extra = JSON.stringify(bundle.state.bids)
  } else {
    extra = `${bundle.state.trump ?? ''}:${bundle.state.passedThisRound.length}:${bundle.state.phase}`
  }
  return `${bundle.gameId}:${bundle.state.phase}:${bundle.state.whoseTurn}:${bundle.state.handNumber}:${hands}:${trick}:${extra}`
}

export class RoomSession {
  private lobby: LobbyState
  private tokens = new Map<string, string>()
  private bundle: GameBundle | null = null
  private seq = 0
  private lastClientSeq = new Map<string, number>()
  private disconnectedAt = new Map<string, number>()
  private pendingDelay: { kind: DelayKind; fireAt: number; seat?: Seat } | null = null
  private pausedSeat: Seat | null = null
  private pausedUntil: number | null = null
  private replaceVotes: Record<string, boolean> = {}
  private replaceSeat: Seat | null = null
  private spectators = new Set<string>()
  private idleSince: number | null = null
  private closed = false
  private turnWait: { key: string; since: number } | null = null
  private clockNote: string | null = null
  private waiters = new Map<string, string>()
  private clockHolds = new Set<string>()
  private clockHoldSince: number | null = null

  private constructor(lobby: LobbyState) {
    this.lobby = lobby
  }

  static create(opts: RoomSessionCreateOpts): RoomSession {
    const room = new RoomSession(createLobby(opts))
    if (opts.hostToken) {
      room.tokens.set(opts.hostId, opts.hostToken)
    }
    return room
  }

  static fromJSON(data: RoomSessionJSON): RoomSession {
    const room = new RoomSession({
      ...data.lobby,
      fillNames: data.lobby.fillNames ?? {},
      awaySeat: data.lobby.awaySeat ?? 'bot',
      turnClock: normalizeTurnClock(data.lobby.turnClock),
    })
    room.tokens = mapFromRecord(data.tokens)
    room.bundle = data.bundle
    room.seq = data.seq
    room.lastClientSeq = mapFromRecord(data.lastClientSeq)
    room.disconnectedAt = mapFromRecord(data.disconnectedAt)
    room.pendingDelay = data.pendingDelay
    room.pausedSeat = data.pausedSeat ?? null
    room.pausedUntil = data.pausedUntil ?? null
    room.replaceVotes = data.replaceVotes ?? {}
    room.replaceSeat = data.replaceSeat ?? null
    room.spectators = new Set(data.spectators ?? [])
    room.idleSince = data.idleSince ?? null
    room.closed = data.closed ?? false
    room.turnWait = data.turnWait ?? null
    room.waiters = mapFromRecord(data.waiters ?? {})
    room.clockHolds = new Set(data.clockHolds ?? [])
    room.clockHoldSince = data.clockHoldSince ?? null
    return room
  }

  toJSON(): RoomSessionJSON {
    return {
      lobby: this.lobby,
      tokens: recordFromMap(this.tokens),
      bundle: this.bundle,
      seq: this.seq,
      lastClientSeq: recordFromMap(this.lastClientSeq),
      disconnectedAt: recordFromMap(this.disconnectedAt),
      pendingDelay: this.pendingDelay,
      pausedSeat: this.pausedSeat,
      pausedUntil: this.pausedUntil,
      replaceVotes: this.replaceVotes,
      replaceSeat: this.replaceSeat,
      spectators: [...this.spectators],
      idleSince: this.idleSince,
      closed: this.closed,
      turnWait: this.turnWait,
      waiters: recordFromMap(this.waiters),
      clockHolds: [...this.clockHolds],
      clockHoldSince: this.clockHoldSince,
    }
  }

  isClosed(): boolean {
    return this.closed
  }

  /** @internal tests / later tasks */
  debugBundle(): GameBundle | null {
    return this.bundle
  }

  /** @internal tests / later tasks */
  debugLobby(): LobbyState {
    return this.lobby
  }

  /** @internal soak tests — the next play or clock, ignoring an idle-close alarm */
  debugSoonestWorkAt(): number | null {
    let soonest: number | null = this.pendingDelay?.fireAt ?? null
    const clockAt = this.turnClockDeadline()
    if (clockAt != null && (soonest == null || clockAt < soonest)) soonest = clockAt
    return soonest
  }

  /** @internal soak tests — every chair plays as the computer */
  debugForceAllBots(): void {
    if (!this.bundle) return
    const players = { ...this.bundle.state.players }
    for (const seat of SEATS) {
      players[seat] = { ...players[seat], isHuman: false }
    }
    this.bundle = { ...this.bundle, state: { ...this.bundle.state, players } } as GameBundle
  }

  /** @internal tests — mark the current match complete without playing it out */
  debugForceMatchOver(): void {
    if (!this.bundle) return
    this.bundle = {
      ...this.bundle,
      state: { ...this.bundle.state, matchComplete: true, phase: 'hand_result' },
    } as GameBundle
  }

  playerIdForToken(token: string): string | undefined {
    for (const [playerId, t] of this.tokens) {
      if (t === token) return playerId
    }
    return undefined
  }

  hostHasToken(): boolean {
    return this.tokens.has(this.lobby.hostId)
  }

  handle(playerId: string, msg: ClientMessage, now: number): Outbox {
    if (msg.type === 'hello') {
      return this.handleHello(playerId, msg, now)
    }
    if (msg.type === 'set_name') {
      return this.handleSetName(playerId, msg, now)
    }
    if (msg.type === 'set_turn_clock') {
      return this.handleTurnClock(playerId, msg, now)
    }
    if (msg.type === 'start') {
      return this.handleStart(playerId, msg, now)
    }
    if (msg.type === 'game_action') {
      return this.handleGameAction(playerId, msg, now)
    }
    if (msg.type === 'leave' && this.bundle != null) {
      const beforeHost = this.lobby.hostId
      this.passHost(playerId)
      return this.withHostNotice(beforeHost, this.markDisconnected(playerId, now))
    }
    if (msg.type === 'vote_replace_ai') {
      return this.handleVoteReplace(playerId, msg, now)
    }
    if (msg.type === 'rematch') {
      return this.handleRematch(playerId, now)
    }
    if (msg.type === 'hold_clock') {
      return this.handleHoldClock(playerId, msg, now)
    }
    if (msg.type === 'sit' && this.bundle != null) {
      return this.handleLateSit(playerId, msg, now)
    }
    return this.handleLobbyAction(playerId, msg)
  }

  tick(now: number): Outbox {
    if (this.closed) return { to: [] }

    if (this.idleSince != null && now >= this.idleSince + IDLE_CLOSE_MS) {
      this.closed = true
      this.pendingDelay = null
      return { to: [] }
    }

    const handed = this.maybeHandoffHost(now)

    if (!this.bundle) {
      return this.withHostHandoff(handed, this.tickLobbyDisconnects(now), now)
    }

    const replaceOut = this.tickMatchReplace(now)
    if (replaceOut) return this.withHostHandoff(handed, this.withWake(replaceOut, now), now)

    if (this.pendingDelay && now < this.pendingDelay.fireAt) {
      return this.withHostHandoff(handed, this.withWake({ to: [] }, now), now)
    }

    if (this.bundle.gameId === 'spades') {
      if (this.bundle.state.phase === 'trick_reveal') {
        this.bundle = { gameId: 'spades', state: advanceSpadesTrick(this.bundle.state) }
        this.seq += 1
        this.pendingDelay = null
        return this.withHostHandoff(handed, this.snapshotsWithAiDelay(now), now)
      }
      if (this.bundle.state.phase === 'hand_result' && !this.bundle.state.matchComplete) {
        this.bundle = { gameId: 'spades', state: nextSpadesHand(this.bundle.state) }
        this.seatWaiters()
        this.seq += 1
        this.pendingDelay = null
        return this.withHostHandoff(handed, this.snapshotsWithAiDelay(now), now)
      }
    }

    if (this.bundle.gameId === 'hearts') {
      if (this.bundle.state.phase === 'trick_reveal') {
        this.bundle = { gameId: 'hearts', state: advanceHeartsTrick(this.bundle.state) }
        this.seq += 1
        this.pendingDelay = null
        return this.withHostHandoff(handed, this.snapshotsWithAiDelay(now), now)
      }
      if (this.bundle.state.phase === 'hand_result' && !this.bundle.state.matchComplete) {
        this.bundle = { gameId: 'hearts', state: nextHeartsHand(this.bundle.state) }
        this.seatWaiters()
        this.bundle = { gameId: 'hearts', state: fillAiPassSelections(this.bundle.state) }
        this.seq += 1
        this.pendingDelay = null
        return this.withHostHandoff(handed, this.snapshotsWithAiDelay(now), now)
      }
    }

    if (this.bundle.gameId === 'euchre') {
      const s = this.bundle.state
      if (s.awaitingTrumpAck) {
        this.bundle = { gameId: 'euchre', state: ackTrumpCall(s) }
        this.seq += 1
        this.pendingDelay = null
        return this.withHostHandoff(handed, this.snapshotsWithAiDelay(now), now)
      }
      if (s.awaitingDiscardAck) {
        this.bundle = { gameId: 'euchre', state: ackDiscardComplete(s) }
        this.seq += 1
        this.pendingDelay = null
        return this.withHostHandoff(handed, this.snapshotsWithAiDelay(now), now)
      }
      if (s.awaitingLonerAck) {
        this.bundle = { gameId: 'euchre', state: ackLonerChoice(s) }
        this.seq += 1
        this.pendingDelay = null
        return this.withHostHandoff(handed, this.snapshotsWithAiDelay(now), now)
      }
      if (s.phase === 'trick_reveal') {
        this.bundle = { gameId: 'euchre', state: advanceEuchreTrick(s) }
        this.seq += 1
        this.pendingDelay = null
        return this.withHostHandoff(handed, this.snapshotsWithAiDelay(now), now)
      }
      if (s.phase === 'hand_result' && !s.matchComplete) {
        this.bundle = { gameId: 'euchre', state: nextEuchreHand(s) }
        this.seatWaiters()
        this.seq += 1
        this.pendingDelay = null
        return this.withHostHandoff(handed, this.snapshotsWithAiDelay(now), now)
      }
    }

    const settled = this.settleAllAiHeartsPass(now)
    if (settled) return this.withHostHandoff(handed, settled, now)

    const clockOut = this.takeClockPlay(now)
    if (clockOut) return this.withHostHandoff(handed, clockOut, now)

    if (this.isTurnPaused()) {
      return this.withHostHandoff(handed, this.withWake({ to: [] }, now), now)
    }

    const turn = whoseTurn(this.bundle)
    if (turn == null || !isAiSeat(this.bundle, turn)) {
      this.pendingDelay = null
      return this.withHostHandoff(handed, this.withWake({ to: [] }, now), now)
    }
    this.bundle = runAi(this.bundle)
    this.seq += 1
    this.pendingDelay = null
    return this.withHostHandoff(handed, this.snapshotsWithAiDelay(now), now)
  }

  markDisconnected(playerId: string, now: number): Outbox {
    if (this.closed) return { to: [] }
    if (!this.tokens.has(playerId) && seatOf(this.lobby.chairs, playerId) == null) {
      return { to: [] }
    }
    this.disconnectedAt.set(playerId, now)
    this.setChairConnected(playerId, false)

    if (this.bundle == null) {
      return this.withWake(this.broadcastLobby(), now)
    }

    const remaining = this.remainingHumanIds()
    if (remaining.length === 0) {
      this.idleSince = now
      this.pendingDelay = null
      const seat = seatOf(this.lobby.chairs, playerId)
      const name = seat != null ? this.seatName(seat) : 'A player'
      const until = now + MATCH_GRACE_MS
      if (seat != null && !this.spectators.has(playerId)) {
        this.pausedSeat = seat
        this.pausedUntil = until
      }
      return this.withWake(
        {
          to: remaining.length
            ? []
            : this.connectedIds().map((id) => ({
                playerId: id,
                msg: {
                  type: 'paused' as const,
                  name,
                  until,
                  seat: seat ?? 0,
                },
              })),
        },
        now,
      )
    }

    const seat = seatOf(this.lobby.chairs, playerId)
    const until = now + MATCH_GRACE_MS
    if (seat != null && !this.spectators.has(playerId) && this.isHumanSeat(seat)) {
      if (this.pausedSeat == null) {
        this.pausedSeat = seat
        this.pausedUntil = until
        this.replaceVotes = {}
      }
    }

    return this.withWake({ to: this.presenceMessages() }, now)
  }

  /** @deprecated use markDisconnected */
  onDisconnect(playerId: string, now: number): Outbox {
    return this.markDisconnected(playerId, now)
  }

  private handleHello(
    playerId: string,
    msg: Extract<ClientMessage, { type: 'hello' }>,
    now: number,
  ): Outbox {
    if (!helloProtocolOk(msg.protocol)) {
      return this.err(playerId, 'update_required', 'Update available, tap to refresh.')
    }
    if (msg.token) {
      const owner = this.playerIdForToken(msg.token)
      if (owner) return this.helloKnown(owner, msg, now)
      if (this.bundle != null) {
        return this.err(playerId, 'unknown_token', 'Unknown token.')
      }
    }
    if (this.tokens.has(playerId)) {
      return this.helloKnown(playerId, msg, now)
    }
    if (this.bundle != null) {
      return this.helloLate(playerId, msg, now)
    }
    return this.helloNew(playerId, msg)
  }

  private helloNew(playerId: string, msg: Extract<ClientMessage, { type: 'hello' }>): Outbox {
    const result = reduceLobby(this.lobby, msg, playerId)
    this.lobby = result.state
    if (result.error) {
      return this.err(playerId, result.error.code, result.error.message)
    }
    const token = newPlayerToken()
    this.tokens.set(playerId, token)
    this.disconnectedAt.delete(playerId)
    const seat = seatOf(this.lobby.chairs, playerId)
    const joined: ServerMessage = { type: 'joined', token, playerId, seat }
    return {
      to: [{ playerId, msg: joined }, ...this.broadcastLobby().to],
    }
  }

  private helloLate(
    playerId: string,
    msg: Extract<ClientMessage, { type: 'hello' }>,
    now: number,
  ): Outbox {
    const token = newPlayerToken()
    this.tokens.set(playerId, token)
    this.disconnectedAt.delete(playerId)
    const name = cleanDisplayName(msg.name)
    const seat = lateJoinSeat(this.lobby.chairs, this.lobby.gameId)
    if (seat != null && this.lobby.chairs[seat] == null) {
      this.claimComputerSeat(playerId, name, seat)
      this.seq += 1
      const joined: ServerMessage = { type: 'joined', token, playerId, seat }
      const snaps = this.snapshotsWithAiDelay(now)
      return { ...snaps, to: [{ playerId, msg: joined }, ...this.broadcastLobby().to, ...snaps.to] }
    }
    this.waiters.set(playerId, name)
    this.syncWaiters()
    const joined: ServerMessage = { type: 'joined', token, playerId, seat: null }
    return this.withWake(
      { to: [{ playerId, msg: joined }, ...this.broadcastLobby().to] },
      now,
    )
  }

  private handleLateSit(
    playerId: string,
    msg: Extract<ClientMessage, { type: 'sit' }>,
    now: number,
  ): Outbox {
    if (!this.waiters.has(playerId) && seatOf(this.lobby.chairs, playerId) == null) {
      return this.err(playerId, 'not_in_lobby', 'Not waiting at this table.', this.seq)
    }
    if (seatOf(this.lobby.chairs, playerId) != null) {
      return this.err(playerId, 'illegal', 'You already have a seat.', this.seq)
    }
    const target = msg.seat
    if (this.lobby.chairs[target] != null) {
      return this.err(playerId, 'seat_taken', 'That chair is taken.', this.seq)
    }
    const name = this.waiters.get(playerId) ?? 'Player'
    this.claimComputerSeat(playerId, name, target)
    this.seq += 1
    const snaps = this.snapshotsWithAiDelay(now)
    return { ...snaps, to: [...this.broadcastLobby().to, ...snaps.to] }
  }

  private claimComputerSeat(playerId: string, name: string, seat: Seat): void {
    this.waiters.delete(playerId)
    const chairs = { ...this.lobby.chairs, [seat]: { playerId, name, connected: true, ready: true } }
    this.lobby = { ...this.lobby, chairs }
    this.syncWaiters()
    if (!this.bundle) return
    this.bundle = {
      ...this.bundle,
      state: patchIdentities(this.bundle.state, this.lobby, this.spectators),
    } as GameBundle
    if (this.bundle.gameId === 'hearts' && this.bundle.state.phase === 'passing') {
      const passSelections = { ...this.bundle.state.passSelections }
      delete passSelections[seat]
      const players = { ...this.bundle.state.players }
      players[seat] = { ...players[seat], selectedPass: [], isHuman: true }
      this.bundle = {
        gameId: 'hearts',
        state: { ...this.bundle.state, passSelections, players },
      }
    }
  }

  private seatWaiters(): void {
    if (this.waiters.size === 0) return
    for (const [playerId, name] of [...this.waiters.entries()]) {
      const seat = lateJoinSeat(this.lobby.chairs, this.lobby.gameId)
      if (seat == null || this.lobby.chairs[seat] != null) break
      this.claimComputerSeat(playerId, name, seat)
    }
  }

  private syncWaiters(): void {
    const waiters = [...this.waiters.entries()].map(([playerId, name]) => ({ playerId, name }))
    this.lobby = { ...this.lobby, waiters }
  }

  private handleHoldClock(
    playerId: string,
    msg: Extract<ClientMessage, { type: 'hold_clock' }>,
    now: number,
  ): Outbox {
    if (seatOf(this.lobby.chairs, playerId) == null) return { to: [] }
    if (msg.hold) {
      if (this.clockHolds.has(playerId)) return { to: [] }
      if (this.clockHolds.size === 0) this.clockHoldSince = now
      this.clockHolds.add(playerId)
    } else {
      if (!this.clockHolds.has(playerId)) return { to: [] }
      this.clockHolds.delete(playerId)
      if (this.clockHolds.size === 0 && this.clockHoldSince != null && this.turnWait) {
        this.turnWait = {
          ...this.turnWait,
          since: this.turnWait.since + (now - this.clockHoldSince),
        }
        this.clockHoldSince = null
      }
    }
    if (!this.bundle) return { to: [] }
    return this.withWake({ to: this.snapshotMessages() }, now)
  }

  private helloKnown(
    playerId: string,
    msg: Extract<ClientMessage, { type: 'hello' }>,
    now: number,
  ): Outbox {
    this.disconnectedAt.delete(playerId)
    this.setChairConnected(playerId, true)
    this.restoreHuman(playerId)
    const result = reduceLobby(this.lobby, msg, playerId)
    this.lobby = result.state
    const token = this.tokens.get(playerId) ?? newPlayerToken()
    this.tokens.set(playerId, token)
    const seat = seatOf(this.lobby.chairs, playerId)
    if (this.pausedSeat != null && seat === this.pausedSeat && !this.spectators.has(playerId)) {
      this.clearPause()
    }
    if (this.remainingHumanIds().length > 0) {
      this.idleSince = null
    }
    // Hello is a new connection; the client remounts seqRef at 0.
    this.lastClientSeq.delete(playerId)
    const joined: ServerMessage = { type: 'joined', token, playerId, seat }
    if (this.bundle != null && seat != null) {
      this.bundle = {
        ...this.bundle,
        state: patchIdentities(this.bundle.state, this.lobby, this.spectators),
      } as GameBundle
      const snaps = this.snapshotsWithAiDelay(now)
      // Snapshots omit chair presence. Peers need the lobby so Away clears.
      return {
        ...snaps,
        to: [{ playerId, msg: joined }, ...this.broadcastLobby().to, ...snaps.to],
      }
    }
    return this.withWake(
      { to: [{ playerId, msg: joined }, ...this.broadcastLobby().to] },
      now,
    )
  }

  private handleStart(
    playerId: string,
    msg: Extract<ClientMessage, { type: 'start' }>,
    now: number,
  ): Outbox {
    if (this.bundle != null) {
      return this.err(playerId, 'cannot_start', 'Already started.', this.seq)
    }
    if (!canStart(this.lobby, playerId)) {
      return this.err(playerId, 'cannot_start', 'Cannot start yet.')
    }
    const result = reduceLobby(this.lobby, msg, playerId)
    this.lobby = result.state
    if (result.error) {
      return this.err(playerId, result.error.code, result.error.message)
    }
    this.bundle = startBundle(this.lobby, this.spectators)
    this.seq += 1
    return this.snapshotsWithAiDelay(now)
  }

  private handleGameAction(
    playerId: string,
    msg: Extract<ClientMessage, { type: 'game_action' }>,
    now: number,
  ): Outbox {
    if (!this.bundle) {
      return this.err(playerId, 'not_in_match', 'Not in a match.')
    }
    const seat = seatOf(this.lobby.chairs, playerId)
    if (seat == null) {
      return this.err(playerId, 'not_in_match', 'Not seated in this match.', this.seq)
    }
    if (this.spectators.has(playerId) || !this.isHumanSeat(seat)) {
      return this.err(playerId, 'not_in_match', 'You are spectating this match.', this.seq)
    }
    const last = this.lastClientSeq.get(playerId)
    if (last != null && msg.clientSeq <= last) {
      return {
        to: [
          {
            playerId,
            msg: {
              type: 'snapshot',
              view: projectForSeat(this.bundle, seat),
              seq: this.seq,
              ...(this.currentPaused() ? { paused: this.currentPaused()! } : {}),
            },
          },
        ],
      }
    }
    const applied = applyGameAction(this.bundle, msg.action, seat)
    if (!applied.ok) {
      return {
        to: [
          {
            playerId,
            msg: {
              type: 'error',
              code: applied.code,
              message: applied.message,
              seq: this.seq,
            },
          },
          {
            playerId,
            msg: {
              type: 'snapshot',
              view: projectForSeat(this.bundle, seat),
              seq: this.seq,
              ...(this.currentPaused() ? { paused: this.currentPaused()! } : {}),
            },
          },
        ],
      }
    }
    this.lastClientSeq.set(playerId, msg.clientSeq)
    this.bundle = applied.bundle
    this.seq += 1
    return this.snapshotsWithAiDelay(now)
  }

  private handleSetName(
    playerId: string,
    msg: Extract<ClientMessage, { type: 'set_name' }>,
    now: number,
  ): Outbox {
    const result = reduceLobby(this.lobby, msg, playerId)
    if (result.error) {
      return this.err(playerId, result.error.code, result.error.message, this.seq)
    }
    this.lobby = this.bundle != null ? { ...result.state, phase: this.lobby.phase } : result.state
    if (this.bundle != null) {
      this.bundle = {
        ...this.bundle,
        state: patchIdentities(this.bundle.state, this.lobby, this.spectators),
      } as GameBundle
      this.seq += 1
      return this.snapshotsWithAiDelay(now)
    }
    return this.broadcastLobby()
  }

  private handleLobbyAction(playerId: string, msg: ClientMessage): Outbox {
    if (this.bundle != null) {
      if (msg.type === 'sit') return this.handleLateSit(playerId, msg, Date.now())
      return this.err(playerId, 'not_in_lobby', 'Match already started.', this.seq)
    }
    const result = reduceLobby(this.lobby, msg, playerId)
    this.lobby = result.state
    if (result.error) {
      return this.err(playerId, result.error.code, result.error.message)
    }
    return this.broadcastLobby()
  }

  private snapshotsWithAiDelay(now: number): Outbox {
    this.noteTurnWait(now)
    const to = this.snapshotMessages()
    const delay = this.nextDelay()
    if (delay) {
      this.pendingDelay = { kind: delay.kind, fireAt: now + delay.ms, seat: delay.seat }
    } else {
      this.pendingDelay = null
    }
    return this.withWake({ to, ...(delay ? { delayMs: delay } : {}) }, now)
  }

  private snapshotMessages(): { playerId: string; msg: ServerMessage }[] {
    if (!this.bundle) return []
    const note = this.clockNote ?? undefined
    this.clockNote = null
    const to: { playerId: string; msg: ServerMessage }[] = []
    for (const id of this.connectedIds()) {
      const seat = seatOf(this.lobby.chairs, id)
      if (seat == null) continue
      to.push(this.snapshotEntry(id, seat, note))
    }
    return to
  }

  private snapshotEntry(
    playerId: string,
    seat: Seat,
    note?: string,
  ): { playerId: string; msg: ServerMessage } {
    const paused = this.currentPaused()
    const turnUntil = this.turnClockDeadline()
    return {
      playerId,
      msg: {
        type: 'snapshot',
        view: projectForSeat(this.bundle!, seat),
        seq: this.seq,
        ...(paused ? { paused } : {}),
        ...(note ? { note } : {}),
        ...(turnUntil != null ? { turnUntil } : {}),
      },
    }
  }

  private nextDelay(): Outbox['delayMs'] | undefined {
    if (!this.bundle) return undefined
    if (this.bundle.gameId === 'spades') {
      if (this.bundle.state.phase === 'trick_reveal') {
        return { kind: 'recap', ms: MP_TRICK_REVEAL_MS }
      }
      if (this.bundle.state.phase === 'hand_result' && !this.bundle.state.matchComplete) {
        return { kind: 'recap', ms: MP_HAND_RECAP_MS }
      }
    }
    if (this.bundle.gameId === 'hearts') {
      if (this.bundle.state.phase === 'trick_reveal') {
        return { kind: 'recap', ms: MP_TRICK_REVEAL_MS }
      }
      if (this.bundle.state.phase === 'hand_result' && !this.bundle.state.matchComplete) {
        return { kind: 'recap', ms: MP_HAND_RECAP_MS }
      }
    }
    if (this.bundle.gameId === 'euchre') {
      const s = this.bundle.state
      if (s.awaitingTrumpAck || s.awaitingDiscardAck || s.awaitingLonerAck) {
        return { kind: 'recap', ms: MP_BID_ACK_MS }
      }
      if (s.phase === 'trick_reveal') {
        return { kind: 'recap', ms: MP_TRICK_REVEAL_MS }
      }
      if (s.phase === 'hand_result' && !s.matchComplete) {
        return { kind: 'recap', ms: MP_HAND_RECAP_MS }
      }
    }
    if (this.isTurnPaused()) return undefined
    const turn = whoseTurn(this.bundle)
    if (turn == null || !isAiSeat(this.bundle, turn)) return undefined
    return { kind: 'ai', ms: MP_AI_DELAY_MS, seat: turn }
  }

  private broadcastLobby(): Outbox {
    this.syncWaiters()
    const lobbyMsg: ServerMessage = { type: 'lobby', lobby: this.lobby }
    return {
      to: this.connectedIds().map((playerId) => ({ playerId, msg: lobbyMsg })),
    }
  }

  private connectedIds(): string[] {
    const ids: string[] = []
    for (const id of this.tokens.keys()) {
      if (!this.disconnectedAt.has(id)) ids.push(id)
    }
    return ids
  }

  private setChairConnected(playerId: string, connected: boolean): void {
    const seat = seatOf(this.lobby.chairs, playerId)
    if (seat == null) return
    const occ = this.lobby.chairs[seat]
    if (!occ) return
    this.lobby = {
      ...this.lobby,
      chairs: { ...this.lobby.chairs, [seat]: { ...occ, connected } },
    }
  }

  private handleVoteReplace(
    playerId: string,
    msg: Extract<ClientMessage, { type: 'vote_replace_ai' }>,
    now: number,
  ): Outbox {
    if (!this.bundle) {
      return this.err(playerId, 'not_in_match', 'Not in a match.')
    }
    const target = this.replaceableSeat(now)
    if (target == null) {
      return this.err(playerId, 'illegal', 'Replace is not available yet.')
    }
    if (this.disconnectedAt.has(playerId) || this.spectators.has(playerId)) {
      return this.err(playerId, 'illegal', 'Only remaining players can vote.')
    }
    const voterSeat = seatOf(this.lobby.chairs, playerId)
    if (voterSeat == null || !this.isHumanSeat(voterSeat) || voterSeat === target) {
      return this.err(playerId, 'illegal', 'Only remaining players can vote.')
    }
    this.replaceSeat = target
    if (msg.approve) this.replaceVotes[playerId] = true
    else delete this.replaceVotes[playerId]

    const remaining = this.remainingHumanIds().filter((id) => {
      const s = seatOf(this.lobby.chairs, id)
      return s != null && s !== target
    })
    if (remaining.length > 0 && remaining.every((id) => this.replaceVotes[id] === true)) {
      const beforeHost = this.lobby.hostId
      this.applyReplace(target)
      this.seq += 1
      return this.withHostNotice(beforeHost, this.snapshotsWithAiDelay(now))
    }
    return this.withWake({ to: this.replaceAvailableMessages() }, now)
  }

  private handleRematch(playerId: string, now: number): Outbox {
    if (!this.bundle) {
      return this.err(playerId, 'not_in_match', 'Not in a match.')
    }
    if (playerId !== this.lobby.hostId) {
      return this.err(playerId, 'illegal', 'Only the host can rematch.')
    }
    if (!matchIsOver(this.bundle)) {
      return this.err(playerId, 'illegal', 'Rematch is only available after the match ends.')
    }
    this.bundle = startBundle(this.lobby, this.spectators)
    this.seatWaiters()
    this.seq += 1
    this.lastClientSeq.clear()
    this.clearPause()
    this.clockHolds.clear()
    this.clockHoldSince = null
    this.lobby = { ...this.lobby, phase: 'starting', fillAiVotes: {}, pendingSwap: null }
    return this.snapshotsWithAiDelay(now)
  }

  /** The next host has to hear about it, or their phone still waits on the old one. */
  private withHostNotice(beforeHost: string, out: Outbox): Outbox {
    if (this.lobby.hostId === beforeHost) return out
    return { ...out, to: [...out.to, ...this.broadcastLobby().to] }
  }

  private passHost(leavingId: string): void {
    if (this.lobby.hostId !== leavingId) return
    const next = this.nextHostId(leavingId, true) ?? this.nextHostId(leavingId, false)
    if (next) this.lobby = { ...this.lobby, hostId: next }
  }

  private nextHostId(leavingId: string, connectedOnly: boolean): string | null {
    for (const seat of SEATS) {
      const occ = this.lobby.chairs[seat]
      if (!occ || occ.playerId === leavingId) continue
      if (this.spectators.has(occ.playerId)) continue
      if (this.bundle && !this.isHumanSeat(seat)) continue
      if (connectedOnly && this.disconnectedAt.has(occ.playerId)) continue
      return occ.playerId
    }
    return null
  }

  private maybeHandoffHost(now: number): boolean {
    const hostId = this.lobby.hostId
    const at = this.disconnectedAt.get(hostId)
    if (at == null || now < at + HOST_HANDOFF_MS) return false
    const before = this.lobby.hostId
    this.passHost(hostId)
    return this.lobby.hostId !== before
  }

  private withHostHandoff(handed: boolean, out: Outbox, now: number): Outbox {
    if (!handed) return out
    return this.withWake({ ...out, to: [...this.broadcastLobby().to, ...out.to] }, now)
  }

  private restoreHuman(playerId: string): void {
    if (!this.spectators.has(playerId) || !this.bundle) return
    const seat = seatOf(this.lobby.chairs, playerId)
    if (seat == null) return
    this.spectators.delete(playerId)
    const players = { ...this.bundle.state.players }
    players[seat] = { ...players[seat], isHuman: true }
    this.bundle = { ...this.bundle, state: { ...this.bundle.state, players } } as GameBundle
  }

  private applyReplace(seat: Seat): void {
    if (!this.bundle) return
    const occ = this.lobby.chairs[seat]
    if (occ) this.passHost(occ.playerId)
    if (occ) {
      this.spectators.add(occ.playerId)
      this.disconnectedAt.delete(occ.playerId)
    }
    const players = { ...this.bundle.state.players }
    players[seat] = { ...players[seat], isHuman: false }
    this.bundle = { ...this.bundle, state: { ...this.bundle.state, players } } as GameBundle
    if (this.bundle.gameId === 'hearts') {
      this.bundle = {
        gameId: 'hearts',
        state: fillAiPassSelections(this.bundle.state),
      }
    }
    this.clearPause()
    if (this.remainingHumanIds().length === 0) {
      this.idleSince = this.idleSince ?? Date.now()
      this.pendingDelay = null
    }
  }

  private tickLobbyDisconnects(now: number): Outbox {
    let changed = false
    for (const [playerId, at] of [...this.disconnectedAt.entries()]) {
      if (now < at + LOBBY_GRACE_MS) continue
      const result = reduceLobby(this.lobby, { type: 'stand' }, playerId)
      this.lobby = result.state
      this.disconnectedAt.delete(playerId)
      changed = true
    }
    if (!changed) return this.withWake({ to: [] }, now)
    return this.withWake(this.broadcastLobby(), now)
  }

  private wantsBotForAwaySeat(): boolean {
    return (this.lobby.awaySeat ?? 'bot') !== 'ask'
  }

  private tickMatchReplace(now: number): Outbox | null {
    const target = this.replaceableSeat(now)
    if (target == null) return null
    if (this.wantsBotForAwaySeat()) {
      if (!this.isHumanSeat(target)) return null
      const beforeHost = this.lobby.hostId
      this.applyReplace(target)
      this.seq += 1
      return this.withHostNotice(beforeHost, this.snapshotsWithAiDelay(now))
    }
    if (this.replaceSeat != null) return null
    this.replaceSeat = target
    this.replaceVotes = {}
    return { to: this.replaceAvailableMessages() }
  }

  private replaceableSeat(now: number): Seat | null {
    if (!this.bundle) return null
    if (this.replaceSeat != null) {
      const occ = this.lobby.chairs[this.replaceSeat]
      if (
        occ &&
        this.disconnectedAt.has(occ.playerId) &&
        this.isHumanSeat(this.replaceSeat)
      ) {
        return this.replaceSeat
      }
    }
    for (const seat of SEATS) {
      const occ = this.lobby.chairs[seat]
      if (!occ || this.spectators.has(occ.playerId) || !this.isHumanSeat(seat)) continue
      const at = this.disconnectedAt.get(occ.playerId)
      if (at != null && now >= at + MATCH_GRACE_MS) return seat
    }
    return null
  }

  private remainingHumanIds(): string[] {
    const ids: string[] = []
    for (const seat of SEATS) {
      const occ = this.lobby.chairs[seat]
      if (!occ || this.spectators.has(occ.playerId)) continue
      if (this.bundle && !this.isHumanSeat(seat)) continue
      if (this.disconnectedAt.has(occ.playerId)) continue
      ids.push(occ.playerId)
    }
    return ids
  }

  private isHumanSeat(seat: Seat): boolean {
    return this.bundle != null && this.bundle.state.players[seat].isHuman
  }

  private isDisconnectedHuman(seat: Seat): boolean {
    const occ = this.lobby.chairs[seat]
    if (!occ || this.spectators.has(occ.playerId)) return false
    return this.disconnectedAt.has(occ.playerId) && this.isHumanSeat(seat)
  }

  private isTurnPaused(): boolean {
    if (!this.bundle) return false
    const turn = whoseTurn(this.bundle)
    if (turn == null) return false
    return this.isDisconnectedHuman(turn)
  }

  private currentPaused(): PausedInfo | null {
    if (!this.bundle) return null
    if (this.pausedSeat != null && this.pausedUntil != null) {
      const occ = this.lobby.chairs[this.pausedSeat]
      if (occ && this.disconnectedAt.has(occ.playerId) && this.isHumanSeat(this.pausedSeat)) {
        return { name: occ.name, until: this.pausedUntil, seat: this.pausedSeat }
      }
    }
    for (const seat of SEATS) {
      const occ = this.lobby.chairs[seat]
      if (!occ || this.spectators.has(occ.playerId) || !this.isHumanSeat(seat)) continue
      const at = this.disconnectedAt.get(occ.playerId)
      if (at == null) continue
      return { name: occ.name, until: at + MATCH_GRACE_MS, seat }
    }
    return null
  }

  private presenceMessages(): { playerId: string; msg: ServerMessage }[] {
    const ids = this.connectedIds()
    const lobby = ids.map((playerId) => ({
      playerId,
      msg: { type: 'lobby' as const, lobby: this.lobby },
    }))
    const paused = this.currentPaused()
    if (!paused) return lobby
    const msg: ServerMessage = {
      type: 'paused',
      name: paused.name,
      until: paused.until,
      seat: paused.seat,
    }
    return [...lobby, ...ids.map((playerId) => ({ playerId, msg }))]
  }

  private replaceAvailableMessages(): { playerId: string; msg: ServerMessage }[] {
    const seat = this.replaceSeat
    if (seat == null) return []
    const name = this.seatName(seat)
    const msg: ServerMessage = { type: 'replace_available', seat, name }
    return this.connectedIds().map((playerId) => ({ playerId, msg }))
  }

  private seatName(seat: Seat): string {
    return this.lobby.chairs[seat]?.name ?? this.bundle?.state.players[seat].name ?? 'A player'
  }

  private clearPause(): void {
    this.pausedSeat = null
    this.pausedUntil = null
    this.replaceVotes = {}
    this.replaceSeat = null
  }

  private handleTurnClock(
    playerId: string,
    msg: Extract<ClientMessage, { type: 'set_turn_clock' }>,
    now: number,
  ): Outbox {
    const result = reduceLobby(this.lobby, msg, playerId)
    if (result.error) {
      return this.err(playerId, result.error.code, result.error.message)
    }
    this.lobby = { ...result.state, phase: this.lobby.phase }
    if (this.bundle) return this.withWake(this.broadcastLobby(), now)
    return this.broadcastLobby()
  }

  private settleAllAiHeartsPass(now: number): Outbox | null {
    if (!this.bundle || this.bundle.gameId !== 'hearts') return null
    if (this.bundle.state.phase !== 'passing') return null
    if (SEATS.some((seat) => this.bundle!.state.players[seat].isHuman)) return null
    const next = completeAllAiPass(this.bundle.state)
    if (next.phase === 'passing') return null
    this.bundle = { gameId: 'hearts', state: next }
    this.seq += 1
    this.pendingDelay = null
    return this.snapshotsWithAiDelay(now)
  }

  private humanWait(): { key: string; seat: Seat } | null {
    if (!this.bundle || matchIsOver(this.bundle)) return null
    const bundle = this.bundle
    if (bundle.gameId === 'euchre') {
      const euchre = bundle.state
      if (euchre.awaitingTrumpAck || euchre.awaitingDiscardAck || euchre.awaitingLonerAck) return null
    }
    const phase = bundle.state.phase
    if (phase === 'trick_reveal' || phase === 'hand_result' || phase === 'game_over') return null
    if (bundle.gameId === 'hearts' && phase === 'passing' && bundle.state.passDirection !== 'hold') {
      const need = bundle.state.rules.passCount
      const seat = SEATS.find(
        (s) => bundle.state.players[s].isHuman && (bundle.state.passSelections[s]?.length ?? 0) !== need,
      )
      if (seat == null) return null
      return { key: `hearts:pass:${bundle.state.handNumber}:${seat}`, seat }
    }
    if (bundle.gameId === 'hearts' && phase === 'receiving') {
      const seat = SEATS.find(
        (s) => bundle.state.players[s].isHuman && (bundle.state.pendingReceives[s]?.length ?? 0) > 0,
      )
      if (seat == null) return null
      return { key: `hearts:recv:${bundle.state.handNumber}:${seat}`, seat }
    }
    const seat = bundle.state.whoseTurn
    if (seat == null || !bundle.state.players[seat].isHuman) return null
    if (phase !== 'playing' && phase !== 'bidding' && phase !== 'discard' && phase !== 'loner_choice') {
      return null
    }
    return {
      key: `${bundle.gameId}:${phase}:${bundle.state.handNumber}:${seat}:${bundle.state.currentTrick.length}`,
      seat,
    }
  }

  private noteTurnWait(now: number): void {
    if (turnClockMs(this.lobby.turnClock) == null) {
      this.turnWait = null
      return
    }
    const waiting = this.humanWait()
    if (!waiting) {
      this.turnWait = null
      return
    }
    if (!this.turnWait || this.turnWait.key !== waiting.key) {
      this.turnWait = { key: waiting.key, since: now }
    }
  }

  private turnClockDeadline(): number | null {
    const limit = turnClockMs(this.lobby.turnClock)
    if (limit == null || !this.turnWait) return null
    if (this.clockHoldSince != null) {
      const remaining = Math.max(0, this.turnWait.since + limit - this.clockHoldSince)
      return Date.now() + remaining
    }
    return this.turnWait.since + limit
  }

  private takeClockPlay(now: number): Outbox | null {
    if (this.clockHolds.size > 0) return null
    const waiting = this.humanWait()
    const limit = turnClockMs(this.lobby.turnClock)
    if (!waiting || limit == null || !this.turnWait || this.turnWait.key !== waiting.key) return null
    if (now < this.turnWait.since + limit) return null
    if (!this.playClockMove(waiting.seat)) {
      this.turnWait = { key: waiting.key, since: now }
      return this.withWake({ to: [] }, now)
    }
    this.clockNote = `Computer took ${this.seatName(waiting.seat)}'s turn`
    this.turnWait = null
    this.pendingDelay = null
    this.seq += 1
    return this.snapshotsWithAiDelay(now)
  }

  private playClockMove(seat: Seat): boolean {
    if (!this.bundle) return false
    const before = bundleMotion(this.bundle)
    if (this.bundle.gameId === 'hearts' && this.bundle.state.phase === 'passing') {
      const need = this.bundle.state.rules.passCount
      const player = this.bundle.state.players[seat]
      const picks = choosePassCards(player.hand, player.difficulty, need)
      const players = {
        ...this.bundle.state.players,
        [seat]: { ...player, selectedPass: picks },
      }
      this.bundle = {
        gameId: 'hearts',
        state: confirmPassForSeat({ ...this.bundle.state, players }, seat),
      }
    } else if (this.bundle.gameId === 'hearts' && this.bundle.state.phase === 'receiving') {
      this.bundle = {
        gameId: 'hearts',
        state: acceptReceivedForSeat(this.bundle.state, seat),
      }
    } else if (this.bundle.gameId === 'hearts') {
      this.bundle = { gameId: 'hearts', state: runHeartsAuto(this.bundle.state) }
    } else {
      this.withHumanFlag(seat, false)
      try {
        this.bundle = runAi(this.bundle)
      } finally {
        this.withHumanFlag(seat, true)
      }
    }
    return bundleMotion(this.bundle) !== before
  }

  private withHumanFlag(seat: Seat, isHuman: boolean): void {
    if (!this.bundle) return
    const players = { ...this.bundle.state.players }
    players[seat] = { ...players[seat], isHuman }
    this.bundle = { ...this.bundle, state: { ...this.bundle.state, players } } as GameBundle
  }

  private nextWakeAt(now: number): number | null {
    if (this.idleSince != null) return this.idleSince + IDLE_CLOSE_MS
    let soonest: number | null = this.pendingDelay?.fireAt ?? null
    const clockAt = this.turnClockDeadline()
    if (clockAt != null && (soonest == null || clockAt < soonest)) soonest = clockAt
    const grace = this.bundle ? MATCH_GRACE_MS : LOBBY_GRACE_MS
    for (const [playerId, at] of this.disconnectedAt) {
      if (this.spectators.has(playerId)) continue
      const fireAt = at + grace
      if (fireAt <= now) continue
      if (soonest == null || fireAt < soonest) soonest = fireAt
    }
    const hostAt = this.disconnectedAt.get(this.lobby.hostId)
    if (hostAt != null) {
      const handoffAt = hostAt + HOST_HANDOFF_MS
      if (handoffAt > now && (soonest == null || handoffAt < soonest)) soonest = handoffAt
    }
    return soonest
  }

  private withWake(out: Outbox, now: number): Outbox {
    this.noteTurnWait(now)
    const wakeAt = this.nextWakeAt(now)
    if (wakeAt == null) return out
    const ms = Math.max(MIN_ALARM_MS, wakeAt - now)
    const clockAt = this.turnClockDeadline()
    const kind: DelayKind = this.bundle
      ? this.idleSince != null
        ? 'match_disconnect'
        : this.pendingDelay?.kind === 'ai' || this.pendingDelay?.kind === 'recap'
          ? this.pendingDelay.kind
          : clockAt != null && clockAt <= wakeAt
            ? 'turn_clock'
            : 'match_disconnect'
      : 'lobby_disconnect'
    return { ...out, delayMs: { kind, ms, seat: this.pausedSeat ?? this.pendingDelay?.seat } }
  }

  private err(playerId: string, code: ErrorCode, message: string, seq?: number): Outbox {
    return {
      to: [{ playerId, msg: { type: 'error', code, message, ...(seq != null ? { seq } : {}) } }],
    }
  }
}
