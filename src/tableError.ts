import type { FatalKind } from './multiplayer/client'

export type TableErrorAction = 'home' | 'retry' | 'refresh'

export type TableErrorModel = {
  message: string
  action: TableErrorAction
  /** Set when a gold button sits above Back home. */
  primaryLabel?: string
}

const LATE = 'This hand already started. Join again when a computer chair is open, or wait for the next hand.'
const FULL = 'This table is full.'
const BAD_CODE = 'No table with that code. Check the invite, or ask for a new one.'
const CLOSED = 'This table has closed. Ask for a new invite.'

export function tableErrorModel(opts: {
  inRoom: boolean
  fatalKind?: FatalKind | null
  fatal?: string | null
  errorCode?: string | null
  errorMessage?: string | null
  createError?: string | null
}): TableErrorModel | null {
  if (opts.inRoom) return null
  if (opts.createError) {
    return { message: opts.createError, action: 'retry', primaryLabel: 'Try again' }
  }
  if (opts.fatalKind) {
    const message = opts.fatal?.trim() || 'This table is closed.'
    if (opts.fatalKind === 'bad_code') {
      return { message: BAD_CODE, action: 'home' }
    }
    if (opts.fatalKind === 'closed') {
      return { message: CLOSED, action: 'home' }
    }
    if (opts.fatalKind === 'unreachable' || opts.fatalKind === 'stopped') {
      return { message, action: 'retry', primaryLabel: 'Try again' }
    }
    if (opts.fatalKind === 'update') {
      return { message, action: 'refresh', primaryLabel: 'Refresh' }
    }
    return { message, action: 'home' }
  }
  if (opts.errorCode === 'unknown_token') return { message: LATE, action: 'home' }
  if (opts.errorCode === 'room_full') {
    return { message: plainFull(opts.errorMessage), action: 'home' }
  }
  if (opts.errorCode) {
    return {
      message: plainJoin(opts.errorMessage),
      action: 'home',
    }
  }
  return null
}

function plainFull(message: string | null | undefined): string {
  const text = message?.trim() ?? ''
  if (!text || /token/i.test(text)) return FULL
  return text
}

function plainJoin(message: string | null | undefined): string {
  const text = message?.trim() ?? ''
  if (!text || text === 'Unknown token.' || /^[A-Za-z_]+$/.test(text)) {
    return 'Could not join that table.'
  }
  return text
}
