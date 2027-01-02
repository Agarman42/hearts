import { describe, expect, it } from 'vitest'
import { utcDateKey } from './dailyDeal'
import {
  dailyButtonSubtitle,
  dailyResultText,
  emptyDailyStreaks,
  goalStreak,
  loadDailyStreaks,
  noteDailyPlay,
  playStreak,
  rememberDailyComplete,
  rememberDailyPlay,
  visibleStreak,
} from './dailyResult'

function shiftDate(dateKey: string, days: number): string {
  const [y, m, d] = dateKey.split('-').map(Number)
  const next = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1))
  next.setUTCDate(next.getUTCDate() + days)
  const yy = next.getUTCFullYear()
  const mm = String(next.getUTCMonth() + 1).padStart(2, '0')
  const dd = String(next.getUTCDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

describe('daily result streak', () => {
  it('starts at one and stays there on the same day', () => {
    const first = noteDailyPlay(emptyDailyStreaks(), 'hearts', '2026-10-11')
    expect(first.book.hearts).toEqual({ last: '2026-10-11', count: 1 })
    const again = noteDailyPlay(first.book, 'hearts', '2026-10-11')
    expect(again.book.hearts?.count).toBe(1)
    expect(again.already).toBe(true)
  })

  it('grows on the next UTC day and resets after a gap', () => {
    const day1 = noteDailyPlay(emptyDailyStreaks(), 'spades', '2026-10-11')
    const day2 = noteDailyPlay(day1.book, 'spades', '2026-10-12')
    expect(day2.book.spades).toEqual({ last: '2026-10-12', count: 2 })
    const later = noteDailyPlay(day2.book, 'spades', '2026-10-14')
    expect(later.book.spades).toEqual({ last: '2026-10-14', count: 1 })
  })

  it('counts October 31 and November 1 as one streak', () => {
    const oct = noteDailyPlay(emptyDailyStreaks(), 'hearts', '2026-10-31')
    const nov = noteDailyPlay(oct.book, 'hearts', '2026-11-01')
    expect(nov.book.hearts).toEqual({ last: '2026-11-01', count: 2 })
  })

  it('keeps each game on its own streak and ignores an older day', () => {
    const hearts = noteDailyPlay(emptyDailyStreaks(), 'hearts', '2026-10-11')
    const both = noteDailyPlay(hearts.book, 'euchre', '2026-10-11')
    expect(both.book.hearts?.count).toBe(1)
    expect(both.book.euchre?.count).toBe(1)
    const older = noteDailyPlay(both.book, 'hearts', '2026-10-10')
    expect(older.book.hearts).toEqual({ last: '2026-10-11', count: 1 })
  })
})

describe('daily result card', () => {
  it('shares the score and streak without naming cards', () => {
    const text = dailyResultText({
      game: 'Hearts',
      dateKey: '2026-10-11',
      yourScore: 7,
      streak: 3,
    })
    expect(text).toContain('Card Parlour · Today\'s Hearts hand')
    expect(text).toContain('2026-10-11')
    expect(text).toContain('Score 7')
    expect(text).toContain('Streak 3')
    expect(text).toContain('https://agarman42.github.io/hearts/')
    expect(text).not.toMatch(/[♥♠♦♣]|queen|bower|ace|king|jack|nil|bag/i)
  })

  it('puts the streak on the home button only after a day is kept', () => {
    expect(dailyButtonSubtitle(0)).toBe('Same cards for every player today')
    expect(dailyButtonSubtitle(4)).toBe('Same cards today · streak 4')
  })

  it('remembers the streak on this phone and ignores junk', () => {
    localStorage.clear()
    expect(loadDailyStreaks().hearts).toBeNull()
    expect(rememberDailyPlay('hearts', '2026-10-11')).toBe(1)
    expect(loadDailyStreaks().hearts).toEqual({ last: '2026-10-11', count: 1 })
    expect(rememberDailyPlay('hearts', '2026-10-12')).toBe(2)
    localStorage.setItem('cardparlour.dailyStreak.v1', '{')
    expect(loadDailyStreaks().euchre).toBeNull()
  })
})

describe('visible daily streaks', () => {
  it('shows a streak completed today', () => {
    localStorage.clear()
    const today = utcDateKey()
    expect(rememberDailyComplete('hearts', today)).toBe(1)
    expect(goalStreak('hearts', today)).toBe(1)
    expect(playStreak('hearts', today)).toBe(0)
    expect(loadDailyStreaks().goals.hearts).toEqual({ last: today, count: 1 })
  })

  it('shows a streak completed yesterday', () => {
    localStorage.clear()
    const today = utcDateKey()
    const yesterday = shiftDate(today, -1)
    rememberDailyPlay('spades', yesterday)
    expect(playStreak('spades', today)).toBe(1)
    expect(visibleStreak(loadDailyStreaks().spades, today)).toBe(1)
    expect(goalStreak('spades', today)).toBe(0)
  })

  it('shows 0 after a missed day and keeps the stored count', () => {
    localStorage.clear()
    const today = utcDateKey()
    const missed = shiftDate(today, -2)
    rememberDailyComplete('euchre', missed)
    expect(loadDailyStreaks().goals.euchre).toEqual({ last: missed, count: 1 })
    expect(goalStreak('euchre', today)).toBe(0)
    const raw = JSON.parse(localStorage.getItem('cardparlour.dailyStreak.v1') ?? '{}') as {
      goals: { euchre: { last: string; count: number } }
    }
    expect(raw.goals.euchre).toEqual({ last: missed, count: 1 })
  })

  it('grows when today follows yesterday', () => {
    localStorage.clear()
    const today = utcDateKey()
    const yesterday = shiftDate(today, -1)
    expect(rememberDailyPlay('hearts', yesterday)).toBe(1)
    expect(rememberDailyPlay('hearts', today)).toBe(2)
    expect(playStreak('hearts', today)).toBe(2)
    expect(rememberDailyComplete('hearts', yesterday)).toBe(1)
    expect(rememberDailyComplete('hearts', today)).toBe(2)
    expect(goalStreak('hearts', today)).toBe(2)
  })

  it('keeps the visible streak after the saved row is reloaded', () => {
    localStorage.clear()
    const yesterday = shiftDate(utcDateKey(), -1)
    rememberDailyComplete('spades', yesterday)
    rememberDailyPlay('spades', yesterday)
    const raw = localStorage.getItem('cardparlour.dailyStreak.v1')
    expect(raw).toBeTruthy()
    localStorage.clear()
    localStorage.setItem('cardparlour.dailyStreak.v1', raw ?? '')
    expect(loadDailyStreaks().goals.spades).toEqual({ last: yesterday, count: 1 })
    expect(loadDailyStreaks().spades).toEqual({ last: yesterday, count: 1 })
    expect(goalStreak('spades')).toBe(1)
    expect(playStreak('spades')).toBe(1)
  })
})
