import { describe, expect, it } from 'vitest'
import { isLowTime, LOW_TIME_SECS } from './lowTime'

describe('isLowTime', () => {
  it('warns at 10 seconds and under', () => {
    expect(LOW_TIME_SECS).toBe(10)
    expect(isLowTime(10)).toBe(true)
    expect(isLowTime(1)).toBe(true)
    expect(isLowTime(11)).toBe(false)
  })
})
