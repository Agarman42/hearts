import { describe, expect, it } from 'vitest'
import { trickHintText } from './trickHint'

describe('trickHintText', () => {
  it('says play a card only on your play', () => {
    expect(trickHintText({ phase: 'playing', isYourTurn: true })).toBe('Play a card')
    expect(trickHintText({ phase: 'playing', isYourTurn: false, waitingName: 'Bea' })).toBe(
      'Waiting for Bea',
    )
  })

  it('stays quiet during bidding and passing', () => {
    expect(trickHintText({ phase: 'bidding', isYourTurn: false, waitingName: 'Bea' })).toBeNull()
    expect(trickHintText({ phase: 'passing', isYourTurn: true })).toBeNull()
    expect(trickHintText({ phase: 'discard', isYourTurn: true })).toBeNull()
  })

  it('keeps the old hint when the caller does not know the phase', () => {
    expect(trickHintText({})).toBe('Play a card')
  })
})
