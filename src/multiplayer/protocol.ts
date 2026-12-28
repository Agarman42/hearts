import type { Seat } from '../core/types'
import type { Suit } from '../core/types'
import type { GameId } from '../games/registry'
import type { HeartsPlayerState, HeartsState } from '../games/hearts/engine'
import type { SpadesPlayerState, SpadesState } from '../games/spades/engine'
import type { EuchrePlayerState, EuchreState } from '../games/euchre/engine'
import type { HeartsRulesConfig } from '../games/hearts/types'
import type { SpadesRulesConfig } from '../games/spades/types'
import type { EuchreRulesConfig } from '../games/euchre/types'

export type RoomRulesSnapshot =
  | { gameId: 'hearts'; hearts: HeartsRulesConfig }
  | { gameId: 'spades'; spades: SpadesRulesConfig }
  | { gameId: 'euchre'; euchre: EuchreRulesConfig }

export type GameMode = 'local' | 'passAndPlay' | 'online'

export type ErrorCode =
  | 'not_your_turn'
  | 'illegal'
  | 'unknown_action'
  | 'unknown_token'
  | 'rate_limited'
  | 'room_full'
  | 'seat_taken'
  | 'cannot_start'
  | 'not_in_lobby'
  | 'not_in_match'
  | 'room_closed'
  | 'room_not_found'
  | 'update_required'

/** Hello protocol this build speaks. Missing on the hello means the previous client. */
export const PROTOCOL_VERSION = 1

/** Socket close code when the room guard or a normal close ends the table. */
export const ROOM_CLOSED_WS_CODE = 4001

export type GameAction =
  | { type: 'toggle_pass_card'; cardId: string }
  | { type: 'confirm_pass' }
  | { type: 'accept_received' }
  | { type: 'play_card'; cardId: string }
  | { type: 'submit_bid'; bid: number; nil?: boolean; blindNil?: boolean }
  | { type: 'pass_bid' }
  | { type: 'order_up' }
  | { type: 'name_trump'; suit: Suit }
  | { type: 'discard'; cardId: string }
  | { type: 'go_alone' }
  | { type: 'with_partner' }

export type ClientMessage =
  | { type: 'hello'; token?: string; name: string; protocol?: number }
  | { type: 'sit'; seat: Seat }
  | { type: 'stand' }
  | { type: 'sit_relative'; vsSeat: Seat; relation: 'partner' | 'opponent' }
  | { type: 'swap_request'; withSeat: Seat }
  | { type: 'swap_respond'; accept: boolean }
  | { type: 'set_name'; seat: Seat; name: string }
  | { type: 'vote_fill_ai'; approve: boolean }
  | { type: 'vote_replace_ai'; approve: boolean }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'hold_clock'; hold: boolean }
  | { type: 'start' }
  | { type: 'game_action'; action: GameAction; clientSeq: number }
  | { type: 'rematch' }
  | { type: 'leave' }
  | { type: 'set_turn_clock'; turnClock: TurnClockSetting }
  | { type: 'ping'; t: number }

export type TableEvent =
  | { type: 'card_played'; seat: Seat; cardId: string }
  | { type: 'trick_won'; winner: Seat }
  | { type: 'bid_locked'; seat: Seat }
  | { type: 'pass_done' }
  | { type: 'hand_over' }

export type GameBundle =
  | { gameId: 'hearts'; state: HeartsState }
  | { gameId: 'spades'; state: SpadesState }
  | { gameId: 'euchre'; state: EuchreState }

export type ProjectedPlayer = { cardCount: number }

type WithCardCountPlayers<P> = Record<Seat, P & { cardCount: number }>

export type ProjectedState =
  | {
      gameId: 'hearts'
      state: Omit<HeartsState, 'players'> & { players: WithCardCountPlayers<HeartsPlayerState> }
      viewerSeat: Seat
    }
  | {
      gameId: 'spades'
      state: Omit<SpadesState, 'players'> & { players: WithCardCountPlayers<SpadesPlayerState> }
      viewerSeat: Seat
    }
  | {
      gameId: 'euchre'
      state: Omit<EuchreState, 'players'> & { players: WithCardCountPlayers<EuchrePlayerState> }
      viewerSeat: Seat
    }

export type ApplyResult =
  | { ok: true; bundle: GameBundle }
  | { ok: false; code: ErrorCode; message: string }

export interface LobbyOccupant {
  playerId: string
  name: string
  connected: boolean
  /** Guest ready signal. Missing means not ready. The host can still deal. */
  ready?: boolean
}

export interface PendingSwap {
  fromSeat: Seat
  toSeat: Seat
}

export interface LobbyState {
  code: string
  gameId: GameId
  hostId: string
  phase: 'lobby' | 'starting'
  chairs: Record<Seat, LobbyOccupant | null>
  fillAiVotes: Record<string, boolean>
  pendingSwap: PendingSwap | null
  /** Host/anyone-reserved AI names for empty chairs — survive seat rotates. */
  fillNames: Partial<Record<Seat, string>>
  /** Late friends waiting for a computer chair or the next hand. Older clients ignore this. */
  waiters?: { playerId: string; name: string }[]
  aiDifficulty: 'easy' | 'medium' | 'hard'
  rules: RoomRulesSnapshot
  /**
   * What happens when a phone stays gone past the seat hold.
   * `bot` sits the computer and lets the player take the chair back.
   * `ask` waits for the old vote. Missing means `bot`.
   */
  awaySeat?: 'ask' | 'bot'
  /**
   * How long a seat may sit on its turn before the computer plays one
   * legal move for it. The player stays in the chair. Missing means 60.
   */
  turnClock?: TurnClockSetting
}

export type TurnClockSetting = 30 | 60 | 'off'

export type LobbyView = LobbyState

export type PausedInfo = {
  name: string
  until: number
  seat: Seat
}

export type ServerMessage =
  | { type: 'joined'; token: string; playerId: string; seat: Seat | null }
  | { type: 'lobby'; lobby: LobbyView }
  | {
      type: 'snapshot'
      view: ProjectedState
      seq: number
      paused?: PausedInfo
      /** Set when the computer just took a stalled seat's turn. */
      note?: string
      /**
       * Absolute time when the computer will play for a stalled seat.
       * Missing when the turn limit is off. Older clients ignore it.
       */
      turnUntil?: number
    }
  | { type: 'event'; event: TableEvent; seq: number }
  | { type: 'paused'; name: string; until: number; seat: Seat }
  | { type: 'replace_available'; seat: Seat; name: string }
  | { type: 'error'; code: ErrorCode; message: string; seq?: number }
  | { type: 'pong'; t: number }
