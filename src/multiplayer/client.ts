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
/** Socket opened but hello never got a joined or error reply. */
export const HELLO_WAIT_MS = 8_000
/** A seated action got no snapshot, lobby, or error. */
export const ACTION_WAIT_MS = 8_000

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
  subscribeLatency(fn: (ms: number) => void): () => void
  /** Sit down after a probe, once the player has chosen a name. */
  identify(name: string): void
  /** One fresh attach after the client has stopped. */
  retry(): void
  close(): void
}

function readyToSit(name: string): boolean {
  const trimmed = name.trim()
  return trimmed.length > 0 && trimmed !== 'You'
}

const QUEUE_CAP = 8
const PROBE_MS = 3000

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
  const latencyListeners = new Set<(ms: number) => void>()
  const outbound: ClientMessage[] = []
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
  let helloSentAt = 0
  let probeTimer: ReturnType<typeof setTimeout> | null = null
  let helloTimer: ReturnType<typeof setTimeout> | null = null
  let actionTimer: ReturnType<typeof setTimeout> | null = null
  let joinedThisSocket = false
  let helloName = opts.name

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

  function emitLatency(ms: number): void {
    for (const fn of latencyListeners) fn(ms)
  }

  function clearProbe(): void {
    if (probeTimer != null) {
      clearTimeout(probeTimer)
      probeTimer = null
    }
  }

  function clearHelloWait(): void {
    if (helloTimer != null) {
      clearTimeout(helloTimer)
      helloTimer = null
    }
  }

  function clearActionWait(): void {
    if (actionTimer != null) {
      clearTimeout(actionTimer)
      actionTimer = null
    }
  }

  function flushOutbound(): void {
    if (!ws || ws.readyState !== WS_OPEN || !joinedThisSocket) return
    if (outbound.length === 0) return
    armActionWait()
    while (outbound.length > 0) {
      const next = outbound.shift()
      if (next) ws.send(JSON.stringify(next))
    }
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
    const probing = probeTimer != null
    clearProbe()
    if (msg.type === 'pong') {
      if (typeof msg.t === 'number') emitLatency(Math.max(0, Date.now() - msg.t))
      emit(msg)
      return
    }
    // An older Worker answers ping with unknown_action. The socket is still live.
    if (probing && msg.type === 'error' && msg.code === 'unknown_action') {
      return
    }
    clearHelloWait()
    clearActionWait()
    if (msg.type === 'joined') {
      persistToken(opts.code, msg.token)
      token = msg.token
      everJoined = true
      joinedThisSocket = true
      attempts = 0
      holdUntil = 0
      lastFatal = null
      if (helloSentAt > 0) emitLatency(Math.max(0, Date.now() - helloSentAt))
      flushOutbound()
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
        giveUp({
          kind: 'bad_code',
          message: 'No table with that code. Check the invite, or ask for a new one.',
        })
      } else {
        giveUp({ kind: 'closed', message: 'This table has closed. Ask for a new invite.' })
      }
      return
    }
    emit(msg)
  }

  function sendHello(socket: WebSocket): void {
    const name = cleanDisplayName(helloName)
    const hello: ClientMessage = token
      ? { type: 'hello', token, name, protocol: PROTOCOL_VERSION }
      : { type: 'hello', name, protocol: PROTOCOL_VERSION }
    helloSentAt = Date.now()
    socket.send(JSON.stringify(hello))
    armHelloWait()
  }

  function armHelloWait(): void {
    clearHelloWait()
    helloTimer = setTimeout(() => {
      helloTimer = null
      if (closed || gaveUp || joinedThisSocket) return
      if (!tabVisible() || !browserOnline()) return
      if (!everJoined) {
        attempts += 1
        if (attempts >= FIRST_JOIN_ATTEMPTS) {
          giveUp({ kind: 'unreachable', message: UNREACHABLE_MESSAGE })
          return
        }
      }
      dropAndAttach()
    }, HELLO_WAIT_MS)
  }

  function armActionWait(): void {
    if (!joinedThisSocket || actionTimer != null) return
    actionTimer = setTimeout(() => {
      actionTimer = null
      if (closed || gaveUp) return
      if (!tabVisible() || !browserOnline()) return
      dropAndAttach()
    }, ACTION_WAIT_MS)
  }

  function greet(socket: WebSocket): void {
    if (readyToSit(helloName) || token) {
      sendHello(socket)
      return
    }
    probeOpenSocket()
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
    joinedThisSocket = false
    clearHelloWait()
    clearActionWait()
    socket.onopen = () => {
      emitConnection(true)
      greet(socket)
    }
    socket.onmessage = (ev: { data: unknown }) => {
      handleRaw(ev.data)
    }
    socket.onclose = (ev?: { code?: number }) => {
      emitConnection(false)
      if (closed || gaveUp) return
      if (ws !== socket) return
      if (ev?.code === ROOM_CLOSED_WS_CODE) {
        giveUp({ kind: 'closed', message: 'This table has closed. Ask for a new invite.' })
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

  function probeOpenSocket(): void {
    if (!ws || ws.readyState !== WS_OPEN) return
    clearProbe()
    const t = Date.now()
    try {
      ws.send(JSON.stringify({ type: 'ping', t }))
    } catch {
      dropAndAttach()
      return
    }
    probeTimer = setTimeout(() => {
      probeTimer = null
      if (closed || gaveUp) return
      dropAndAttach()
    }, PROBE_MS)
  }

  function resumeLink(): void {
    if (closed || gaveUp) return
    if (!tabVisible() || !browserOnline()) return
    if (ws && ws.readyState === WS_OPEN) {
      probeOpenSocket()
      return
    }
    if (ws && ws.readyState === WS_CONNECTING) return
    if (reconnectTimer != null) return
    dropAndAttach()
  }

  function onVisibility(): void {
    if (closed || gaveUp) return
    if (!tabVisible()) {
      hiddenAt = Date.now()
      clearReconnectTimer()
      clearProbe()
      clearHelloWait()
      clearActionWait()
      return
    }
    const hiddenFor = hiddenAt == null ? 0 : Date.now() - hiddenAt
    hiddenAt = null
    if (hiddenFor >= HIDDEN_REFRESH_MS) {
      dropAndAttach()
      return
    }
    resumeLink()
    if (ws && ws.readyState === WS_OPEN && !joinedThisSocket && (readyToSit(helloName) || token)) {
      armHelloWait()
    }
  }

  function onPageShow(): void {
    resumeLink()
  }

  function onFreeze(): void {
    if (closed || gaveUp) return
    hiddenAt = Date.now()
    clearReconnectTimer()
    clearProbe()
    clearHelloWait()
    clearActionWait()
  }

  function onOffline(): void {
    if (closed || gaveUp) return
    clearReconnectTimer()
    clearProbe()
    clearHelloWait()
    clearActionWait()
    emitConnection(false)
    const current = ws
    ws = null
    joinedThisSocket = false
    if (current) discardSocket(current)
  }

  function onOnline(): void {
    if (closed || gaveUp || !tabVisible()) return
    dropAndAttach()
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('freeze', onFreeze)
    document.addEventListener('resume', onPageShow)
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('offline', onOffline)
    window.addEventListener('online', onOnline)
    window.addEventListener('pageshow', onPageShow)
  }

  attach(transport(opts.url))

  return {
    send(msg) {
      if (msg.type === 'hello' || msg.type === 'ping') {
        if (ws && ws.readyState === WS_OPEN) ws.send(JSON.stringify(msg))
        return
      }
      if (ws && ws.readyState === WS_OPEN && joinedThisSocket) {
        armActionWait()
        ws.send(JSON.stringify(msg))
        return
      }
      if (!everJoined || gaveUp || closed) return
      if (outbound.length >= QUEUE_CAP) outbound.shift()
      outbound.push(msg)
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
    subscribeLatency(fn) {
      latencyListeners.add(fn)
      return () => {
        latencyListeners.delete(fn)
      }
    },
    identify(name) {
      helloName = name
      if (!readyToSit(helloName) && !token) return
      if (ws && ws.readyState === WS_OPEN && !joinedThisSocket) sendHello(ws)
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
      clearProbe()
      clearHelloWait()
      clearActionWait()
      outbound.length = 0
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility)
        document.removeEventListener('freeze', onFreeze)
        document.removeEventListener('resume', onPageShow)
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('offline', onOffline)
        window.removeEventListener('online', onOnline)
        window.removeEventListener('pageshow', onPageShow)
      }
      ws?.close()
    },
  }
}
