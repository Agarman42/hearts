/** One shared goal per game per UTC date. The same phones see the same goal. */

import type { GameId } from './games/registry'
import { dailyDealSeed } from './dailyDeal'
import { goalStreak, rememberDailyComplete, utcGoalDone } from './dailyResult'

export type DailyGoalKind = 'moon' | 'clean' | 'nil' | 'bid' | 'march' | 'euchre' | 'margin'

export interface DailyGoal {
  id: string
  gameId: GameId
  title: string
  detail: string
  kind: DailyGoalKind
  /** Used when kind is margin. */
  margin: number
}

const HEARTS: Omit<DailyGoal, 'gameId'>[] = [
  { id: 'moon', title: 'Shoot the moon', detail: 'Take every heart and the queen of spades.', kind: 'moon', margin: 0 },
  { id: 'margin', title: 'Win by 20', detail: 'Win the match by 20 points or more.', kind: 'margin', margin: 20 },
  { id: 'clean', title: 'Score a clean hand', detail: 'Finish a hand with 0 points.', kind: 'clean', margin: 0 },
]

const SPADES: Omit<DailyGoal, 'gameId'>[] = [
  { id: 'nil', title: 'Make a nil', detail: 'Bid nil and take no tricks.', kind: 'nil', margin: 0 },
  { id: 'margin', title: 'Win by 20', detail: 'Win the match by 20 points or more.', kind: 'margin', margin: 20 },
  { id: 'bid', title: 'Make the bid', detail: 'Make your team contract on a hand.', kind: 'bid', margin: 0 },
]

const EUCHRE: Omit<DailyGoal, 'gameId'>[] = [
  { id: 'march', title: 'March', detail: 'Take all five tricks as the makers.', kind: 'march', margin: 0 },
  { id: 'euchre', title: 'Euchre them', detail: 'Stop the makers on a hand.', kind: 'euchre', margin: 0 },
  { id: 'margin', title: 'Win by 2', detail: 'Win the match by 2 points or more.', kind: 'margin', margin: 2 },
]

function pool(gameId: GameId): Omit<DailyGoal, 'gameId'>[] {
  if (gameId === 'spades') return SPADES
  if (gameId === 'euchre') return EUCHRE
  return HEARTS
}

export function dailyGoalFor(gameId: GameId, dateKey: string): DailyGoal {
  const goals = pool(gameId)
  const index = dailyDealSeed(gameId, dateKey, 0) % goals.length
  return { ...goals[index], gameId }
}

export interface DailyEvent {
  kind: DailyGoalKind
  margin?: number
}

export function eventMeetsGoal(goal: DailyGoal, event: DailyEvent): boolean {
  if (event.kind !== goal.kind) return false
  if (goal.kind === 'margin') return (event.margin ?? 0) >= goal.margin
  return true
}

/** Record the day's goal when this deal is the shared daily and the event matches. */
export function considerDailyGoal(gameId: GameId, dateKey: string | null, event: DailyEvent): boolean {
  if (!dateKey) return false
  const goal = dailyGoalFor(gameId, dateKey)
  if (!eventMeetsGoal(goal, event)) return false
  rememberDailyComplete(gameId, dateKey)
  return true
}

export function dailyGoalStatus(gameId: GameId, dateKey: string): { goal: DailyGoal; done: boolean; streak: number } {
  return {
    goal: dailyGoalFor(gameId, dateKey),
    done: utcGoalDone(gameId, dateKey),
    streak: goalStreak(gameId, dateKey),
  }
}

export function dailyGoalLine(gameId: GameId, dateKey: string): string {
  const status = dailyGoalStatus(gameId, dateKey)
  const done = status.done ? 'Done. ' : ''
  const streak = status.streak > 0 ? ` Goal streak ${status.streak}.` : ''
  return `${done}${status.goal.title}.${streak}`
}
