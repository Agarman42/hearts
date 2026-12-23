import type { Seat } from '../core/types'
import { SEATS } from '../core/types'
import type { GameId } from '../games/registry'
import type {
  ClientMessage,
  ErrorCode,
  LobbyOccupant,
  LobbyState,
  RoomRulesSnapshot,
  TurnClockSetting,
} from './protocol'
import { firstEmptyJoinerSeat, partnerSeat, preferredOpponentSeat } from './seats'
import { defaultRoomRules } from './roomRules'
import { emptyFillNames, uniqueSeatName } from './identity'
import { cleanDisplayName } from '../displayName'
import { normalizeSeatName } from '../prefs'

export type LobbyReduceResult = {
  state: LobbyState
  error?: { code: ErrorCode; message: string }
}

function emptyChairs(): Record<Seat, LobbyOccupant | null> {
  return { 0: null, 1: null, 2: null, 3: null }
}

function seatOf(chairs: Record<Seat, LobbyOccupant | null>, playerId: string): Seat | null {
  for (const s of SEATS) {
    if (chairs[s]?.playerId === playerId) return s
  }
  return null
}

function occupiedSeats(chairs: Record<Seat, LobbyOccupant | null>): Set<Seat> {
  const set = new Set<Seat>()
  for (const s of SEATS) {
    if (chairs[s] != null) set.add(s)
  }
  return set
}

function seatedHumans(chairs: Record<Seat, LobbyOccupant | null>): LobbyOccupant[] {
  const out: LobbyOccupant[] = []
  for (const s of SEATS) {
    const o = chairs[s]
    if (o) out.push(o)
  }
  return out
}

function clearVotesAndSwap(_state: LobbyState): Pick<LobbyState, 'fillAiVotes' | 'pendingSwap'> {
  return { fillAiVotes: {}, pendingSwap: null }
}

function hostAfterVacate(
  state: LobbyState,
  playerId: string,
  chairs: LobbyState['chairs'],
): string {
  if (state.hostId !== playerId) return state.hostId
  for (const seat of SEATS) {
    const occ = chairs[seat]
    if (occ) return occ.playerId
  }
  return state.hostId
}

function movePlayer(
  chairs: Record<Seat, LobbyOccupant | null>,
  playerId: string,
  toSeat: Seat,
  occupant: LobbyOccupant,
): Record<Seat, LobbyOccupant | null> {
  const next = { ...chairs }
  for (const s of SEATS) {
    if (next[s]?.playerId === playerId) next[s] = null
  }
  next[toSeat] = occupant
  return next
}

function withoutFill(
  fillNames: Partial<Record<Seat, string>> | undefined,
  seat: Seat,
): Partial<Record<Seat, string>> {
  const next = { ...(fillNames ?? {}) }
  delete next[seat]
  return next
}

export function normalizeTurnClock(value: unknown): TurnClockSetting {
  if (value === 30 || value === 60 || value === 'off') return value
  return 60
}

export function createLobby(opts: {
  code: string
  gameId: GameId
  hostId: string
  hostName: string
  aiDifficulty?: 'easy' | 'medium' | 'hard'
  rules?: RoomRulesSnapshot
  awaySeat?: 'ask' | 'bot'
  turnClock?: TurnClockSetting
}): LobbyState {
  const chairs = emptyChairs()
  chairs[0] = { playerId: opts.hostId, name: cleanDisplayName(opts.hostName), connected: true }
  return {
    code: opts.code,
    gameId: opts.gameId,
    hostId: opts.hostId,
    phase: 'lobby',
    chairs,
    fillAiVotes: {},
    pendingSwap: null,
    fillNames: emptyFillNames(),
    aiDifficulty: opts.aiDifficulty ?? 'medium',
    rules: opts.rules ?? defaultRoomRules(opts.gameId),
    awaySeat: opts.awaySeat ?? 'bot',
    turnClock: normalizeTurnClock(opts.turnClock),
  }
}

function takenSeatNames(state: LobbyState, exceptSeat?: Seat): string[] {
  const names: string[] = []
  for (const seat of SEATS) {
    if (seat === exceptSeat) continue
    const occ = state.chairs[seat]
    if (occ?.name) names.push(occ.name)
    else if (state.fillNames?.[seat]) names.push(state.fillNames[seat]!)
  }
  return names
}

function seatedName(desired: string, state: LobbyState, exceptSeat?: Seat): string {
  return uniqueSeatName(cleanDisplayName(desired), takenSeatNames(state, exceptSeat))
}

/** Plain sentence for the lobby: who is here, who deals, and what open seats do. */
export function lobbyRosterLine(lobby: LobbyState, playerId?: string | null): string {
  const seated: string[] = []
  for (const seat of SEATS) {
    const occ = lobby.chairs[seat]
    if (!occ) continue
    const tags: string[] = []
    if (playerId != null && occ.playerId === playerId) tags.push('you')
    if (occ.playerId === lobby.hostId) tags.push('deals')
    if (!occ.connected) tags.push('away')
    seated.push(tags.length ? `${occ.name} (${tags.join(', ')})` : occ.name)
  }
  const open = SEATS.filter((seat) => lobby.chairs[seat] == null).length
  const here = seated.length ? `Here: ${seated.join(', ')}.` : 'Nobody is seated.'
  const openLine =
    open === 0
      ? ' Every seat is filled.'
      : open === 1
        ? ' One open seat plays as the computer.'
        : ` ${open} open seats play as the computer.`
  return here + openLine
}

export function canStart(lobby: LobbyState, playerId?: string): boolean {
  const empty = SEATS.some((s) => lobby.chairs[s] == null)
  if (!empty) return true
  const humans = seatedHumans(lobby.chairs)
  if (humans.length === 0) return false
  if (humans.every((h) => lobby.fillAiVotes[h.playerId] === true)) return true
  return (
    playerId != null &&
    playerId === lobby.hostId &&
    humans.some((h) => h.playerId === playerId)
  )
}

function lobbyLocked(state: LobbyState): boolean {
  return state.phase === 'starting'
}

function lockedError(state: LobbyState, code: ErrorCode, message: string): LobbyReduceResult {
  return { state, error: { code, message } }
}

export function reduceLobby(
  state: LobbyState,
  action: ClientMessage,
  playerId: string,
): LobbyReduceResult {
  if (action.type === 'game_action' || action.type === 'rematch' || action.type === 'vote_replace_ai') {
    return {
      state,
      error: { code: 'not_in_match', message: 'Not in a match.' },
    }
  }

  switch (action.type) {
    case 'hello': {
      const existing = seatOf(state.chairs, playerId)
      if (existing != null) {
        // Reconnect / rename still allowed after start
        const chairs = { ...state.chairs }
        const occ = chairs[existing]!
        chairs[existing] = {
          ...occ,
          name: seatedName(action.name, state, existing),
          connected: true,
        }
        return { state: { ...state, chairs } }
      }
      if (lobbyLocked(state)) {
        return lockedError(state, 'cannot_start', 'Lobby is locked after start.')
      }
      const seat = firstEmptyJoinerSeat(state.chairs, state.gameId)
      if (seat == null) {
        return {
          state,
          error: {
            code: 'room_full',
            message: 'This table is full. Start a new one, or wait for someone to leave.',
          },
        }
      }
      const chairs = movePlayer(state.chairs, playerId, seat, {
        playerId,
        name: seatedName(action.name, state),
        connected: true,
      })
      return {
        state: {
          ...state,
          chairs,
          fillNames: withoutFill(state.fillNames, seat),
          ...clearVotesAndSwap(state),
        },
      }
    }

    case 'sit': {
      if (lobbyLocked(state)) {
        return lockedError(state, 'not_in_lobby', 'Lobby is locked after start.')
      }
      const me = seatOf(state.chairs, playerId)
      if (me == null) {
        return { state, error: { code: 'not_in_lobby', message: 'Not seated in lobby.' } }
      }
      const target = action.seat
      const occupant = state.chairs[target]
      if (occupant != null && occupant.playerId !== playerId) {
        return { state, error: { code: 'seat_taken', message: 'Seat is taken.' } }
      }
      if (me === target) return { state }
      const chairs = movePlayer(state.chairs, playerId, target, {
        ...state.chairs[me]!,
        playerId,
      })
      return {
        state: {
          ...state,
          chairs,
          fillNames: withoutFill(state.fillNames, target),
          ...clearVotesAndSwap(state),
        },
      }
    }

    case 'set_name': {
      const trimmed = normalizeSeatName(action.name, '')
      if (!trimmed) return { state }
      const me = seatOf(state.chairs, playerId)
      if (me == null) {
        return { state, error: { code: 'not_in_lobby', message: 'Not seated in lobby.' } }
      }
      const target = action.seat
      const next = seatedName(trimmed, state, target)
      const occ = state.chairs[target]
      if (occ) {
        const canEdit = occ.playerId === playerId || playerId === state.hostId
        if (!canEdit) {
          return { state, error: { code: 'illegal', message: 'You can only rename your own seat.' } }
        }
        const chairs = { ...state.chairs, [target]: { ...occ, name: next } }
        return { state: { ...state, chairs } }
      }
      const fillNames = { ...(state.fillNames ?? {}), [target]: next }
      return { state: { ...state, fillNames } }
    }

    case 'stand': {
      if (lobbyLocked(state)) {
        return lockedError(state, 'not_in_lobby', 'Lobby is locked after start.')
      }
      const me = seatOf(state.chairs, playerId)
      if (me == null) return { state }
      const chairs = { ...state.chairs, [me]: null }
      return {
        state: {
          ...state,
          chairs,
          hostId: hostAfterVacate(state, playerId, chairs),
          ...clearVotesAndSwap(state),
        },
      }
    }

    case 'sit_relative': {
      if (lobbyLocked(state)) {
        return lockedError(state, 'not_in_lobby', 'Lobby is locked after start.')
      }
      const me = seatOf(state.chairs, playerId)
      if (me == null) {
        return { state, error: { code: 'not_in_lobby', message: 'Not seated in lobby.' } }
      }
      const occ = state.chairs[me]!
      if (action.relation === 'partner') {
        const target = partnerSeat(action.vsSeat)
        const at = state.chairs[target]
        if (at == null || at.playerId === playerId) {
          if (me === target) return { state }
          const chairs = movePlayer(state.chairs, playerId, target, occ)
          return {
            state: {
              ...state,
              chairs,
              fillNames: withoutFill(state.fillNames, target),
              ...clearVotesAndSwap(state),
            },
          }
        }
        // Occupied by another human — request swap
        return {
          state: {
            ...state,
            pendingSwap: { fromSeat: me, toSeat: target },
          },
        }
      }
      // opponent
      const occupied = occupiedSeats(state.chairs)
      // Prefer empty seats; treat own seat as free for preference
      const occupiedForPref = new Set(occupied)
      occupiedForPref.delete(me)
      const pref = preferredOpponentSeat(action.vsSeat, occupiedForPref)
      if (pref != null) {
        if (me === pref) return { state }
        const chairs = movePlayer(state.chairs, playerId, pref, occ)
        return {
          state: {
            ...state,
            chairs,
            fillNames: withoutFill(state.fillNames, pref),
            ...clearVotesAndSwap(state),
          },
        }
      }
      const clockwise = ((action.vsSeat + 1) % 4) as Seat
      return {
        state: {
          ...state,
          pendingSwap: { fromSeat: me, toSeat: clockwise },
        },
      }
    }

    case 'swap_request': {
      if (lobbyLocked(state)) {
        return lockedError(state, 'not_in_lobby', 'Lobby is locked after start.')
      }
      const me = seatOf(state.chairs, playerId)
      if (me == null) {
        return { state, error: { code: 'not_in_lobby', message: 'Not seated in lobby.' } }
      }
      const target = action.withSeat
      if (state.chairs[target] == null) {
        return { state, error: { code: 'illegal', message: 'Target seat is empty.' } }
      }
      if (target === me) return { state }
      return {
        state: {
          ...state,
          pendingSwap: { fromSeat: me, toSeat: target },
        },
      }
    }

    case 'swap_respond': {
      if (lobbyLocked(state)) {
        return lockedError(state, 'not_in_lobby', 'Lobby is locked after start.')
      }
      const pending = state.pendingSwap
      if (pending == null) return { state }
      const me = seatOf(state.chairs, playerId)
      if (me == null || me !== pending.toSeat) {
        return { state, error: { code: 'illegal', message: 'Not the swap target.' } }
      }
      if (!action.accept) {
        return { state: { ...state, pendingSwap: null } }
      }
      const a = state.chairs[pending.fromSeat]
      const b = state.chairs[pending.toSeat]
      if (a == null || b == null) {
        return { state: { ...state, pendingSwap: null } }
      }
      const chairs = { ...state.chairs }
      chairs[pending.fromSeat] = b
      chairs[pending.toSeat] = a
      const fillNames = withoutFill(withoutFill(state.fillNames, pending.fromSeat), pending.toSeat)
      return {
        state: {
          ...state,
          chairs,
          fillNames,
          ...clearVotesAndSwap(state),
        },
      }
    }

    case 'set_ready': {
      if (lobbyLocked(state)) {
        return lockedError(state, 'not_in_lobby', 'Lobby is locked after start.')
      }
      const me = seatOf(state.chairs, playerId)
      if (me == null) {
        return { state, error: { code: 'not_in_lobby', message: 'Not seated in lobby.' } }
      }
      const occ = state.chairs[me]!
      const chairs = {
        ...state.chairs,
        [me]: { ...occ, ready: action.ready === true },
      }
      return { state: { ...state, chairs } }
    }

    case 'vote_fill_ai': {
      if (lobbyLocked(state)) {
        return lockedError(state, 'not_in_lobby', 'Lobby is locked after start.')
      }
      const me = seatOf(state.chairs, playerId)
      if (me == null) {
        return { state, error: { code: 'not_in_lobby', message: 'Not seated in lobby.' } }
      }
      const fillAiVotes = { ...state.fillAiVotes }
      if (action.approve) {
        fillAiVotes[playerId] = true
      } else {
        delete fillAiVotes[playerId]
      }
      return { state: { ...state, fillAiVotes } }
    }

    case 'set_turn_clock': {
      if (playerId !== state.hostId) {
        return { state, error: { code: 'illegal', message: 'Only the host can set the turn limit.' } }
      }
      const turnClock = normalizeTurnClock(action.turnClock)
      if (action.turnClock !== turnClock) {
        return {
          state,
          error: { code: 'illegal', message: 'Turn limit must be 30 seconds, 60 seconds, or off.' },
        }
      }
      return { state: { ...state, turnClock } }
    }

    case 'start': {
      if (lobbyLocked(state)) {
        return lockedError(state, 'cannot_start', 'Already starting.')
      }
      if (!canStart(state, playerId)) {
        return {
          state,
          error: { code: 'cannot_start', message: 'Cannot start yet.' },
        }
      }
      return { state: { ...state, phase: 'starting' } }
    }

    case 'leave': {
      const me = seatOf(state.chairs, playerId)
      if (me == null) return { state }
      const chairs = { ...state.chairs, [me]: null }
      return {
        state: {
          ...state,
          chairs,
          hostId: hostAfterVacate(state, playerId, chairs),
          ...clearVotesAndSwap(state),
        },
      }
    }

    default:
      return {
        state,
        error: { code: 'unknown_action', message: 'Unknown lobby action.' },
      }
  }
}
