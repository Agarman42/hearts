import { afterEach, describe, expect, it } from 'vitest'
import {
  clearLastFriendsRoom,
  extractRoomInvite,
  loadLastFriendsRoom,
  normalizeRoomCode,
  saveLastFriendsRoom,
} from './lastRoom'

describe('normalizeRoomCode', () => {
  it('uppercases and keeps only the safe alphabet', () => {
    expect(normalizeRoomCode('k7qm')).toBe('K7QM')
    expect(normalizeRoomCode('  k7-qm  ')).toBe('K7QM')
    expect(normalizeRoomCode('OIL1')).toBe('')
    expect(normalizeRoomCode('ab12cd')).toBe('AB2C')
  })
})

describe('extractRoomInvite', () => {
  it('reads a code from a typed invite or a pasted share link', () => {
    expect(extractRoomInvite('k7qm')).toEqual({ code: 'K7QM', gameId: null })
    expect(
      extractRoomInvite('https://agarman42.github.io/hearts/?room=K7QM&game=spades'),
    ).toEqual({ code: 'K7QM', gameId: 'spades' })
    expect(extractRoomInvite('Join my table. Code K7QM https://example.test/?room=rYXQ&game=euchre')).toEqual({
      code: 'RYXQ',
      gameId: 'euchre',
    })
  })
})

describe('last friends room', () => {
  afterEach(() => {
    clearLastFriendsRoom()
  })

  it('round-trips a saved room', () => {
    saveLastFriendsRoom({ code: 'k7qm', gameId: 'spades' })
    const loaded = loadLastFriendsRoom()
    expect(loaded?.code).toBe('K7QM')
    expect(loaded?.gameId).toBe('spades')
  })

  it('clears on leave', () => {
    saveLastFriendsRoom({ code: 'K7QM', gameId: 'hearts' })
    clearLastFriendsRoom()
    expect(loadLastFriendsRoom()).toBeNull()
  })
})
