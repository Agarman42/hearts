export type NoticeTone = 'info' | 'warn'

/** Routine table news. Real errors stay on the warn tone. */
const ROUTINE = [
  /^(?:You pass|.+ passes)\.$/,
  /^(?:You bid|.+ bids) \d+\.$/,
  /^(?:You bid|.+ bids) nil!$/,
  /^(?:You bid|.+ bids) blind nil!$/,
  /^.+ ordered .+ trump\.$/,
  /^.+ calls .+ trump\.$/,
]

export function noticeTone(message: string | null | undefined): NoticeTone {
  const text = message?.trim() ?? ''
  if (!text) return 'warn'
  return ROUTINE.some((pattern) => pattern.test(text)) ? 'info' : 'warn'
}
