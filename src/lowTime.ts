/** Turn clock picks up the warning style at this many seconds. */
export const LOW_TIME_SECS = 10

export function isLowTime(secs: number): boolean {
  return secs <= LOW_TIME_SECS
}
