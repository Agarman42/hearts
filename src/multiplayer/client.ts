import { cleanDisplayName } from '../displayName'
import { SEAT_HOLD_MS } from './seatHold'
import {
  PROTOCOL_VERSION,
  ROOM_CLOSED_WS_CODE,
  type ClientMessage,
  type ServerMessage,
} from './protocol'

export type FatalKind = 'bad_code' | 'unreachable' | 'stopped' | 'update' | 'closed'

export type RoomFatal = { kind: FatalKind; message: string }

export const UNREACHABLE_MESSAGE = "Can't reach the table server. Check your connection."
export const STOPPED_MESSAGE = 'Lost the table. Check your connection or join again from Home.'
export const HIDDEN_REFRESH_MS = 20_000

export type TransportFactory = (url: string) => WebSocket

export type ConnectRoomOpts = {
  url: string
  code: string
  name: string
  token?: string
  transport?: TransportFactory
}

export type RoomClient = {
  send(msg: ClientMessage): void
  subscribe(fn: (msg: ServerMessage) => void): () => void
  subscribeConnection(fn: (connected: boolean) => void): () => void
  subscribeFatal(fn: (fatal: RoomFatal) => void): () => void
  /** One fresh attach after the client has stopped. */
  retry(): void
  close(): void
}

const WS_CONNECTING = 0
const WS_OPEN = 1
const WS_CLOSING = 2
const WS_CLOSED = 3
const FIRST_JOIN_ATTEMPTS = 3

/** Exponential backoff with jitter. The first retry waits at least one second. */
export function reconnectDelayMs(attempt: number, rand: () => number = Math.random): number {
  const step = Math.max(1, attempt)
  const base = Math.min(30_000, 1000 * 2 ** (step - 1))
  const jitter = Math.floor(rand() * base * 0.25)
  return base + jitter
}

export function tokenStorageKey(code: string): string {
  return `cardtable.mp.token.${code.toUpperCase()}`
}

function storageGet(storage: Storage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null
  } catch {
    return null
  }
}

function storageSet(storage: Storage | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value)
  } catch {
    /* private mode / missing storage */
  }
}

export function readStoredToken(code: string): string | undefined {
  const key = tokenStorageKey(code)
  const session =
    typeof sessionStorage === 'undefined' ? undefined : sessionStorage
  const local = typeof localStorage === 'undefined' ? undefined : localStorage
  return storageGet(session, key) ?? storageGet(local, key) ?? undefined
}

export function persistToken(code: string, token: string): void {
  const key = tokenStorageKey(code)
  const session =
    typeof sessionStorage === 'undefined' ? undefined : sessionStorage
  const local = typeof localStorage === 'undefined' ? undefined : localStorage
  storageSet(local, key, token)
  storageSet(session, key, token)
}

function parseServerMessage(raw: string): ServerMessage | null {
  try {
    const msg = JSON.parse(raw) as ServerMessage
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return null
    return msg
  } catch {
    return null
  }
}

export function connectRoom(opts: ConnectRoomOpts): RoomClient {
  const transport = opts.transport ?? ((url: string) => new WebSocket(url))
  const listeners = new Set<(msg: ServerMessage) => void>()
  const connectionListeners = new Set<(connected: boolean) => void>()
  const fatalListeners = new Set<(fatal: RoomFatal) => void>()
  let closed = false
  let ws: WebSocket | null = null
  let attempts = 0
  let everJoined = false
  let gaveUp = false
  let lastFatal: RoomFatal | null = null
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null
  let holdUntil = 0
  let hiddenAt: number | null = null
  let token = opts.token ?? readStoredToken(opts.code)

  function emit(msg: ServerMessage): void {
    for (const fn of listeners) fn(msg)
  }

  function emitConnection(connected: boolean): void {
    for (const fn of connectionListeners) fn(connected)
  }

  function clearReconnectTimer(): void {
    if (reconnectTimer != null) {
      clearTimeout(reconnectTimer)
      reconnectTimer = null
    }
  }

  function emitFatal(fatal: RoomFatal): void {
    for (const fn of fatalListeners) fn(fatal)
  }

  function giveUp(fatal: RoomFatal): void {
    if (gaveUp) return
    gaveUp = true
    lastFatal = fatal
    clearReconnectTimer()
    emitFatal(fatal)
    emitConnection(false)
  }

  function tabVisible(): boolean {
    if (typeof document === 'undefined') return true
    return document.visibilityState === 'visible'
  }

  function browserOnline(): boolean {
    if (typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean') return true
    return navigator.onLine
  }

  function noteHold(): void {
    if (everJoined && holdUntil === 0) holdUntil = Date.now() + SEAT_HOLD_MS
  }

  function holdExpired(): boolean {
    return everJoined && holdUntil !== 0 && Date.now() >= holdUntil
  }

  function scheduleReconnect(): void {
    if (closed || gaveUp) return
    noteHold()
    if (holdExpired()) {
      giveUp({ kind: 'stopped', message: STOPPED_MESSAGE })
      return
    }
    if (!tabVisible() || !browserOnline()) return
    attempts += 1
    if (!everJoined && attempts >= FIRST_JOIN_ATTEMPTS) {
      giveUp({ kind: 'unreachable', message: UNREACHABLE_MESSAGE })
      return
    }
    token = token ?? readStoredToken(opts.code)
    clearReconnectTimer()
    const delay = reconnectDelayMs(attempts)
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null
      if (closed || gaveUp) return
      if (!tabVisible() || !browserOnline()) return
      if (holdExpired()) {
        giveUp({ kind: 'stopped', message: STOPPED_MESSAGE })
        return
      }
      attach(transport(opts.url))
    }, delay)
  }

  function handleRaw(data: unknown): void {
    if (typeof data !== 'string') return
    const msg = parseServerMessage(data)
    if (!msg) return
    if (msg.type === 'joined') {
      persistToken(opts.code, msg.token)
      token = msg.token
      everJoined = true
      attempts = 0
      holdUntil = 0
      lastFatal = null
    }
    if (
      msg.type === 'error' &&
      (msg.code === 'room_closed' ||
        msg.code === 'room_not_found' ||
        msg.code === 'update_required')
    ) {
      emit(msg)
      if (msg.code === 'update_required') {
        giveUp({ kind: 'update', message: 'Update available, tap to refresh.' })
      } else if (msg.code === 'room_not_found') {
        giveUp({ kind: 'bad_code', message: msg.message || 'No table with that code.' })
      } else {
        giveUp({ kind: 'closed', message: msg.message || 'This table is closed.' })
      }
      return
    }
    emit(msg)
  }

  function sendHello(socket: WebSocket): void {
    const name = cleanDisplayName(opts.name)
    const hello: ClientMessage = token
      ? { type: 'hello', token, name, protocol: PROTOCOL_VERSION }
      : { type: 'hello', name, protocol: PROTOCOL_VERSION }
    socket.send(JSON.stringify(hello))
  }

  function discardSocket(socket: WebSocket): void {
    socket.onopen = null
    socket.onmessage = null
    socket.onclose = null
    if (socket.readyState !== WS_CLOSED && socket.readyState !== WS_CLOSING) {
      socket.close()
    }
  }

  function attach(socket: WebSocket): void {
    if (!everJoined && !browserOnline()) {
      discardSocket(socket)
      giveUp({ kind: 'unreachable', message: UNREACHABLE_MESSAGE })
      return
    }
    if (ws && ws !== socket) discardSocket(ws)
    ws = socket
    socket.onopen = () => {
      emitConnection(true)
      sendHello(socket)
    }
    socket.onmessage = (ev: { data: unknown }) => {
      handleRaw(ev.data)
    }
    socket.onclose = (ev?: { code?: number }) => {
      emitConnection(false)
      if (closed || gaveUp) return
      if (ws !== socket) return
      if (ev?.code === ROOM_CLOSED_WS_CODE) {
        giveUp({ kind: 'closed', message: 'This table is closed.' })
        return
      }
      scheduleReconnect()
    }
  }

  function dropAndAttach(): void {
    if (closed || gaveUp) return
    clearReconnectTimer()
    const current = ws
    ws = null
    if (current) discardSocket(current)
    attach(transport(opts.url))
  }

  function onVisibility(): void {
    if (closed || gaveUp) return
    if (!tabVisible()) {
      hiddenAt = Date.now()
      clearReconnectTimer()
      return
    }
    const hiddenFor = hiddenAt == null ? 0 : Date.now() - hiddenAt
    hiddenAt = null
    if (hiddenFor >= HIDDEN_REFRESH_MS) {
      dropAndAttach()
      return
    }
    if (ws && (ws.readyState === WS_OPEN || ws.readyState === WS_CONNECTING)) return
    if (reconnectTimer != null) return
    if (!browserOnline()) return
    attach(transport(opts.url))
  }

  function onOffline(): void {
    if (closed || gaveUp) return
    clearReconnectTimer()
    emitConnection(false)
  }

  function onOnline(): void {
    if (closed || gaveUp || !tabVisible()) return
    dropAndAttach()
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
  }

  attach(transport(opts.url))

  return {
    send(msg) {
      if (ws && ws.readyState === WS_OPEN) {
        ws.send(JSON.stringify(msg))
      }
    },
    subscribe(fn) {
      listeners.add(fn)
      return () => {
        listeners.delete(fn)
      }
    },
    subscribeConnection(fn) {
      connectionListeners.add(fn)
      return () => {
        connectionListeners.delete(fn)
      }
    },
    subscribeFatal(fn) {
      fatalListeners.add(fn)
      if (lastFatal) fn(lastFatal)
      return () => {
        fatalListeners.delete(fn)
      }
    },
    retry() {
      if (closed) return
      gaveUp = false
      lastFatal = null
      attempts = 0
      holdUntil = 0
      clearReconnectTimer()
      attach(transport(opts.url))
    },
    close() {
      closed = true
      clearReconnectTimer()
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility)
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('offline', onOffline)
        window.removeEventListener('online', onOnline)
      }
      ws?.close()
    },
  }
}
