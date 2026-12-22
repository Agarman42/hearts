import { describe, expect, it } from 'vitest'
import { canStart, createLobby, lobbyRosterLine, reduceLobby } from './lobby'

describe('lobby', () => {
  it('seats creator South and first Hearts joiner West', () => {
    const l = createLobby({ code: 'K7QM', gameId: 'hearts', hostId: 'p0', hostName: 'Ada' })
    expect(l.chairs[0]?.playerId).toBe('p0')
    const r = reduceLobby(l, { type: 'hello', name: 'Ben' }, 'p1')
    expect(r.state.chairs[1]?.playerId).toBe('p1')
    expect(r.state.chairs[2]).toBeNull()
  })

  it('seats the first Spades or Euchre friend across as partner', () => {
    for (const gameId of ['spades', 'euchre'] as const) {
      const l = createLobby({ code: 'K7QM', gameId, hostId: 'p0', hostName: 'Ada' })
      const r = reduceLobby(l, { type: 'hello', name: 'Bea' }, 'p1')
      expect(r.state.chairs[2]?.playerId).toBe('p1')
      expect(r.state.chairs[1]).toBeNull()
    }
  })

  it('resets fill-AI votes when someone sits', () => {
    let l = createLobby({ code: 'K7QM', gameId: 'spades', hostId: 'p0', hostName: 'Ada' })
    l = reduceLobby(l, { type: 'vote_fill_ai', approve: true }, 'p0').state
    expect(l.fillAiVotes['p0']).toBe(true)
    l = reduceLobby(l, { type: 'hello', name: 'Ben' }, 'p1').state
    expect(l.fillAiVotes).toEqual({})
  })

  it('passes the host chair to the next person when the host leaves', () => {
    let l = createLobby({ code: 'K7QM', gameId: 'hearts', hostId: 'p0', hostName: 'Ada' })
    l = reduceLobby(l, { type: 'hello', name: 'Bea' }, 'p1').state
    l = reduceLobby(l, { type: 'leave' }, 'p0').state
    expect(l.chairs[0]).toBeNull()
    expect(l.hostId).toBe('p1')
    expect(l.chairs[1]?.playerId).toBe('p1')
  })

  it('lets the host deal while empty chairs become the computer', () => {
    const l = createLobby({ code: 'K7QM', gameId: 'hearts', hostId: 'p0', hostName: 'Ada' })
    expect(canStart(l)).toBe(false)
    expect(canStart(l, 'p0')).toBe(true)
    const started = reduceLobby(l, { type: 'start' }, 'p0')
    expect(started.error).toBeUndefined()
    expect(started.state.phase).toBe('starting')
  })

  it('still accepts the old unanimous fill vote, and a guest cannot deal over the host', () => {
    let l = createLobby({ code: 'K7QM', gameId: 'hearts', hostId: 'p0', hostName: 'Ada' })
    l = reduceLobby(l, { type: 'hello', name: 'Bea' }, 'p1').state
    expect(canStart(l, 'p1')).toBe(false)
    expect(reduceLobby(l, { type: 'start' }, 'p1').error?.code).toBe('cannot_start')
    l = reduceLobby(l, { type: 'vote_fill_ai', approve: true }, 'p0').state
    l = reduceLobby(l, { type: 'vote_fill_ai', approve: true }, 'p1').state
    expect(canStart(l)).toBe(true)
    expect(reduceLobby(l, { type: 'start' }, 'p1').error).toBeUndefined()
  })

  it('numbers a second player who picks a name already at the table', () => {
    let l = createLobby({ code: 'K7QM', gameId: 'euchre', hostId: 'p0', hostName: 'Scott' })
    l = reduceLobby(l, { type: 'hello', name: 'Scott' }, 'p1').state
    expect(l.chairs[0]?.name).toBe('Scott')
    expect(l.chairs[2]?.name).toBe('Scott 2')
    const kept = reduceLobby(l, { type: 'set_name', seat: 0, name: 'Scott' }, 'p0')
    expect(kept.state.chairs[0]?.name).toBe('Scott')
    const clash = reduceLobby(l, { type: 'set_name', seat: 0, name: 'Scott 2' }, 'p0')
    expect(clash.state.chairs[0]?.name).toBe('Scott 3')
    expect(clash.state.chairs[2]?.name).toBe('Scott 2')
  })

  it('says who is here and that a full table has no open seats', () => {
    let l = createLobby({ code: 'K7QM', gameId: 'hearts', hostId: 'p0', hostName: 'Ada' })
    expect(lobbyRosterLine(l, 'p0')).toBe(
      'Here: Ada (you, deals). 3 open seats play as the computer.',
    )
    l = reduceLobby(l, { type: 'hello', name: 'Bea' }, 'p1').state
    expect(lobbyRosterLine(l, 'p1')).toContain('Bea (you)')
    expect(lobbyRosterLine(l, 'p1')).toContain('Ada (deals)')
    l = reduceLobby(l, { type: 'hello', name: 'Cam' }, 'p2').state
    l = reduceLobby(l, { type: 'hello', name: 'Dee' }, 'p3').state
    const full = reduceLobby(l, { type: 'hello', name: 'Eve' }, 'p4')
    expect(full.error?.message).toBe(
      'This table is full. Start a new one, or wait for someone to leave.',
    )
    expect(lobbyRosterLine(full.state, 'p0')).toContain('Every seat is filled.')
  })

  it('keeps a reconnecting player on their own name', () => {
    let l = createLobby({ code: 'K7QM', gameId: 'hearts', hostId: 'p0', hostName: 'Ada' })
    l = reduceLobby(l, { type: 'hello', name: 'Ada' }, 'p1').state
    expect(l.chairs[1]?.name).toBe('Ada 2')
    l = reduceLobby(l, { type: 'hello', name: 'Ada' }, 'p1').state
    expect(l.chairs[1]?.name).toBe('Ada 2')
    expect(l.chairs[0]?.name).toBe('Ada')
  })

  it('set_name on an empty chair after rotate stores a fill name', () => {
    let l = createLobby({ code: 'K7QM', gameId: 'euchre', hostId: 'p0', hostName: 'Scott' })
    l = reduceLobby(l, { type: 'hello', name: 'Scott' }, 'p1').state
    l = reduceLobby(l, { type: 'sit', seat: 1 }, 'p1').state
    l = reduceLobby(l, { type: 'sit_relative', vsSeat: 1, relation: 'partner' }, 'p0').state
    expect(l.chairs[3]?.playerId).toBe('p0')
    const right = ((l.chairs[3] ? 3 : 0) + 3) % 4 // visual right of host at 3 is engine 2
    const named = reduceLobby(l, { type: 'set_name', seat: 2, name: 'Righty' }, 'p0')
    expect(named.error).toBeUndefined()
    expect(named.state.fillNames[2]).toBe('Righty')
    expect(right).toBe(2)
  })

  it('sit_relative partner claims the across chair', () => {
    let l = createLobby({ code: 'K7QM', gameId: 'spades', hostId: 'p0', hostName: 'Ada' })
    l = reduceLobby(l, { type: 'hello', name: 'Ben' }, 'p1').state
    expect(l.chairs[2]?.playerId).toBe('p1')
    l = reduceLobby(l, { type: 'sit', seat: 1 }, 'p1').state
    l = reduceLobby(l, { type: 'sit_relative', vsSeat: 0, relation: 'partner' }, 'p1').state
    expect(l.chairs[2]?.playerId).toBe('p1')
    expect(l.chairs[1]).toBeNull()
  })

  it('swap_request + accept exchanges two humans', () => {
    let l = createLobby({ code: 'K7QM', gameId: 'spades', hostId: 'p0', hostName: 'Ada' })
    l = reduceLobby(l, { type: 'hello', name: 'Ben' }, 'p1').state
    expect(l.chairs[2]?.playerId).toBe('p1')
    l = reduceLobby(l, { type: 'hello', name: 'Cam' }, 'p2').state
    l = reduceLobby(l, { type: 'hello', name: 'Dee' }, 'p3').state
    expect(l.chairs[0]?.playerId).toBe('p0')
    expect(l.chairs[2]?.playerId).toBe('p1')
    l = reduceLobby(l, { type: 'swap_request', withSeat: 2 }, 'p0').state
    l = reduceLobby(l, { type: 'swap_respond', accept: true }, 'p1').state
    expect(l.chairs[0]?.playerId).toBe('p1')
    expect(l.chairs[2]?.playerId).toBe('p0')
  })

  it('defaults the turn limit to 60 seconds and lets the host change it', () => {
    let l = createLobby({ code: 'K7QM', gameId: 'hearts', hostId: 'p0', hostName: 'Ada' })
    expect(l.turnClock).toBe(60)
    l = reduceLobby(l, { type: 'set_turn_clock', turnClock: 'off' }, 'p0').state
    expect(l.turnClock).toBe('off')
    const guest = reduceLobby(l, { type: 'set_turn_clock', turnClock: 30 }, 'p1')
    expect(guest.error?.code).toBe('illegal')
    expect(guest.state.turnClock).toBe('off')
  })

  it('stores a blocked or reserved name as Player', () => {
    const l = createLobby({ code: 'K7QM', gameId: 'hearts', hostId: 'p0', hostName: 'North' })
    expect(l.chairs[0]?.name).toBe('Player')
    const joined = reduceLobby(l, { type: 'hello', name: 'f.u.c.k' }, 'p1')
    expect(joined.state.chairs[1]?.name).toBe('Player 2')
    const renamed = reduceLobby(joined.state, { type: 'set_name', seat: 1, name: 'sh1t' }, 'p1')
    expect(renamed.state.chairs[1]?.name).toBe('Player 2')
  })

  it('locks chairs after successful start', () => {
    let l = createLobby({ code: 'K7QM', gameId: 'spades', hostId: 'p0', hostName: 'Ada' })
    l = reduceLobby(l, { type: 'hello', name: 'Ben' }, 'p1').state
    l = reduceLobby(l, { type: 'hello', name: 'Cam' }, 'p2').state
    l = reduceLobby(l, { type: 'hello', name: 'Dee' }, 'p3').state
    const started = reduceLobby(l, { type: 'start' }, 'p0')
    expect(started.error).toBeUndefined()
    expect(started.state.phase).toBe('starting')
    l = started.state
    const before = { ...l.chairs }
    const sit = reduceLobby(l, { type: 'sit', seat: 2 }, 'p1')
    expect(sit.error?.code).toMatch(/not_in_lobby|cannot_start/)
    expect(sit.state.chairs).toEqual(before)
    expect(sit.state.chairs[2]?.playerId).toBe('p1')
  })

  it('lets a guest mark ready without blocking the host deal', () => {
    let l = createLobby({ code: 'K7QM', gameId: 'spades', hostId: 'p0', hostName: 'Ada' })
    l = reduceLobby(l, { type: 'hello', name: 'Bea' }, 'p1').state
    expect(canStart(l, 'p0')).toBe(true)
    l = reduceLobby(l, { type: 'set_ready', ready: true }, 'p1').state
    expect(l.chairs[2]?.ready).toBe(true)
    expect(canStart(l, 'p0')).toBe(true)
  })
})
