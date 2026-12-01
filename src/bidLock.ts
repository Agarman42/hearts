export type BidLockMode = 'number' | 'nil' | 'blind_nil' | null

/** Nothing is selected until the player picks a number or nil. */
export function bidLockState(
  mode: BidLockMode,
  bid: number | null,
): { enabled: boolean; label: string } {
  const enabled = mode === 'blind_nil' || mode === 'nil' || (mode === 'number' && bid != null)
  if (!enabled) return { enabled: false, label: 'Lock in' }
  if (mode === 'blind_nil') return { enabled: true, label: 'Lock in Blind Nil' }
  if (mode === 'nil') return { enabled: true, label: 'Lock in Nil' }
  return { enabled: true, label: `Lock in ${bid}` }
}
