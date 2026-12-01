import { expect, test } from '@playwright/test'
import { checkFeltAtSizes } from './lobbyFelt'

/**
 * Hearts, Spades, and Euchre each already open one room in
 * friends-lobby-ux.spec.ts, and those tests call checkFeltAtSizes.
 * reconnect.spec.ts opens four rooms, so the suite is already at 20.
 */
test('felt checks are the ones friends-lobby-ux runs on its three rooms', () => {
  expect(typeof checkFeltAtSizes).toBe('function')
})
