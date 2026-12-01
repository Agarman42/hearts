const DIR_PHRASE: Record<string, string> = {
  left: 'left',
  right: 'right',
  across: 'across',
  hold: 'hold',
}

export function passDirectionPhrase(direction: string): string {
  return DIR_PHRASE[direction] ?? 'left'
}

/**
 * Online passing is simultaneous, so the engine turn is not the viewer.
 * The viewer always reads their own prompt. Pass-and-play names the human
 * who has the phone.
 */
export function passPrompt(opts: {
  online: boolean
  receiving: boolean
  canInteract: boolean
  passCount: number
  direction: string
  activeName?: string
  receivedFromName?: string
}): string {
  const dir = passDirectionPhrase(opts.direction)
  if (opts.receiving) {
    const from = opts.receivedFromName
    if (!from) return 'Cards you received'
    if (dir === 'across') return `From ${from}, across`
    if (dir === 'right') return `From ${from}, on your left`
    if (dir === 'left') return `From ${from}, on your right`
    return `From ${from}`
  }
  if (dir === 'hold') return 'Hold. No pass this hand.'
  if (!opts.canInteract && opts.activeName) return `Waiting for ${opts.activeName} to pass`
  if (opts.online) return `Your pass, ${opts.passCount} ${dir}`
  if (opts.activeName) return `${opts.activeName}, pass ${opts.passCount} ${dir}`
  return `Pass ${opts.passCount} ${dir}`
}
