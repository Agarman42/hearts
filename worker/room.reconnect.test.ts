import { afterEach, describe, expect, it, vi } from 'vitest'
import { RoomDurableObject } from './room'

class FakeSocket {
  sent: string[] = []
  closeCode: number | null = null
  readyState = 1
  attachment: { playerId?: string } = {}
  send(data: string) {
    this.sent.push(data)
  }
  close(code?: number) {
    this.closeCode = code ?? null
  }
  serializeAttachment(value: { playerId?: string }) {
    this.attachment = value
  }
  deserializeAttachment() {
    return this.attachment
  }
  lastLobby() {
    for (let i = this.sent.length - 1; i >= 0; i--) {
      const msg = JSON.parse(this.sent[i] ?? '{}') as {
        type?: string
        lobby?: { chairs: Record<string, { playerId: string; connected: boolean } | null> }
      }
      if (msg.type === 'lobby') return msg.lobby ?? null
    }
    return null
  }
}

function harness() {
  const stored = new Map<string, unknown>()
  const sockets: FakeSocket[] = []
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
      stored.clear()
    },
    async deleteAlarm() {},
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
      ROOMS_DISABLED: '0',
      ROOM: {
        idFromName: () => 'unused',
        get: () => {
          throw new Error('no stub')
        },
      },
    },
  )
  return { room, sockets }
}

async function openSocket(room: RoomDurableObject, sockets: FakeSocket[]) {
  const pair = { 0: {}, 1: new FakeSocket() }
  vi.stubGlobal('WebSocketPair', function WebSocketPair(this: typeof pair) {
    return pair
  })
  await expect(
    room.fetch(new Request('https://room/room/K7QM', { headers: { Upgrade: 'websocket' } })),
  ).rejects.toThrow(/status/)
  return sockets[sockets.length - 1]!
}

describe('room reconnect sockets', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('keeps a player connected when an old socket closes after they already rejoined', async () => {
    const { room, sockets } = harness()
    const created = await room.fetch(
      new Request('https://room/create', {
        method: 'POST',
        body: JSON.stringify({ code: 'K7QM', gameId: 'hearts', name: 'Ada' }),
      }),
    )
    expect(created.status).toBe(200)
    const body = (await created.json()) as { token: string }

    const host = await openSocket(room, sockets)
    await room.webSocketMessage(
      host as unknown as WebSocket,
      JSON.stringify({ type: 'hello', token: body.token, name: 'Ada', protocol: 1 }),
    )
    const guest = await openSocket(room, sockets)
    await room.webSocketMessage(
      guest as unknown as WebSocket,
      JSON.stringify({ type: 'hello', name: 'Ben', protocol: 1 }),
    )
    const guestJoined = guest.sent
      .map((raw) => JSON.parse(raw) as { type?: string; token?: string; playerId?: string })
      .find((msg) => msg.type === 'joined')
    expect(guestJoined?.token).toBeTruthy()

    await room.webSocketMessage(host as unknown as WebSocket, JSON.stringify({ type: 'start' }))

    const guestAgain = await openSocket(room, sockets)
    await room.webSocketMessage(
      guestAgain as unknown as WebSocket,
      JSON.stringify({
        type: 'hello',
        token: guestJoined!.token,
        name: 'Ben',
        protocol: 1,
      }),
    )
    await room.webSocketClose(guest as unknown as WebSocket, 1000, 'replaced', true)

    const lobby = host.lastLobby()
    const chair = lobby
      ? Object.values(lobby.chairs).find((occ) => occ?.playerId === guestJoined!.playerId)
      : null
    expect(chair?.connected).toBe(true)
    expect(guest.closeCode).toBe(1000)
  })
})
