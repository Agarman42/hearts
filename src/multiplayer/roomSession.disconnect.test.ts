import { describe, expect, it } from 'vitest'
import type { Seat } from '../core/types'
import type { GameId } from '../games/registry'
import { getLegalForHuman } from '../games/spades/engine'
import { RoomSession } from './roomSession'
import { SEAT_HOLD_MS } from './seatHold'

function startSeated(gameId: GameId) {
  const room = RoomSession.create({
    code: 'K7QM',
    gameId,
    hostId: 'p0',
    hostName: 'Ada',
  })
  room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
  const hello = room.handle('p1', { type: 'hello', name: 'Ben' }, 0)
  const joined = hello.to.find((m) => m.msg.type === 'joined')
  if (joined?.msg.type !== 'joined' || joined.msg.seat == null) throw new Error('no seat')
  room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
  room.handle('p1', { type: 'vote_fill_ai', approve: true }, 0)
  room.handle('p0', { type: 'start' }, 1)
  return { room, token: joined.msg.token, seat: joined.msg.seat }
}

function seatFingerprint(room: RoomSession, seat: Seat) {
  const bundle = room.debugBundle()
  if (!bundle) throw new Error('no bundle')
  const player = bundle.state.players[seat]
  return {
    gameId: bundle.gameId,
    phase: bundle.state.phase,
    human: player.isHuman,
    cards: player.hand.map((card) => card.id).join(','),
  }
}

describe('disconnect', () => {
  it('frees a lobby chair after the seat hold', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p1', { type: 'hello', name: 'Ben' }, 0)
    room.markDisconnected('p1', 1000)
    room.tick(1000 + SEAT_HOLD_MS)
    expect(room.debugLobby().chairs[2]).toBeNull()
  })

  it('reconnect before 30s keeps the chair', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    const hello = room.handle('p1', { type: 'hello', name: 'Ben' }, 0)
    const joined = hello.to.find((m) => m.msg.type === 'joined')
    const token = joined?.msg.type === 'joined' ? joined.msg.token : ''
    room.markDisconnected('p1', 1000)
    room.handle('p1', { type: 'hello', token, name: 'Ben' }, 20_000)
    room.tick(1000 + SEAT_HOLD_MS)
    expect(room.debugLobby().chairs[2]?.playerId).toBe('p1')
  })

  it('replace-with-AI after the seat hold when remaining humans agree', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
      awaySeat: 'ask',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p1', { type: 'hello', name: 'Ben' }, 0)
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p1', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    const partnerSeat = 2 as const
    room.markDisconnected('p1', 5_000)
    room.tick(5_000 + SEAT_HOLD_MS)
    room.handle('p0', { type: 'vote_replace_ai', approve: true }, 5_000 + SEAT_HOLD_MS + 1)
    const bundle = room.debugBundle()
    expect(bundle?.gameId).toBe('spades')
    if (bundle?.gameId === 'spades') {
      expect(bundle.state.players[partnerSeat].isHuman).toBe(false)
    }
  })

  it('broadcasts paused so peers see a match disconnect', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p1', { type: 'hello', name: 'Ben' }, 0)
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p1', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    const out = room.markDisconnected('p1', 5_000)
    const paused = out.to.find((m) => m.msg.type === 'paused' && m.playerId === 'p0')
    expect(paused?.msg.type).toBe('paused')
    if (paused?.msg.type === 'paused') {
      expect(paused.msg.name).toBe('Ben')
      expect(paused.msg.until).toBe(5_000 + SEAT_HOLD_MS)
      expect(paused.msg.seat).toBe(2)
    }
    const lobby = out.to.find((m) => m.msg.type === 'lobby' && m.playerId === 'p0')
    expect(lobby?.msg.type).toBe('lobby')
    if (lobby && lobby.msg.type === 'lobby') {
      const chairs = lobby.msg.lobby.chairs
      const chair = ([0, 1, 2, 3] as const)
        .map((seat) => chairs[seat])
        .find((occ) => occ?.playerId === 'p1')
      expect(chair?.connected).toBe(false)
    }
  })

  it('reconnect before the seat hold clears the pause and keeps the human seat', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    const hello = room.handle('p1', { type: 'hello', name: 'Ben' }, 0)
    const joined = hello.to.find((m) => m.msg.type === 'joined')
    const token = joined?.msg.type === 'joined' ? joined.msg.token : ''
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p1', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    room.markDisconnected('p1', 5_000)
    const back = room.handle('p1', { type: 'hello', token, name: 'Ben' }, 20_000)
    expect(back.to.some((m) => m.msg.type === 'snapshot' && m.playerId === 'p1')).toBe(true)
    const peerLobbyMsg = back.to.find((m) => m.playerId === 'p0' && m.msg.type === 'lobby')?.msg
    expect(peerLobbyMsg?.type).toBe('lobby')
    if (peerLobbyMsg && peerLobbyMsg.type === 'lobby') {
      const chair = ([0, 1, 2, 3] as const)
        .map((seat) => peerLobbyMsg.lobby.chairs[seat])
        .find((occ) => occ?.playerId === 'p1')
      expect(chair?.connected).toBe(true)
    }
    const peerSnaps = back.to.filter((m) => m.playerId === 'p0' && m.msg.type === 'snapshot')
    expect(peerSnaps.length).toBeGreaterThan(0)
    for (const entry of peerSnaps) {
      if (entry.msg.type === 'snapshot') expect(entry.msg.paused).toBeUndefined()
    }
    expect(back.to.some((m) => m.msg.type === 'paused' && m.playerId === 'p0')).toBe(false)
    room.tick(5_000 + SEAT_HOLD_MS)
    room.handle('p0', { type: 'vote_replace_ai', approve: true }, 5_000 + SEAT_HOLD_MS + 1)
    const bundle = room.debugBundle()
    if (bundle?.gameId === 'spades') {
      expect(bundle.state.players[2].isHuman).toBe(true)
    }
  })

  it('rejects rematch mid-hand', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    const out = room.handle('p0', { type: 'rematch' }, 1)
    const err = out.to.find((m) => m.msg.type === 'error')
    expect(err?.msg.type).toBe('error')
    if (err?.msg.type === 'error') expect(err.msg.code).toBe('illegal')
    const bundle = room.debugBundle()
    if (bundle?.gameId === 'spades') expect(bundle.state.matchComplete).toBe(false)
  })

  it('host rematch keeps chairs and deals a new hand', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p1', { type: 'hello', name: 'Ben' }, 0)
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p1', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    const mid = room.handle('p0', { type: 'rematch' }, 1)
    const midErr = mid.to.find((m) => m.msg.type === 'error')
    expect(midErr?.msg.type).toBe('error')
    room.debugForceMatchOver()
    const guest = room.handle('p1', { type: 'rematch' }, 2)
    expect(guest.to.some((m) => m.msg.type === 'error')).toBe(true)
    const out = room.handle('p0', { type: 'rematch' }, 3)
    expect(out.to.some((m) => m.msg.type === 'snapshot')).toBe(true)
    expect(room.debugLobby().chairs[0]?.playerId).toBe('p0')
    expect(room.debugLobby().chairs[2]?.playerId).toBe('p1')
    const bundle = room.debugBundle()
    expect(bundle?.gameId).toBe('spades')
    if (bundle?.gameId === 'spades') {
      expect(bundle.state.matchComplete).toBe(false)
      expect(bundle.state.players[0].isHuman).toBe(true)
      expect(bundle.state.players[2].isHuman).toBe(true)
    }
  })

  it('replaced players stay spectators on rematch', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
      awaySeat: 'ask',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p1', { type: 'hello', name: 'Ben' }, 0)
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p1', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    room.markDisconnected('p1', 5_000)
    room.tick(5_000 + SEAT_HOLD_MS)
    room.handle('p0', { type: 'vote_replace_ai', approve: true }, 5_000 + SEAT_HOLD_MS + 1)
    room.debugForceMatchOver()
    room.handle('p0', { type: 'rematch' }, 6_000)
    expect(room.debugLobby().chairs[2]?.playerId).toBe('p1')
    const bundle = room.debugBundle()
    if (bundle?.gameId === 'spades') {
      expect(bundle.state.players[2].isHuman).toBe(false)
    }
  })

  it('reschedules AI after the last human reconnects during an AI turn', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    const hello = room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    const joined = hello.to.find((m) => m.msg.type === 'joined')
    const token = joined?.msg.type === 'joined' ? joined.msg.token : ''
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    room.handle(
      'p0',
      { type: 'game_action', action: { type: 'submit_bid', bid: 3 }, clientSeq: 1 },
      0,
    )

    const mid = room.debugBundle()
    expect(mid?.gameId).toBe('spades')
    if (mid?.gameId !== 'spades') throw new Error('no bundle')
    const turn = mid.state.whoseTurn
    expect(turn).not.toBeNull()
    expect(mid.state.players[turn!].isHuman).toBe(false)

    room.markDisconnected('p0', 5_000)
    const back = room.handle('p0', { type: 'hello', token, name: 'Ada' }, 6_000)
    expect(back.delayMs?.kind).toBe('ai')
    expect(back.to.some((m) => m.msg.type === 'snapshot' && m.playerId === 'p0')).toBe(true)

    const frozen = room.tick(6_000)
    expect(frozen.to).toEqual([])
    const still = room.debugBundle()
    if (still?.gameId !== 'spades') throw new Error('no bundle')
    expect(still.state.whoseTurn).toBe(turn)

    const advanced = room.tick(6_000 + 1000)
    expect(advanced.to.some((m) => m.msg.type === 'snapshot')).toBe(true)
    const after = room.debugBundle()
    if (after?.gameId !== 'spades') throw new Error('no bundle')
    expect(after.state.whoseTurn).not.toBe(turn)
  })

  it('resets lastClientSeq on hello so a remounted client can apply seq 1', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    const hello = room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    const joined = hello.to.find((m) => m.msg.type === 'joined')
    const token = joined?.msg.type === 'joined' ? joined.msg.token : ''
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    room.handle(
      'p0',
      { type: 'game_action', action: { type: 'submit_bid', bid: 3 }, clientSeq: 5 },
      0,
    )
    room.handle('p0', { type: 'hello', token, name: 'Ada' }, 1)

    let now = 1
    for (let i = 0; i < 40; i++) {
      const bundle = room.debugBundle()
      if (!bundle || bundle.gameId !== 'spades') throw new Error('no bundle')
      if (bundle.state.phase === 'trick_reveal' || bundle.state.phase === 'hand_result') {
        now += 3000
        room.tick(now)
        continue
      }
      const turn = bundle.state.whoseTurn
      if (turn != null && bundle.state.players[turn].isHuman) break
      now += 1000
      room.tick(now)
    }

    const before = room.debugBundle()
    expect(before?.gameId).toBe('spades')
    if (before?.gameId !== 'spades') throw new Error('no bundle')
    expect(before.state.whoseTurn).toBe(0)
    const legal = getLegalForHuman(before.state, 0)
    expect(legal.length).toBeGreaterThan(0)
    const trickLen = before.state.currentTrick.length

    const out = room.handle(
      'p0',
      {
        type: 'game_action',
        action: { type: 'play_card', cardId: legal[0]!.id },
        clientSeq: 1,
      },
      now,
    )
    expect(out.to.some((m) => m.msg.type === 'error')).toBe(false)
    const after = room.debugBundle()
    expect(after?.gameId).toBe('spades')
    if (after?.gameId !== 'spades') throw new Error('no bundle')
    const played =
      after.state.currentTrick.length !== trickLen || after.state.whoseTurn !== 0
    expect(played).toBe(true)
  })

  it('closes after 10 minutes when the last human disconnects', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    room.markDisconnected('p0', 1000)
    expect(room.isClosed()).toBe(false)
    room.tick(1000 + 10 * 60_000)
    expect(room.isClosed()).toBe(true)
  })

  it.each(['hearts', 'spades', 'euchre'] as const)(
    'keeps the %s seat and phase after five minutes away',
    (gameId) => {
      const { room, token, seat } = startSeated(gameId)
      const before = seatFingerprint(room, seat)
      expect(before.human).toBe(true)
      expect(before.cards.length).toBeGreaterThan(0)
      const left = 10_000
      room.markDisconnected('p1', left)
      const back = room.handle('p1', { type: 'hello', token, name: 'Ben' }, left + 5 * 60_000)
      expect(back.to.some((m) => m.msg.type === 'error')).toBe(false)
      expect(seatFingerprint(room, seat)).toEqual(before)
      room.tick(left + SEAT_HOLD_MS)
      expect(seatFingerprint(room, seat)).toEqual(before)
    },
  )

  it.each(['hearts', 'spades', 'euchre'] as const)(
    'sits a bot for a gone %s player and hands the seat back',
    (gameId) => {
      const { room, token, seat } = startSeated(gameId)
      const left = 10_000
      room.markDisconnected('p1', left)
      room.tick(left + SEAT_HOLD_MS)
      const away = seatFingerprint(room, seat)
      expect(away.human).toBe(false)
      let now = left + SEAT_HOLD_MS
      for (let i = 0; i < 30; i++) {
        now += 300
        room.tick(now)
      }
      expect(room.isClosed()).toBe(false)
      const back = room.handle('p1', { type: 'hello', token, name: 'Ben' }, now + 1)
      expect(back.to.some((m) => m.msg.type === 'error')).toBe(false)
      expect(seatFingerprint(room, seat).human).toBe(true)
      expect(room.debugLobby().chairs[seat]?.playerId).toBe('p1')
    },
  )

  it('tells the next host when a dropped host is replaced by the computer', () => {
    const { room } = startSeated('spades')
    room.markDisconnected('p0', 5_000)
    const out = room.tick(5_000 + SEAT_HOLD_MS)
    expect(room.debugLobby().hostId).toBe('p1')
    const told = out.to.find((entry) => entry.playerId === 'p1' && entry.msg.type === 'lobby')
    expect(told?.msg.type === 'lobby' ? told.msg.lobby.hostId : null).toBe('p1')
    const bundle = room.debugBundle()
    if (bundle?.gameId === 'spades') {
      expect(bundle.state.players[0].isHuman).toBe(false)
    }
  })

  it('passes host to the other human when the host leaves a match', () => {
    const { room } = startSeated('spades')
    expect(room.debugLobby().hostId).toBe('p0')
    const out = room.handle('p0', { type: 'leave' }, 2_000)
    expect(room.debugLobby().hostId).toBe('p1')
    const told = out.to.find((entry) => entry.playerId === 'p1' && entry.msg.type === 'lobby')
    expect(told?.msg.type === 'lobby' ? told.msg.lobby.hostId : null).toBe('p1')
  })

  it('hands the deal to a connected player when the host stays gone', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'euchre',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p1', { type: 'hello', name: 'Ben' }, 0)
    room.markDisconnected('p0', 1_000)
    expect(room.debugLobby().hostId).toBe('p0')
    const early = room.tick(1_000 + 5_000)
    expect(room.debugLobby().hostId).toBe('p0')
    expect(early.to.some((m) => m.msg.type === 'lobby')).toBe(false)
    const out = room.tick(1_000 + 15_000)
    expect(room.debugLobby().hostId).toBe('p1')
    expect(room.debugLobby().chairs[0]?.playerId).toBe('p0')
    expect(room.debugLobby().chairs[0]?.connected).toBe(false)
    const told = out.to.find((entry) => entry.playerId === 'p1' && entry.msg.type === 'lobby')
    expect(told?.msg.type === 'lobby' ? told.msg.lobby.hostId : null).toBe('p1')
    const start = room.handle('p1', { type: 'start' }, 1_000 + 15_000)
    expect(start.to.some((m) => m.msg.type === 'error')).toBe(false)
    expect(room.debugBundle()).not.toBeNull()
  })

  it('keeps a lobby chair through a five-minute drop', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'hearts',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    const hello = room.handle('p1', { type: 'hello', name: 'Ben' }, 0)
    const joined = hello.to.find((m) => m.msg.type === 'joined')
    const token = joined?.msg.type === 'joined' ? joined.msg.token : ''
    room.markDisconnected('p1', 1_000)
    room.handle('p1', { type: 'hello', token, name: 'Ben' }, 1_000 + 5 * 60_000)
    room.tick(1_000 + SEAT_HOLD_MS)
    expect(room.debugLobby().chairs[1]?.playerId).toBe('p1')
  })
})
