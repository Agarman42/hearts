export type NoticeTone = 'info' | 'warn'

/** Routine table news. Real errors stay on the warn tone. */
const ROUTINE = [
  /^.+ passes\.$/,
  /^.+ bids \d+\.$/,
  /^.+ bids nil!$/,
  /^.+ bids blind nil!$/,
  /^.+ ordered .+ trump\.$/,
  /^.+ calls .+ trump\.$/,
]

export function noticeTone(message: string | null | undefined): NoticeTone {
  const text = message?.trim() ?? ''
  if (!text) return 'warn'
  return ROUTINE.some((pattern) => pattern.test(text)) ? 'info' : 'warn'
}
