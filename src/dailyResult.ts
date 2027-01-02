import type { GameId } from './games/registry'
import { utcDateKey } from './dailyDeal'
import { canonicalUrl, site } from './site'

export interface DailyStreak {
  last: string
  count: number
}

export interface DailyStreakBook {
  hearts: DailyStreak | null
  spades: DailyStreak | null
  euchre: DailyStreak | null
  /** Days the shared daily goal was finished, per game. */
  goals: Record<GameId, DailyStreak | null>
}

export function emptyDailyStreaks(): DailyStreakBook {
  return {
    hearts: null,
    spades: null,
    euchre: null,
    goals: { hearts: null, spades: null, euchre: null },
  }
}

function shiftDateKey(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const next = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1))
  next.setUTCDate(next.getUTCDate() + days)
  const yy = next.getUTCFullYear()
  const mm = String(next.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(next.getUTCDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

export function noteDailyPlay(
  book: DailyStreakBook,
  gameId: GameId,
  dateKey: string,
): { book: DailyStreakBook; count: number; already: boolean } {
  const current = book[gameId]
  if (current?.last === dateKey) {
    return { book, count: current.count, already: true }
  }
  if (current && dateKey < current.last) {
    return { book, count: current.count, already: false }
  }
  const count = current && dateKey === shiftDateKey(current.last, 1) ? current.count + 1 : 1
  const next = { ...book, [gameId]: { last: dateKey, count } }
  return { book: next, count, already: false }
}

export function dailyResultText(opts: {
  game: string
  dateKey: string
  yourScore: number
  streak: number
}): string {
  return [
    `${site.name} · Today's ${opts.game} hand`,
    opts.dateKey,
    `Score ${opts.yourScore}`,
    `Streak ${opts.streak}`,
    '',
    canonicalUrl(),
  ].join('\n')
}

export function dailyButtonSubtitle(count: number): string {
  if (count <= 0) return 'Same cards for every player today'
  return `Same cards today · streak ${count}`
}

const STREAK_KEY = 'cardparlour.dailyStreak.v1'
const GAME_IDS: GameId[] = ['hearts', 'spades', 'euchre']

function isStreak(value: unknown): value is DailyStreak {
  if (!value || typeof value !== 'object') return false
  const row = value as DailyStreak
  return typeof row.last === 'string' && typeof row.count === 'number' && row.count > 0
}

function readGoals(value: unknown): Record<GameId, DailyStreak | null> {
  const goals = emptyDailyStreaks().goals
  if (!value || typeof value !== 'object') return goals
  const parsed = value as Partial<Record<GameId, unknown>>
  for (const id of GAME_IDS) {
    if (isStreak(parsed[id])) goals[id] = parsed[id]
  }
  return goals
}

export function loadDailyStreaks(): DailyStreakBook {
  const book = emptyDailyStreaks()
  try {
    const raw = localStorage.getItem(STREAK_KEY)
    if (!raw) return book
    const parsed = JSON.parse(raw) as Partial<Record<GameId, unknown>> & { goals?: unknown }
    for (const id of GAME_IDS) {
      if (isStreak(parsed[id])) book[id] = parsed[id]
    }
    book.goals = readGoals(parsed.goals)
    return book
  } catch {
    return emptyDailyStreaks()
  }
}

function saveBook(book: DailyStreakBook): void {
  try {
    localStorage.setItem(STREAK_KEY, JSON.stringify(book))
  } catch {
    /* the streak still shows for this hand */
  }
}

export function rememberDailyPlay(gameId: GameId, dateKey: string): number {
  const noted = noteDailyPlay(loadDailyStreaks(), gameId, dateKey)
  if (!noted.already) saveBook(noted.book)
  return noted.count
}

export function rememberDailyComplete(gameId: GameId, dateKey: string): number {
  const book = loadDailyStreaks()
  const noted = noteDailyPlay(
    { ...book, hearts: book.goals.hearts, spades: book.goals.spades, euchre: book.goals.euchre },
    gameId,
    dateKey,
  )
  if (!noted.already) {
    saveBook({
      ...book,
      goals: {
        hearts: noted.book.hearts,
        spades: noted.book.spades,
        euchre: noted.book.euchre,
      },
    })
  }
  return noted.count
}

export function utcGoalDone(gameId: GameId, dateKey: string): boolean {
  return loadDailyStreaks().goals[gameId]?.last === dateKey
}

/** Stored counts stay put. A streak shows only for today or yesterday, UTC. */
export function visibleStreak(row: DailyStreak | null | undefined, today: string): number {
  if (!row || row.count <= 0) return 0
  if (row.last === today || row.last === shiftDateKey(today, -1)) return row.count
  return 0
}

export function goalStreak(gameId: GameId, today = utcDateKey()): number {
  return visibleStreak(loadDailyStreaks().goals[gameId], today)
}

export function playStreak(gameId: GameId, today = utcDateKey()): number {
  return visibleStreak(loadDailyStreaks()[gameId], today)
}

const GAME_TITLE: Record<GameId, string> = {
  hearts: 'Hearts',
  spades: 'Spades',
  euchre: 'Euchre',
}

/** Score and streak only. Card names would spoil the shared deal. */
export function dailyShareText(gameId: GameId, dateKey: string, yourScore: number): string {
  return dailyResultText({
    game: GAME_TITLE[gameId],
    dateKey,
    yourScore,
    streak: playStreak(gameId, dateKey),
  })
}
