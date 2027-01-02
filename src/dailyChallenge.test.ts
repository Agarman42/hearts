import { describe, expect, it } from 'vitest'
import {
  considerDailyGoal,
  dailyGoalFor,
  dailyGoalLine,
  eventMeetsGoal,
  type DailyGoal,
} from './dailyChallenge'
import { goalStreak, loadDailyStreaks, utcGoalDone } from './dailyResult'

const marginGoal: DailyGoal = {
  id: 'margin',
  gameId: 'hearts',
  title: 'Win by 20',
  detail: 'Win the match by 20 points or more.',
  kind: 'margin',
  margin: 20,
}

describe('daily challenge', () => {
  it('gives every phone the same goal for a game and a date', () => {
    const first = dailyGoalFor('hearts', '2026-10-11')
    const second = dailyGoalFor('hearts', '2026-10-11')
    expect(second).toEqual(first)
    expect(first.gameId).toBe('hearts')
    expect(['moon', 'clean', 'margin']).toContain(first.kind)
    const otherDay = dailyGoalFor('hearts', '2026-10-12')
    expect(otherDay.gameId).toBe('hearts')
  })

  it('keeps each game in its own pool', () => {
    const spades = dailyGoalFor('spades', '2026-10-11')
    const euchre = dailyGoalFor('euchre', '2026-10-11')
    expect(spades.gameId).toBe('spades')
    expect(euchre.gameId).toBe('euchre')
    expect(['nil', 'bid', 'margin']).toContain(spades.kind)
    expect(['march', 'euchre', 'margin']).toContain(euchre.kind)
  })

  it('accepts a margin only when it meets the goal', () => {
    expect(eventMeetsGoal(marginGoal, { kind: 'margin', margin: 19 })).toBe(false)
    expect(eventMeetsGoal(marginGoal, { kind: 'margin', margin: 20 })).toBe(true)
    expect(eventMeetsGoal(marginGoal, { kind: 'moon' })).toBe(false)
  })

  it('ignores a private deal', () => {
    localStorage.clear()
    expect(considerDailyGoal('hearts', null, { kind: 'moon' })).toBe(false)
    expect(utcGoalDone('hearts', '2026-10-11')).toBe(false)
  })

  it('marks the shared goal done and grows the goal streak', () => {
    localStorage.clear()
    const firstDay = '2026-10-11'
    const first = dailyGoalFor('spades', firstDay)
    expect(considerDailyGoal('spades', firstDay, { kind: first.kind, margin: 99 })).toBe(true)
    expect(utcGoalDone('spades', firstDay)).toBe(true)
    expect(goalStreak('spades', firstDay)).toBe(1)
    expect(loadDailyStreaks().spades).toBeNull()

    const nextDay = '2026-10-12'
    const next = dailyGoalFor('spades', nextDay)
    expect(considerDailyGoal('spades', nextDay, { kind: next.kind, margin: 99 })).toBe(true)
    expect(goalStreak('spades', nextDay)).toBe(2)
    expect(dailyGoalLine('spades', nextDay)).toContain('Done.')
    expect(dailyGoalLine('spades', nextDay)).toContain('Goal streak 2.')
    expect(dailyGoalLine('hearts', nextDay)).not.toContain('Done.')
  })

  it('does not complete a different kind of result', () => {
    localStorage.clear()
    const date = '2026-01-02'
    const goal = dailyGoalFor('hearts', date)
    const other = goal.kind === 'moon' ? 'clean' : 'moon'
    expect(considerDailyGoal('hearts', date, { kind: other, margin: 0 })).toBe(false)
    expect(utcGoalDone('hearts', date)).toBe(false)
  })
})
