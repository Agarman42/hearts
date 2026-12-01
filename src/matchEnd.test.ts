import { describe, expect, it } from 'vitest'
import { heartsFinal, partnershipFinal, rematchWait } from './matchEnd'

describe('match end copy', () => {
  it('names the Hearts winner and the viewer place', () => {
    const sheet = heartsFinal({
      names: ['Ada', 'Bea', 'Cam', 'Dee'],
      totals: [40, 10, 80, 20],
      winner: 1,
      you: 1,
    })
    expect(sheet.headline).toBe('Bea wins the table')
    expect(sheet.youWon).toBe(true)
    expect(sheet.place).toBe('You finished 1st.')
    expect(sheet.rows.map((row) => row.label)).toEqual(['Bea', 'Dee', 'Ada', 'Cam'])
  })

  it('says you and your partner won a team game', () => {
    const sheet = partnershipFinal({
      you: 0,
      names: ['Ada', 'Bea', 'Cam', 'Dee'],
      yourScore: 120,
      theirScore: 40,
      youWon: true,
    })
    expect(sheet.headline).toBe('You and Cam win the match')
    expect(sheet.place).toBe('You finished 1st.')
  })

  it('names the other team when they win', () => {
    const sheet = partnershipFinal({
      you: 1,
      names: ['Ada', 'Bea', 'Cam', 'Dee'],
      yourScore: 4,
      theirScore: 10,
      youWon: false,
    })
    expect(sheet.headline).toBe('Cam and Ada win the match')
    expect(sheet.place).toBe('You finished 2nd.')
  })

  it('tells a guest who can start the rematch', () => {
    expect(rematchWait('Ada', false)).toBe('Waiting for Ada to start a rematch.')
    expect(rematchWait('Ada', true)).toBe(
      'Ada hosts this table and left. Only the host can start a rematch.',
    )
    expect(rematchWait('  ', false)).toBe('Waiting for the host to start a rematch.')
  })
})
