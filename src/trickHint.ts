/** Empty-felt hint. Bidding stays quiet. Play says whose turn it is. */
export function trickHintText(opts: {
  phase?: string
  isYourTurn?: boolean
  waitingName?: string
}): string | null {
  if (opts.phase && opts.phase !== 'playing') return null
  if (opts.isYourTurn) return 'Play a card'
  if (opts.waitingName) return `Waiting for ${opts.waitingName}`
  if (opts.phase == null && opts.isYourTurn == null) return 'Play a card'
  return null
}
