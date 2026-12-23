import { describe, expect, it } from 'vitest'
import type { Seat } from '../core/types'
import { SEATS } from '../core/types'
import {
  createInitialState as euchreInitial,
  dealHand,
  declareLoner,
  discardCard,
  orderUp,
  passBid,
  setPlayerName,
} from './euchre/engine'
import { createInitialState as spadesInitial, dealHand as dealSpades, setPlayerName as nameSpades, submitBid } from './spades/engine'

describe('first person table copy', () => {
  it('says You pass, not You passes', () => {
    let state = dealHand(euchreInitial())
    const seat = state.whoseTurn!
    state = setPlayerName(state, seat, 'You')
    const next = passBid(state, seat)
    expect(next.warning).not.toMatch(/^You passes\./)
    if (next.warning?.startsWith('You ')) expect(next.warning).toMatch(/^You pass\./)
  })

  it('says You bid 1, not You bids 1', () => {
    let state = dealSpades(spadesInitial())
    const seat = state.whoseTurn!
    state = nameSpades(state, seat, 'You')
    const next = submitBid(state, seat, 1)
    expect(next.warning).toBe('You bid 1.')
  })

  it('says You pick up, not You picks up', () => {
    let state = dealHand(euchreInitial())
    const dealer = state.dealer
    state = {
      ...state,
      players: {
        ...state.players,
        [dealer]: { ...state.players[dealer], name: 'You', isHuman: false },
      },
    }
    const next = orderUp(state, state.whoseTurn!)
    expect(next.message ?? '').not.toMatch(/You picks up/)
    expect(next.message).toMatch(/You pick up the kitty card/)
  })

  it('says You lead, not You leads', () => {
    let state = dealHand(euchreInitial())
    const bidder = state.whoseTurn!
    state = orderUp(state, bidder)
    for (const seat of SEATS) state = setPlayerName(state, seat as Seat, 'You')
    const dealer = state.dealer
    const card = state.players[dealer].hand.find((c) => c.id !== state.pickedUpCard?.id)
    const discarded = discardCard(state, dealer, card!)
    const next = declareLoner(discarded, discarded.maker!, false)
    expect(next.message).toBe('You lead.')
  })
})
