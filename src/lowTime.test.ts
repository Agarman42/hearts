import { describe, expect, it } from 'vitest'
import { formatTurnClock, isLowTime, LOW_TIME_ANNOUNCEMENT, LOW_TIME_SECS, turnClockCopy } from './lowTime'

describe('isLowTime', () => {
  it('warns at 10 seconds and under', () => {
    expect(LOW_TIME_SECS).toBe(10)
    expect(isLowTime(10)).toBe(true)
    expect(isLowTime(1)).toBe(true)
    expect(isLowTime(11)).toBe(false)
  })

  it('visible text matches the clock and never adds a second count', () => {
    for (const secs of [0, 6, 9, 10, 11, 59]) {
      const copy = turnClockCopy(secs)
      expect(copy.visible).toBe(`Time left ${formatTurnClock(secs)}`)
      const parts = copy.visible.match(/\d+/g) ?? []
      const shown = Number(parts[0]) * 60 + Number(parts[1])
      expect(shown).toBe(secs)
      expect(copy.visible).not.toContain('seconds left')
      if (copy.announcement) expect(copy.visible).not.toContain(copy.announcement)
    }
    expect(turnClockCopy(6).announcement).toBe(LOW_TIME_ANNOUNCEMENT)
    expect(turnClockCopy(6).visible).toBe('Time left 0:06')
    expect(turnClockCopy(0).visible).toBe('Time left 0:00')
    expect(turnClockCopy(11).announcement).toBeNull()
  })
})
