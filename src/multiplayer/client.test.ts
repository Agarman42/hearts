import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  ACTION_WAIT_MS,
  connectRoom,
  HELLO_WAIT_MS,
  HIDDEN_REFRESH_MS,
  readStoredToken,
  reconnectDelayMs,
  tokenStorageKey,
  STOPPED_MESSAGE,
  UNREACHABLE_MESSAGE,
  type RoomFatal,
} from './client'
import { SEAT_HOLD_MS } from './seatHold'
import { ROOM_CLOSED_WS_CODE } from './protocol'

class FakeWS {
  static OPEN = 1
  readyState = 1
  sent: string[] = []
  onmessage: ((ev: { data: string }) => void) | null = null
  send(data: string) { this.sent.push(data) }
  close() {}
}

class ScriptedWS {
  static OPEN = 1
  readyState = 0
  sent: string[] = []
  onopen: (() => void) | null = null
  onmessage: ((ev: { data: string }) => void) | null = null
  onclose: ((ev?: { code?: number }) => void) | null = null
  send(data: string) {
    this.sent.push(data)
  }
  close() {
    this.readyState = 3
    this.onclose?.()
  }
  open() {
    this.readyState = 1
    this.onopen?.()
  }
}

describe('connectRoom', () => {
  afterEach(() => {
    localStorage.removeItem(tokenStorageKey('K7QM'))
    sessionStorage.removeItem(tokenStorageKey('K7QM'))
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('sends hello on open and forwards snapshots', () => {
    const ws = new FakeWS()
    const factory = () => ws as unknown as WebSocket
    const client = connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: 'Ada',
      transport: factory,
    })
    const seen: unknown[] = []
    client.subscribe((m) => seen.push(m))
    ws.onmessage?.({ data: JSON.stringify({ type: 'joined', token: 'abc', playerId: 'p0', seat: 0 }) })
    expect(seen[0]).toEqual({ type: 'joined', token: 'abc', playerId: 'p0', seat: 0 })
    client.send({ type: 'vote_fill_ai', approve: true })
    expect(JSON.parse(ws.sent[0]).type).toBe('vote_fill_ai')
  })

  it('sends hello when the socket opens and stores the joined token', () => {
    const ws = new ScriptedWS()
    const client = connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: 'Ada',
      transport: () => ws as unknown as WebSocket,
    })
    ws.open()
    expect(JSON.parse(ws.sent[0])).toEqual({ type: 'hello', name: 'Ada', protocol: 1 })
    ws.onmessage?.({
      data: JSON.stringify({ type: 'joined', token: 'abc', playerId: 'p0', seat: 0 }),
    })
    expect(readStoredToken('K7QM')).toBe('abc')
    expect(localStorage.getItem(tokenStorageKey('K7QM'))).toBe('abc')
    expect(sessionStorage.getItem(tokenStorageKey('K7QM'))).toBe('abc')
    client.close()
  })

  it('reconnects with the stored token after close', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.useFakeTimers()
    const sockets: ScriptedWS[] = []
    const client = connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: 'Ada',
      transport: () => {
        const next = new ScriptedWS()
        sockets.push(next)
        return next as unknown as WebSocket
      },
    })
    sockets[0]!.open()
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ type: 'joined', token: 'tok', playerId: 'p0', seat: 0 }),
    })
    sockets[0]!.readyState = 3
    sockets[0]!.onclose?.()
    vi.advanceTimersByTime(999)
    expect(sockets).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(sockets).toHaveLength(2)
    sockets[1]!.open()
    expect(JSON.parse(sockets[1]!.sent[0]!)).toEqual({
      type: 'hello',
      token: 'tok',
      name: 'Ada',
      protocol: 1,
    })
    client.close()
  })

  it('reconnects immediately on visibilitychange when the socket is down', () => {
    vi.useFakeTimers()
    const listeners = new Map<string, EventListener>()
    const doc = {
      visibilityState: 'visible',
      addEventListener(type: string, fn: EventListener) {
        listeners.set(type, fn)
      },
      removeEventListener(type: string) {
        listeners.delete(type)
      },
    }
    vi.stubGlobal('document', doc)
    const sockets: ScriptedWS[] = []
    const client = connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: 'Ada',
      transport: () => {
        const next = new ScriptedWS()
        sockets.push(next)
        return next as unknown as WebSocket
      },
    })
    sockets[0]!.open()
    sockets[0]!.readyState = 3
    listeners.get('visibilitychange')?.(new Event('visibilitychange'))
    expect(sockets).toHaveLength(2)
    sockets[1]!.open()
    expect(JSON.parse(sockets[1]!.sent[0]!).type).toBe('hello')
    client.close()
    vi.unstubAllGlobals()
  })

  it('gives up quickly when a join never opens', () => {
    vi.useFakeTimers()
    const fatals: RoomFatal[] = []
    const sockets: ScriptedWS[] = []
    const client = connectRoom({
      url: 'ws://test/room/ZZZZ',
      code: 'ZZZZ',
      name: 'Ada',
      transport: () => {
        const next = new ScriptedWS()
        sockets.push(next)
        return next as unknown as WebSocket
      },
    })
    client.subscribeFatal((m) => fatals.push(m))
    sockets[0]!.onclose?.()
    vi.advanceTimersByTime(1000)
    sockets[1]!.onclose?.()
    vi.advanceTimersByTime(2000)
    sockets[2]!.onclose?.()
    expect(fatals[0]?.kind).toBe('unreachable')
    expect(fatals[0]?.message).toBe(UNREACHABLE_MESSAGE)
    expect(fatals[0]?.message).not.toMatch(/code/i)
    expect(sockets.length).toBe(3)
    client.close()
  })

  it('does not open a second socket while the first is still connecting', () => {
    const listeners = new Map<string, EventListener>()
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener(type: string, fn: EventListener) {
        listeners.set(type, fn)
      },
      removeEventListener(type: string) {
        listeners.delete(type)
      },
    })
    const sockets: ScriptedWS[] = []
    const client = connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: 'Ada',
      transport: () => {
        const next = new ScriptedWS()
        sockets.push(next)
        return next as unknown as WebSocket
      },
    })
    expect(sockets[0]!.readyState).toBe(0)
    listeners.get('visibilitychange')?.(new Event('visibilitychange'))
    expect(sockets).toHaveLength(1)
    client.close()
  })

  it('waits at least a second and grows the wait', () => {
    expect(reconnectDelayMs(1, () => 0)).toBe(1000)
    expect(reconnectDelayMs(2, () => 0)).toBe(2000)
    expect(reconnectDelayMs(3, () => 0)).toBe(4000)
    expect(reconnectDelayMs(1, () => 0.99)).toBeGreaterThanOrEqual(1000)
    expect(reconnectDelayMs(1, () => 0.99)).toBeLessThan(1300)
  })

  it('does not open another socket while a retry is already waiting', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.useFakeTimers()
    const listeners = new Map<string, EventListener>()
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener(type: string, fn: EventListener) {
        listeners.set(type, fn)
      },
      removeEventListener(type: string) {
        listeners.delete(type)
      },
    })
    const sockets: ScriptedWS[] = []
    const client = connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: 'Ada',
      transport: () => {
        const next = new ScriptedWS()
        sockets.push(next)
        return next as unknown as WebSocket
      },
    })
    sockets[0]!.open()
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ type: 'joined', token: 'tok', playerId: 'p0', seat: 0 }),
    })
    sockets[0]!.readyState = 3
    sockets[0]!.onclose?.()
    vi.advanceTimersByTime(200)
    listeners.get('visibilitychange')?.(new Event('visibilitychange'))
    expect(sockets).toHaveLength(1)
    vi.advanceTimersByTime(800)
    expect(sockets).toHaveLength(2)
    client.close()
  })

  it('stops and asks for a refresh when the hello protocol is unsupported', () => {
    const fatals: RoomFatal[] = []
    const sockets: ScriptedWS[] = []
    const client = connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: 'Ada',
      transport: () => {
        const next = new ScriptedWS()
        sockets.push(next)
        return next as unknown as WebSocket
      },
    })
    client.subscribeFatal((m) => fatals.push(m))
    sockets[0]!.open()
    sockets[0]!.onmessage?.({
      data: JSON.stringify({
        type: 'error',
        code: 'update_required',
        message: 'Update available, tap to refresh.',
      }),
    })
    expect(fatals[0]).toEqual({
      kind: 'update',
      message: 'Update available, tap to refresh.',
    })
    sockets[0]!.readyState = 3
    sockets[0]!.onclose?.()
    expect(sockets).toHaveLength(1)
    client.close()
  })

  it('stops for good when the room closes, even if the tab becomes visible', () => {
    const listeners = new Map<string, EventListener>()
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener(type: string, fn: EventListener) {
        listeners.set(type, fn)
      },
      removeEventListener(type: string) {
        listeners.delete(type)
      },
    })
    const fatals: RoomFatal[] = []
    const sockets: ScriptedWS[] = []
    const client = connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: 'Ada',
      transport: () => {
        const next = new ScriptedWS()
        sockets.push(next)
        return next as unknown as WebSocket
      },
    })
    client.subscribeFatal((m) => fatals.push(m))
    sockets[0]!.open()
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ type: 'error', code: 'room_closed', message: 'This table is closed.' }),
    })
    expect(fatals[0]?.message).toMatch(/closed/i)
    sockets[0]!.readyState = 3
    sockets[0]!.onclose?.({ code: ROOM_CLOSED_WS_CODE })
    listeners.get('visibilitychange')?.(new Event('visibilitychange'))
    expect(sockets).toHaveLength(1)
    client.close()
  })

  it('stops on the room-closed socket code alone', () => {
    const listeners = new Map<string, EventListener>()
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener(type: string, fn: EventListener) {
        listeners.set(type, fn)
      },
      removeEventListener(type: string) {
        listeners.delete(type)
      },
    })
    const fatals: RoomFatal[] = []
    const sockets: ScriptedWS[] = []
    const client = connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: 'Ada',
      transport: () => {
        const next = new ScriptedWS()
        sockets.push(next)
        return next as unknown as WebSocket
      },
    })
    client.subscribeFatal((m) => fatals.push(m))
    sockets[0]!.open()
    sockets[0]!.readyState = 3
    sockets[0]!.onclose?.({ code: ROOM_CLOSED_WS_CODE })
    listeners.get('visibilitychange')?.(new Event('visibilitychange'))
    expect(fatals[0]?.message).toMatch(/closed/i)
    expect(sockets).toHaveLength(1)
    client.close()
  })

  it('tells the table the room is missing and does not retry when the tab returns', () => {
    const listeners = new Map<string, EventListener>()
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener(type: string, fn: EventListener) {
        listeners.set(type, fn)
      },
      removeEventListener(type: string) {
        listeners.delete(type)
      },
    })
    const seen: unknown[] = []
    const fatals: RoomFatal[] = []
    const sockets: ScriptedWS[] = []
    const client = connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: 'Ada',
      transport: () => {
        const next = new ScriptedWS()
        sockets.push(next)
        return next as unknown as WebSocket
      },
    })
    client.subscribe((m) => seen.push(m))
    client.subscribeFatal((m) => fatals.push(m))
    sockets[0]!.open()
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ type: 'error', code: 'room_not_found', message: 'No table with that code.' }),
    })
    expect(seen[0]).toMatchObject({ type: 'error', code: 'room_not_found' })
    expect(fatals[0]?.kind).toBe('bad_code')
    expect(fatals[0]?.message).toMatch(/code/i)
    sockets[0]!.readyState = 3
    sockets[0]!.onclose?.()
    listeners.get('visibilitychange')?.(new Event('visibilitychange'))
    expect(sockets).toHaveLength(1)
    client.close()
  })

  it('does not reset the retry count when the socket opens before a join', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.useFakeTimers()
    const sockets: ScriptedWS[] = []
    const client = connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: 'Ada',
      transport: () => {
        const next = new ScriptedWS()
        sockets.push(next)
        return next as unknown as WebSocket
      },
    })
    sockets[0]!.open()
    sockets[0]!.readyState = 3
    sockets[0]!.onclose?.()
    vi.advanceTimersByTime(1000)
    expect(sockets).toHaveLength(2)
    sockets[1]!.open()
    sockets[1]!.readyState = 3
    sockets[1]!.onclose?.()
    vi.advanceTimersByTime(1999)
    expect(sockets).toHaveLength(2)
    vi.advanceTimersByTime(1)
    expect(sockets).toHaveLength(3)
    client.close()
  })

  function installBrowser() {
    const windowListeners = new Map<string, EventListener>()
    const docListeners = new Map<string, EventListener>()
    const doc = {
      visibilityState: 'visible' as DocumentVisibilityState,
      addEventListener(type: string, fn: EventListener) {
        docListeners.set(type, fn)
      },
      removeEventListener(type: string) {
        docListeners.delete(type)
      },
    }
    vi.stubGlobal('document', doc)
    vi.stubGlobal('window', {
      addEventListener(type: string, fn: EventListener) {
        windowListeners.set(type, fn)
      },
      removeEventListener(type: string) {
        windowListeners.delete(type)
      },
    })
    vi.stubGlobal('navigator', { onLine: true })
    return { doc, windowListeners, docListeners }
  }

  function room(sockets: ScriptedWS[]) {
    return connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: 'Ada',
      transport: () => {
        const next = new ScriptedWS()
        sockets.push(next)
        return next as unknown as WebSocket
      },
    })
  }

  it('says the server is unreachable when a join starts offline', () => {
    installBrowser()
    vi.stubGlobal('navigator', { onLine: false })
    const fatals: RoomFatal[] = []
    const sockets: ScriptedWS[] = []
    const client = room(sockets)
    client.subscribeFatal((fatal) => fatals.push(fatal))
    expect(fatals[0]?.kind).toBe('unreachable')
    expect(fatals[0]?.message).toBe(UNREACHABLE_MESSAGE)
    expect(sockets).toHaveLength(1)
    client.close()
  })

  it('marks the link down as soon as the browser goes offline', () => {
    const { windowListeners } = installBrowser()
    const states: boolean[] = []
    const sockets: ScriptedWS[] = []
    const client = room(sockets)
    client.subscribeConnection((ok) => states.push(ok))
    sockets[0]!.open()
    windowListeners.get('offline')?.(new Event('offline'))
    expect(states[states.length - 1]).toBe(false)
    expect(sockets).toHaveLength(1)
    expect(sockets[0]!.readyState).toBe(3)
    client.close()
  })

  it('probes a table before a name is chosen, then sits down', () => {
    const ws = new ScriptedWS()
    const client = connectRoom({
      url: 'ws://test/room/K7QM',
      code: 'K7QM',
      name: '',
      transport: () => ws as unknown as WebSocket,
    })
    ws.open()
    expect(JSON.parse(ws.sent[0] ?? '{}').type).toBe('ping')
    ws.onmessage?.({ data: JSON.stringify({ type: 'pong', t: Date.now() }) })
    client.identify('Ada')
    expect(JSON.parse(ws.sent[ws.sent.length - 1] ?? '{}')).toEqual({
      type: 'hello',
      name: 'Ada',
      protocol: 1,
    })
    client.close()
  })

  it('answers a resume probe with the measured round trip', () => {
    vi.useFakeTimers()
    const { windowListeners } = installBrowser()
    const sockets: ScriptedWS[] = []
    const seen: number[] = []
    const client = room(sockets)
    client.subscribeLatency((ms) => seen.push(ms))
    sockets[0]!.open()
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ type: 'joined', token: 'tok', playerId: 'p0', seat: 0 }),
    })
    windowListeners.get('pageshow')?.(new Event('pageshow'))
    const ping = JSON.parse(sockets[0]!.sent[sockets[0]!.sent.length - 1] ?? '{}') as {
      type?: string
      t?: number
    }
    expect(ping.type).toBe('ping')
    sockets[0]!.onmessage?.({ data: JSON.stringify({ type: 'pong', t: ping.t }) })
    expect(seen.length).toBeGreaterThan(0)
    client.close()
  })

  it('drops an open socket when the browser comes back online', () => {
    const { windowListeners } = installBrowser()
    const sockets: ScriptedWS[] = []
    const client = room(sockets)
    sockets[0]!.open()
    windowListeners.get('online')?.(new Event('online'))
    expect(sockets).toHaveLength(2)
    expect(sockets[0]!.readyState).toBe(3)
    client.close()
  })

  it('drops an open socket after the tab was hidden for 20 seconds', () => {
    vi.useFakeTimers()
    const { doc, docListeners } = installBrowser()
    const sockets: ScriptedWS[] = []
    const client = room(sockets)
    sockets[0]!.open()
    doc.visibilityState = 'hidden'
    docListeners.get('visibilitychange')?.(new Event('visibilitychange'))
    vi.advanceTimersByTime(HIDDEN_REFRESH_MS)
    doc.visibilityState = 'visible'
    docListeners.get('visibilitychange')?.(new Event('visibilitychange'))
    expect(sockets).toHaveLength(2)
    client.close()
  })

  it('keeps an open socket across a short hide', () => {
    vi.useFakeTimers()
    const { doc, docListeners } = installBrowser()
    const sockets: ScriptedWS[] = []
    const client = room(sockets)
    sockets[0]!.open()
    doc.visibilityState = 'hidden'
    docListeners.get('visibilitychange')?.(new Event('visibilitychange'))
    vi.advanceTimersByTime(1000)
    doc.visibilityState = 'visible'
    docListeners.get('visibilitychange')?.(new Event('visibilitychange'))
    expect(sockets).toHaveLength(1)
    client.close()
  })

  it('does not back off while the tab is hidden', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.useFakeTimers()
    const { doc, docListeners } = installBrowser()
    const sockets: ScriptedWS[] = []
    const client = room(sockets)
    sockets[0]!.open()
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ type: 'joined', token: 'tok', playerId: 'p0', seat: 0 }),
    })
    sockets[0]!.readyState = 3
    sockets[0]!.onclose?.()
    doc.visibilityState = 'hidden'
    docListeners.get('visibilitychange')?.(new Event('visibilitychange'))
    vi.advanceTimersByTime(60_000)
    expect(sockets).toHaveLength(1)
    doc.visibilityState = 'visible'
    docListeners.get('visibilitychange')?.(new Event('visibilitychange'))
    expect(sockets).toHaveLength(2)
    client.close()
  })

  it('does not back off while the browser is offline', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.useFakeTimers()
    installBrowser()
    vi.stubGlobal('navigator', { onLine: false })
    const sockets: ScriptedWS[] = []
    const client = room(sockets)
    sockets[0]!.open()
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ type: 'joined', token: 'tok', playerId: 'p0', seat: 0 }),
    })
    sockets[0]!.readyState = 3
    sockets[0]!.onclose?.()
    vi.advanceTimersByTime(60_000)
    expect(sockets).toHaveLength(1)
    client.close()
  })

  it('keeps trying until the seat hold ends, not after 8 attempts', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.useFakeTimers()
    installBrowser()
    const fatals: RoomFatal[] = []
    const sockets: ScriptedWS[] = []
    const client = room(sockets)
    client.subscribeFatal((fatal) => fatals.push(fatal))
    sockets[0]!.open()
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ type: 'joined', token: 'tok', playerId: 'p0', seat: 0 }),
    })
    sockets[0]!.readyState = 3
    sockets[0]!.onclose?.()
    let guard = 0
    while (fatals.length === 0 && guard < 40) {
      vi.advanceTimersByTime(30_000)
      const latest = sockets[sockets.length - 1]
      if (latest && latest.readyState !== 3) latest.onclose?.()
      guard += 1
    }
    expect(fatals[0]?.kind).toBe('stopped')
    expect(fatals[0]?.message).toBe(STOPPED_MESSAGE)
    expect(sockets.length).toBeGreaterThan(8)
    expect(SEAT_HOLD_MS).toBe(5 * 60_000 + 15_000)
    client.close()
  })

  it('retries with one fresh socket after it has given up', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)
    vi.useFakeTimers()
    const fatals: RoomFatal[] = []
    const sockets: ScriptedWS[] = []
    const client = room(sockets)
    client.subscribeFatal((fatal) => fatals.push(fatal))
    sockets[0]!.onclose?.()
    vi.advanceTimersByTime(1000)
    sockets[1]!.onclose?.()
    vi.advanceTimersByTime(2000)
    sockets[2]!.onclose?.()
    expect(fatals[0]?.kind).toBe('unreachable')
    client.retry()
    expect(sockets).toHaveLength(4)
    client.close()
  })

  it('opens a fresh socket when hello gets no reply', () => {
    vi.useFakeTimers()
    const sockets: ScriptedWS[] = []
    const client = room(sockets)
    sockets[0]!.open()
    expect(JSON.parse(sockets[0]!.sent[0] ?? '{}').type).toBe('hello')
    vi.advanceTimersByTime(HELLO_WAIT_MS)
    expect(sockets).toHaveLength(2)
    client.close()
  })

  it('reconnects when a seated action gets no reply', () => {
    vi.useFakeTimers()
    const sockets: ScriptedWS[] = []
    const client = room(sockets)
    sockets[0]!.open()
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ type: 'joined', token: 'tok', playerId: 'p0', seat: 0 }),
    })
    client.send({ type: 'set_ready', ready: true })
    vi.advanceTimersByTime(ACTION_WAIT_MS)
    expect(sockets).toHaveLength(2)
    client.close()
  })

  it('does not drop the socket when a reply arrives before the action wait is armed', () => {
    vi.useFakeTimers()
    const sockets: ScriptedWS[] = []
    const client = room(sockets)
    sockets[0]!.open()
    sockets[0]!.onmessage?.({
      data: JSON.stringify({ type: 'joined', token: 'tok', playerId: 'p0', seat: 0 }),
    })
    const original = sockets[0]!.send.bind(sockets[0]!)
    sockets[0]!.send = (data: string) => {
      original(data)
      sockets[0]!.onmessage?.({
        data: JSON.stringify({ type: 'lobby', lobby: { code: 'K7QM' } }),
      })
    }
    client.send({ type: 'set_ready', ready: true })
    vi.advanceTimersByTime(ACTION_WAIT_MS)
    expect(sockets).toHaveLength(1)
    client.close()
  })
})
