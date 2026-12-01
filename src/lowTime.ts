/** Turn clock picks up the warning style at this many seconds. */
export const LOW_TIME_SECS = 10

/** Screen-reader line. It is not shown next to the clock. */
export const LOW_TIME_ANNOUNCEMENT = '10 seconds left.'

export function isLowTime(secs: number): boolean {
  return secs <= LOW_TIME_SECS
}

export function formatTurnClock(secs: number): string {
  const safe = Math.max(0, Math.floor(secs))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`
}

/**
 * Visible clock line. The low-time count lives only in the hidden announcement,
 * so the banner never shows a second number that disagrees with the clock.
 */
export function turnClockCopy(secs: number): { visible: string; announcement: string | null } {
  const safe = Math.max(0, Math.floor(secs))
  return {
    visible: `Time left ${formatTurnClock(safe)}`,
    announcement: isLowTime(safe) ? LOW_TIME_ANNOUNCEMENT : null,
  }
}
