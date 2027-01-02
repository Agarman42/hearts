import { afterEach, describe, expect, it, vi } from 'vitest'
import { ROOM_CLOSED_WS_CODE } from '../src/multiplayer/protocol'
import { RoomDurableObject } from './room'

class FakeSocket {
  sent: string[] = []
  closeCode: number | null = null
  closeReason = ''
  readyState = 1
  attachment: { playerId?: string } = {}
  send(data: string) {
    this.sent.push(data)
  }
  close(code?: number, reason?: string) {
    this.closeCode = code ?? null
    this.closeReason = reason ?? ''
  }
  serializeAttachment(value: { playerId?: string }) {
    this.attachment = value
  }
  deserializeAttachment() {
    return this.attachment
  }
}

function harness(disabled = '0') {
  const stored = new Map<string, unknown>()
  const sockets: FakeSocket[] = []
  const flags = { deletedAll: false, deletedAlarm: false }
  const storage = {
    async get<T>(key: string): Promise<T | undefined> {
      return stored.get(key) as T | undefined
    },
    async put(key: string, value: unknown) {
      stored.set(key, value)
    },
    async delete(key: string) {
      stored.delete(key)
    },
    async deleteAll() {
      flags.deletedAll = true
      stored.clear()
    },
    async deleteAlarm() {
      flags.deletedAlarm = true
    },
    async setAlarm() {},
  }
  const room = new RoomDurableObject(
    {
      storage,
      id: { name: 'K7QM', toString: () => 'K7QM' },
      acceptWebSocket(ws: WebSocket) {
        sockets.push(ws as unknown as FakeSocket)
      },
      getWebSockets: () => sockets as unknown as WebSocket[],
    },
    {
      ROOMS_DISABLED: disabled,
      ROOM: {
        idFromName: () => 'unused',
        get: () => {
          throw new Error('no stub')
        },
      },
    },
  )
  return { room, stored, sockets, flags, storage }
}

describe('room guard', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('answers a missing room on the socket instead of a failed upgrade', async () => {
    const pair = {
      0: {},
      1: new FakeSocket(),
    }
    vi.stubGlobal('WebSocketPair', function WebSocketPair(this: typeof pair) {
      return pair
    })
    const { room, sockets, stored, flags } = harness()
    // Node's Response rejects status 101. The throw is after the socket is accepted.
    await expect(
      room.fetch(new Request('https://room/room/ZZZZ', { headers: { Upgrade: 'websocket' } })),
    ).rejects.toThrow(/status/)
    expect(sockets).toHaveLength(1)
    expect(stored.has('session')).toBe(false)
    await room.webSocketMessage(
      sockets[0] as unknown as WebSocket,
      JSON.stringify({ type: 'hello', name: 'Ada', protocol: 1 }),
    )
    const sent = sockets[0]?.sent[0] ?? ''
    expect(JSON.parse(sent)).toMatchObject({
      type: 'error',
      code: 'room_not_found',
      message: 'No table with that code.',
    })
    expect(sockets[0]?.closeCode).toBe(1000)
    expect(sockets[0]?.closeCode).not.toBe(ROOM_CLOSED_WS_CODE)
    expect(flags.deletedAlarm).toBe(false)
  })

  it('answers a ping on a live room and refuses a ping when the room is missing', async () => {
    const pair = {
      0: {},
      1: new FakeSocket(),
    }
    vi.stubGlobal('WebSocketPair', function WebSocketPair(this: typeof pair) {
      return pair
    })
    const missing = harness()
    await expect(
      missing.room.fetch(new Request('https://room/room/ZZZZ', { headers: { Upgrade: 'websocket' } })),
    ).rejects.toThrow(/status/)
    await missing.room.webSocketMessage(
      missing.sockets[0] as unknown as WebSocket,
      JSON.stringify({ type: 'ping', t: 42 }),
    )
    expect(JSON.parse(missing.sockets[0]?.sent[0] ?? '')).toMatchObject({
      type: 'error',
      code: 'room_not_found',
    })

    const live = harness()
    const created = await live.room.fetch(
      new Request('https://room/create', {
        method: 'POST',
        body: JSON.stringify({ code: 'K7QM', gameId: 'hearts', name: 'Ada' }),
      }),
    )
    expect(created.status).toBe(200)
    live.sockets.push(new FakeSocket())
    await live.room.webSocketMessage(
      live.sockets[0] as unknown as WebSocket,
      JSON.stringify({ type: 'ping', t: 42 }),
    )
    expect(JSON.parse(live.sockets[0]?.sent[0] ?? '')).toEqual({ type: 'pong', t: 42 })
  })

  it('logs the room id on an alarm', async () => {
    const lines: string[] = []
    vi.spyOn(console, 'log').mockImplementation((line?: unknown) => {
      lines.push(String(line))
    })
    const { room, flags } = harness()
    await room.alarm()
    expect(flags.deletedAlarm).toBe(true)
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({ source: 'room', event: 'alarm', roomId: 'K7QM' })
  })

  it('closes sockets, clears storage, and deletes the alarm when alarms come too fast', async () => {
    const { room, stored, sockets, flags } = harness()
    let now = 1_700_000_000_000
    vi.spyOn(Date, 'now').mockImplementation(() => now)
    const created = await room.fetch(
      new Request('https://room/create', {
        method: 'POST',
        body: JSON.stringify({ code: 'K7QM', gameId: 'hearts', name: 'Ada' }),
      }),
    )
    expect(created.status).toBe(200)
    sockets.push(new FakeSocket())

    for (let i = 0; i < 70 && !flags.deletedAll; i++) {
      now += 250
      await room.alarm()
    }

    expect(flags.deletedAll).toBe(true)
    expect(flags.deletedAlarm).toBe(true)
    expect(stored.has('session')).toBe(false)
    expect(sockets[0]?.closeCode).toBe(ROOM_CLOSED_WS_CODE)
    expect(sockets[0]?.closeReason).toBe('room closed')
    expect(sockets[0]?.sent[0]).toContain('room_closed')
  })

  it('refuses a paused room without keeping its alarm', async () => {
    const { room, flags, sockets } = harness('1')
    sockets.push(new FakeSocket())
    const res = await room.fetch(new Request('https://room/create', { method: 'POST', body: '{}' }))
    expect(res.status).toBe(503)
    await room.alarm()
    expect(flags.deletedAll).toBe(true)
    expect(flags.deletedAlarm).toBe(true)
    expect(sockets[0]?.closeCode).toBe(ROOM_CLOSED_WS_CODE)
  })

  it('skips a closed socket and still delivers when send throws', async () => {
    const { room, sockets } = harness()
    const created = await room.fetch(
      new Request('https://room/create', {
        method: 'POST',
        body: JSON.stringify({ code: 'K7QM', gameId: 'hearts', name: 'Ada' }),
      }),
    )
    expect(created.status).toBe(200)
    const body = (await created.json()) as { token: string }
    const host = new FakeSocket()
    const guest = new FakeSocket()
    sockets.push(host, guest)
    await room.webSocketMessage(
      host as unknown as WebSocket,
      JSON.stringify({ type: 'hello', token: body.token, name: 'Ada', protocol: 1 }),
    )
    await room.webSocketMessage(
      guest as unknown as WebSocket,
      JSON.stringify({ type: 'hello', name: 'Ben', protocol: 1 }),
    )
    const joined = guest.sent
      .map((raw) => JSON.parse(raw) as { type?: string; token?: string })
      .find((msg) => msg.type === 'joined')
    expect(joined?.token).toBeTruthy()

    let hostCalls = 0
    host.send = () => {
      hostCalls += 1
      throw new Error('Can\'t call WebSocket send() after close()')
    }
    const helloAgain = JSON.stringify({
      type: 'hello',
      token: joined!.token,
      name: 'Ben',
      protocol: 1,
    })
    const guestBefore = guest.sent.length
    await expect(
      room.webSocketMessage(guest as unknown as WebSocket, helloAgain),
    ).resolves.toBeUndefined()
    expect(hostCalls).toBeGreaterThan(0)
    expect(guest.sent.length).toBeGreaterThan(guestBefore)

    hostCalls = 0
    host.readyState = 3
    const guestMid = guest.sent.length
    await expect(
      room.webSocketMessage(guest as unknown as WebSocket, helloAgain),
    ).resolves.toBeUndefined()
    expect(hostCalls).toBe(0)
    expect(guest.sent.length).toBeGreaterThan(guestMid)
  })

  it('deletes the alarm again when clearing storage throws', async () => {
    const { room, flags, storage } = harness('1')
    let alarmDeletes = 0
    storage.deleteAlarm = async () => {
      alarmDeletes += 1
      flags.deletedAlarm = true
    }
    storage.deleteAll = async () => {
      flags.deletedAll = true
      throw new Error('storage busy')
    }
    await expect(room.alarm()).rejects.toThrow(/storage busy/)
    expect(alarmDeletes).toBe(2)
    expect(flags.deletedAlarm).toBe(true)
  })
})
