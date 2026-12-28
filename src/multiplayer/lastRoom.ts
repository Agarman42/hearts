import type { GameId } from '../games/registry'
import { APP_SLUG } from '../appBrand'
import { ROOM_CODE_ALPHABET } from './codes'

const LAST_ROOM_KEY = `${APP_SLUG}.mp.last-room.v1`

export type LastFriendsRoom = {
  code: string
  gameId: GameId
  savedAt: number
}

export function normalizeRoomCode(raw: string): string {
  const upper = raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
  let out = ''
  for (const ch of upper) {
    if (ROOM_CODE_ALPHABET.includes(ch)) out += ch
    if (out.length === 4) break
  }
  return out
}

function isGameId(value: unknown): value is GameId {
  return value === 'hearts' || value === 'spades' || value === 'euchre'
}

/** Pull a room code, and a game when the invite names one, from a typed code or a pasted link. */
export function extractRoomInvite(raw: string): { code: string; gameId: GameId | null } {
  const text = raw.trim()
  if (!text) return { code: '', gameId: null }
  try {
    const url = new URL(text)
    const room = url.searchParams.get('room')
    if (room) {
      const game = url.searchParams.get('game')
      return {
        code: normalizeRoomCode(room),
        gameId: isGameId(game) ? game : null,
      }
    }
  } catch {
    /* not an absolute URL */
  }
  const roomMatch = text.match(/[?&]room=([A-Za-z0-9]+)/i)
  if (roomMatch?.[1]) {
    const gameMatch = text.match(/[?&]game=(hearts|spades|euchre)/i)
    const game = gameMatch?.[1]?.toLowerCase() ?? null
    return {
      code: normalizeRoomCode(roomMatch[1]),
      gameId: isGameId(game) ? game : null,
    }
  }
  return { code: normalizeRoomCode(text), gameId: null }
}

export function loadLastFriendsRoom(): LastFriendsRoom | null {
  try {
    const raw = localStorage.getItem(LAST_ROOM_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<LastFriendsRoom>
    const code = typeof parsed.code === 'string' ? normalizeRoomCode(parsed.code) : ''
    if (code.length !== 4 || !isGameId(parsed.gameId)) return null
    return {
      code,
      gameId: parsed.gameId,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : 0,
    }
  } catch {
    return null
  }
}

export function saveLastFriendsRoom(room: Pick<LastFriendsRoom, 'code' | 'gameId'>): void {
  const code = normalizeRoomCode(room.code)
  if (code.length !== 4) return
  try {
    localStorage.setItem(
      LAST_ROOM_KEY,
      JSON.stringify({ code, gameId: room.gameId, savedAt: Date.now() }),
    )
  } catch {
    /* private mode */
  }
}

export function clearLastFriendsRoom(): void {
  try {
    localStorage.removeItem(LAST_ROOM_KEY)
  } catch {
    /* ignore */
  }
}

export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined') return false
  const mq = window.matchMedia('(display-mode: standalone)').matches
  const ios = 'standalone' in navigator && Boolean((navigator as { standalone?: boolean }).standalone)
  return mq || ios
}
