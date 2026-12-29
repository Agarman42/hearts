/**
 * How long a dropped phone keeps its chair.
 * Five minutes covers a lock screen. The extra seconds let a hello that
 * arrives at exactly five minutes still win the seat.
 */
export const SEAT_HOLD_MS = 5 * 60_000 + 15_000

/**
 * How long a dropped host keeps the deal button.
 * The chair stays held for the full seat hold. After this wait a connected
 * player can deal, rematch, or set the turn clock.
 */
export const HOST_HANDOFF_MS = 15_000
