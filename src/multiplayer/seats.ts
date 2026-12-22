import type { Seat } from '../core/types'
import { partnerOf } from '../core/partnership'
import type { GameId } from '../games/registry'

/** Hearts has no partners, so the first friend sits to the host's left. */
export const JOINER_SEAT_ORDER: readonly Seat[] = [1, 3, 2]

/** Spades and Euchre: the first friend sits across, as the host's partner. */
export const PARTNER_JOINER_SEAT_ORDER: readonly Seat[] = [2, 1, 3]

export function joinerSeatOrder(gameId?: GameId): readonly Seat[] {
  if (gameId === 'spades' || gameId === 'euchre') return PARTNER_JOINER_SEAT_ORDER
  return JOINER_SEAT_ORDER
}

export function screenSlot(engineSeat: Seat, mySeat: Seat): Seat {
  return (((engineSeat - mySeat + 4) % 4) as Seat)
}

/** Compass names → visual slots (0 south). Always remap — online or solo. */
export function namesOnScreen(
  engineNames: Record<Seat, string>,
  viewerSeat: Seat,
): Record<Seat, string> {
  const names = {} as Record<Seat, string>
  for (const s of [0, 1, 2, 3] as Seat[]) {
    names[screenSlot(s, viewerSeat)] = engineNames[s]
  }
  return names
}

export function playsOnScreen<T extends { seat: Seat }>(
  plays: readonly T[],
  viewerSeat: Seat,
): T[] {
  return plays.map((p) => ({ ...p, seat: screenSlot(p.seat, viewerSeat) }))
}

/** Inverse of `screenSlot`: engine seat sitting in a visual slot (0=south). */
export function engineSeatFromSlot(slot: Seat, mySeat: Seat): Seat {
  return (((slot + mySeat) % 4) as Seat)
}

export function partnerSeat(vs: Seat): Seat {
  return partnerOf(vs)
}

export function preferredOpponentSeat(vs: Seat, occupied: ReadonlySet<Seat>): Seat | null {
  const partner = partnerOf(vs)
  for (const cand of [((vs + 1) % 4) as Seat, ((vs + 3) % 4) as Seat]) {
    if (cand === vs || cand === partner) continue
    if (!occupied.has(cand)) return cand
  }
  return null
}

/** Follow playerId after partner/seat rotate — never a sticky compass seat. */
export function seatOfPlayer(
  chairs: Record<Seat, { playerId: string } | null> | undefined,
  playerId: string | null | undefined,
): Seat | null {
  if (!chairs || !playerId) return null
  for (const s of [0, 1, 2, 3] as Seat[]) {
    if (chairs[s]?.playerId === playerId) return s
  }
  return null
}

export function firstEmptyJoinerSeat(
  chairs: Record<Seat, unknown | null>,
  gameId?: GameId,
): Seat | null {
  for (const s of joinerSeatOrder(gameId)) {
    if (chairs[s] == null) return s
  }
  if (chairs[0] == null) return 0
  return null
}

/** Late join: take a computer chair. Partnership games prefer sitting across from a friend. */
export function lateJoinSeat(
  chairs: Record<Seat, { playerId: string } | null>,
  gameId?: GameId,
): Seat | null {
  if (gameId === 'spades' || gameId === 'euchre') {
    for (const s of [0, 1, 2, 3] as Seat[]) {
      if (chairs[s] == null) continue
      const partner = partnerOf(s)
      if (chairs[partner] == null) return partner
    }
  }
  return firstEmptyJoinerSeat(chairs, gameId)
}
