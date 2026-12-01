export type FinalRow = {
  key: string
  label: string
  total: string
  /** Highlight this row. */
  you: boolean
  /** Gold "you" word. Team rows already say You, so they stay off. */
  showTag: boolean
}

export type FinalSheet = {
  headline: string
  place: string
  youWon: boolean
  rows: FinalRow[]
}

export function ordinal(place: number): string {
  const mod = place % 100
  if (mod >= 11 && mod <= 13) return `${place}th`
  switch (place % 10) {
    case 1:
      return `${place}st`
    case 2:
      return `${place}nd`
    case 3:
      return `${place}rd`
    default:
      return `${place}th`
  }
}

export function placeLine(place: number): string {
  return `You finished ${ordinal(place)}.`
}

export function teamPlaceLine(youWon: boolean): string {
  return youWon ? 'Your team won.' : 'Your team finished 2nd.'
}

/** Hearts: lowest score wins. */
export function heartsFinal(opts: {
  names: [string, string, string, string]
  totals: [number, number, number, number]
  winner: number | null
  you: number
}): FinalSheet {
  const order = [0, 1, 2, 3].sort((a, b) => opts.totals[a]! - opts.totals[b]!)
  const youTotal = opts.totals[opts.you] ?? 0
  const place = opts.totals.filter((score) => score < youTotal).length + 1
  const winnerName = opts.winner != null ? opts.names[opts.winner] : 'The table'
  return {
    headline: `${winnerName} wins the table`,
    place: placeLine(place),
    youWon: opts.winner === opts.you,
    rows: order.map((seat) => ({
      key: String(seat),
      label: opts.names[seat] ?? 'Player',
      total: String(opts.totals[seat] ?? 0),
      you: seat === opts.you,
      showTag: seat === opts.you,
    })),
  }
}

/** Spades and Euchre: higher team score wins. */
export function teamFinal(opts: {
  youName: string
  partnerName: string
  opponentNames: [string, string]
  yourScore: number
  theirScore: number
  youWon: boolean
}): FinalSheet {
  const yours = `You and ${opts.partnerName}`
  const theirs = `${opts.opponentNames[0]} and ${opts.opponentNames[1]}`
  const yourRow: FinalRow = {
    key: 'you',
    label: yours,
    total: String(opts.yourScore),
    you: true,
    showTag: false,
  }
  const theirRow: FinalRow = {
    key: 'them',
    label: theirs,
    total: String(opts.theirScore),
    you: false,
    showTag: false,
  }
  return {
    headline: opts.youWon ? `${yours} win the match` : `${theirs} win the match`,
    place: teamPlaceLine(opts.youWon),
    youWon: opts.youWon,
    rows: opts.youWon ? [yourRow, theirRow] : [theirRow, yourRow],
  }
}

/** Team games, spoken from the viewer's chair. */
export function partnershipFinal(opts: {
  you: number
  names: [string, string, string, string]
  yourScore: number
  theirScore: number
  youWon: boolean
}): FinalSheet {
  const partner = (opts.you + 2) % 4
  const left = (opts.you + 1) % 4
  const right = (opts.you + 3) % 4
  return teamFinal({
    youName: opts.names[opts.you] ?? 'You',
    partnerName: opts.names[partner] ?? 'Partner',
    opponentNames: [opts.names[left] ?? 'West', opts.names[right] ?? 'East'],
    yourScore: opts.yourScore,
    theirScore: opts.theirScore,
    youWon: opts.youWon,
  })
}

export function rematchWait(hostName: string, hostAway: boolean): string {
  const host = hostName.trim() || 'the host'
  if (hostAway) {
    return `${host} hosts this table and left. Only the host can start a rematch.`
  }
  return `Waiting for ${host} to start a rematch.`
}
