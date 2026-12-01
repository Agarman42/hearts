import { describe, expect, it } from 'vitest'
import { bidLockState } from './bidLock'

describe('bidLockState', () => {
  it('starts with nothing picked', () => {
    expect(bidLockState(null, null)).toEqual({ enabled: false, label: 'Lock in' })
  })

  it('does not snap back to 3 when nil is toggled off', () => {
    expect(bidLockState('nil', null).enabled).toBe(true)
    expect(bidLockState(null, null)).toEqual({ enabled: false, label: 'Lock in' })
  })

  it('locks the number the player picked', () => {
    expect(bidLockState('number', 6)).toEqual({ enabled: true, label: 'Lock in 6' })
    expect(bidLockState('blind_nil', null).label).toBe('Lock in Blind Nil')
  })
})