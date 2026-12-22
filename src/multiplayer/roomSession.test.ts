import { describe, expect, it } from 'vitest'
import { RoomSession } from './roomSession'

describe('RoomSession', () => {
  it('create + hello returns joined token and lobby with host in seat 0', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    const out = room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    const joined = out.to.find((m) => m.msg.type === 'joined')
    expect(joined?.msg.type).toBe('joined')
    const lobby = out.to.find((m) => m.msg.type === 'lobby')
    expect(lobby?.msg.type).toBe('lobby')
    if (lobby?.msg.type === 'lobby') {
      expect(lobby.msg.lobby.chairs[0]?.name).toBe('Ada')
    }
  })

  it('starts a match using the host house-rules snapshot', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
      rules: {
        gameId: 'spades',
        spades: {
          raceTo: 250,
          nilBids: false,
          blindNil: false,
          bagPenalty: true,
          bagsPerPenalty: 10,
          bagPenaltyPoints: 100,
          bagMercy: false,
          spadesBroken: true,
        },
      },
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    const bundle = room.debugBundle()
    expect(bundle?.gameId).toBe('spades')
    if (bundle?.gameId === 'spades') {
      expect(bundle.state.rules.raceTo).toBe(250)
      expect(bundle.state.rules.nilBids).toBe(false)
    }
    expect(room.debugLobby().rules.gameId).toBe('spades')
  })

  it('partner-with-neighbor does not name vacated south You', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'euchre',
      hostId: 'p0',
      hostName: 'Scott',
    })
    room.handle('p0', { type: 'hello', name: 'Scott' }, 0)
    room.handle('p1', { type: 'hello', name: 'Scott' }, 0)
    room.handle('p1', { type: 'sit', seat: 1 }, 0)
    room.handle('p0', { type: 'sit_relative', vsSeat: 1, relation: 'partner' }, 0)
    expect(room.debugLobby().chairs[3]?.playerId).toBe('p0')
    room.handle('p0', { type: 'set_name', seat: 2, name: 'Righty' }, 0)
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p1', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    const bundle = room.debugBundle()
    expect(bundle?.gameId).toBe('euchre')
    if (bundle?.gameId === 'euchre') {
      expect(bundle.state.players[3].name).toBe('Scott')
      expect(bundle.state.players[1].name).toBe('Scott 2')
      expect(bundle.state.players[0].name).not.toBe('You')
      expect(bundle.state.players[2].name).toBe('Righty')
      expect(bundle.state.players[3].isHuman).toBe(true)
      expect(bundle.state.players[0].isHuman).toBe(false)
    }
  })

  it('start after host fill-AI deals a projected snapshot with hidden hands', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    const out = room.handle('p0', { type: 'start' }, 0)
    const snap = out.to.find((m) => m.msg.type === 'snapshot')
    expect(snap).toBeTruthy()
    if (snap?.msg.type === 'snapshot' && snap.msg.view.gameId === 'spades') {
      expect(snap.msg.view.state.players[1].hand).toEqual([])
      expect(snap.msg.view.state.players[0].hand.length).toBeGreaterThan(0)
    }
  })

  it('does not give a guest the host seat when the host token was pre-minted', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'host-K7QM',
      hostName: 'Ada',
      hostToken: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    })
    const guest = room.handle('guest-1', { type: 'hello', name: 'Ben' }, 0)
    const joined = guest.to.find((m) => m.msg.type === 'joined')
    expect(joined?.msg.type).toBe('joined')
    if (joined?.msg.type === 'joined') {
      expect(joined.msg.playerId).toBe('guest-1')
      expect(joined.msg.seat).not.toBe(0)
    }
    expect(room.debugLobby().chairs[0]?.playerId).toBe('host-K7QM')
    const host = room.handle('host-K7QM', {
      type: 'hello',
      token: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      name: 'Ada',
    }, 0)
    const hostJoined = host.to.find((m) => m.msg.type === 'joined')
    expect(hostJoined?.msg.type).toBe('joined')
    if (hostJoined?.msg.type === 'joined') {
      expect(hostJoined.msg.playerId).toBe('host-K7QM')
      expect(hostJoined.msg.seat).toBe(0)
    }
  })

  it('mints a 32-char hex token on first hello', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    const out = room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    const joined = out.to.find((m) => m.msg.type === 'joined')
    expect(joined?.msg.type).toBe('joined')
    if (joined?.msg.type === 'joined') {
      expect(joined.msg.token).toMatch(/^[0-9a-f]{32}$/)
      expect(joined.msg.playerId).toBe('p0')
      expect(joined.msg.seat).toBe(0)
    }
  })

  it('lets the host start with empty seats and rejects a guest who tries first', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p1', { type: 'hello', name: 'Bea' }, 0)
    const guest = room.handle('p1', { type: 'start' }, 0)
    const guestErr = guest.to.find((m) => m.msg.type === 'error')
    expect(guestErr?.msg.type).toBe('error')
    if (guestErr?.msg.type === 'error') expect(guestErr.msg.code).toBe('cannot_start')
    const host = room.handle('p0', { type: 'start' }, 0)
    expect(host.to.some((m) => m.msg.type === 'error')).toBe(false)
    expect(room.debugBundle()).not.toBeNull()
  })

  it('accepts a hello with no protocol and the current protocol', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'hearts',
      hostId: 'p0',
      hostName: 'Ada',
    })
    const legacy = room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    expect(legacy.to.some((m) => m.msg.type === 'joined')).toBe(true)
    const current = room.handle('p0', { type: 'hello', name: 'Ada', protocol: 1 }, 1)
    expect(current.to.some((m) => m.msg.type === 'error')).toBe(false)
  })

  it('asks an unsupported hello protocol to refresh and does not seat it', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'hearts',
      hostId: 'p0',
      hostName: 'Ada',
    })
    for (const protocol of [0, 2]) {
      const out = room.handle('p9', { type: 'hello', name: 'Zoe', protocol }, 0)
      const err = out.to.find((m) => m.msg.type === 'error')
      expect(err?.msg.type).toBe('error')
      if (err?.msg.type === 'error') {
        expect(err.msg.code).toBe('update_required')
        expect(err.msg.message).toBe('Update available, tap to refresh.')
      }
      expect(out.to.some((m) => m.msg.type === 'joined')).toBe(false)
      expect(Object.values(room.debugLobby().chairs).some((c) => c?.playerId === 'p9')).toBe(false)
    }
  })

  it('lets a late friend take a computer chair after the deal', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p0', { type: 'start' }, 0)
    const out = room.handle('p9', { type: 'hello', name: 'Bea' }, 1)
    const joined = out.to.find((m) => m.msg.type === 'joined')
    expect(joined?.msg.type).toBe('joined')
    if (joined?.msg.type === 'joined') expect(joined.msg.seat).toBe(2)
    expect(room.debugLobby().chairs[2]?.name).toBe('Bea')
    expect(room.debugBundle()?.state.players[2].isHuman).toBe(true)
    expect(room.debugLobby().chairs[0]?.playerId).toBe('p0')
  })

  it('does not let a late stranger take a seated human chair', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'hearts',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p1', { type: 'hello', name: 'Bea' }, 0)
    room.handle('p2', { type: 'hello', name: 'Cam' }, 0)
    room.handle('p3', { type: 'hello', name: 'Dee' }, 0)
    room.handle('p0', { type: 'start' }, 0)
    const out = room.handle('p9', { type: 'hello', name: 'Eve' }, 1)
    const joined = out.to.find((m) => m.msg.type === 'joined')
    expect(joined?.msg.type).toBe('joined')
    if (joined?.msg.type === 'joined') expect(joined.msg.seat).toBeNull()
    expect(room.debugLobby().chairs[0]?.playerId).toBe('p0')
    expect(room.debugLobby().chairs[1]?.playerId).toBe('p1')
    expect(room.debugLobby().waiters?.[0]?.name).toBe('Eve')
  })

  it('rejects unknown token after the match has started', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    const out = room.handle('p9', { type: 'hello', token: 'nope', name: 'Zoe' }, 0)
    const err = out.to.find((m) => m.msg.type === 'error')
    expect(err?.msg.type).toBe('error')
    if (err?.msg.type === 'error') expect(err.msg.code).toBe('unknown_token')
  })

  it('fill-AI seats get default names and tick plays when whoseTurn is AI', () => {
    const room = RoomSession.create({
      code: 'K7QM',
      gameId: 'spades',
      hostId: 'p0',
      hostName: 'Ada',
    })
    room.handle('p0', { type: 'hello', name: 'Ada' }, 0)
    room.handle('p0', { type: 'vote_fill_ai', approve: true }, 0)
    room.handle('p0', { type: 'start' }, 0)
    const dealt = room.debugBundle()
    expect(dealt?.gameId).toBe('spades')
    if (dealt?.gameId === 'spades') {
      expect(dealt.state.players[0].isHuman).toBe(true)
      expect(dealt.state.players[1].isHuman).toBe(false)
      expect(dealt.state.players[1].name).toBe('Angie')
      expect(dealt.state.players[2].name).toBe('Scott')
      expect(dealt.state.players[3].name).toBe('Heather')
    }
    const bid = room.handle(
      'p0',
      { type: 'game_action', action: { type: 'submit_bid', bid: 3 }, clientSeq: 1 },
      0,
    )
    expect(bid.delayMs?.kind).toBe('ai')
    const before = room.debugBundle()
    room.tick(1000)
    const after = room.debugBundle()
    if (after?.gameId === 'spades' && before?.gameId === 'spades') {
      expect(after.state.whoseTurn).not.toBe(before.state.whoseTurn)
    }
  })

  it('does not consume clientSeq on a failed game_action so a retry still errors', () => {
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
    const turn = room.debugBundle()?.state.whoseTurn
    const actor = turn === 0 ? 'p1' : 'p0'
    const action = {
      type: 'game_action' as const,
      action: { type: 'submit_bid' as const, bid: 3 },
      clientSeq: 7,
    }
    const first = room.handle(actor, action, 0)
    const firstErr = first.to.find((m) => m.msg.type === 'error')
    expect(firstErr?.msg.type).toBe('error')
    if (firstErr?.msg.type === 'error') {
      expect(['not_your_turn', 'illegal']).toContain(firstErr.msg.code)
    }
    const retry = room.handle(actor, action, 0)
    const retryErr = retry.to.find((m) => m.msg.type === 'error')
    expect(retryErr?.msg.type).toBe('error')
    if (retryErr?.msg.type === 'error' && firstErr?.msg.type === 'error') {
      expect(retryErr.msg.code).toBe(firstErr.msg.code)
    }
  })
})
