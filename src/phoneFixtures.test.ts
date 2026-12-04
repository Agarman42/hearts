import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { loadGame } from './gameSave'
import { saveKey } from './storageKeys'

type Seeded = { game: 'hearts' | 'spades' | 'euchre'; state: { phase: string } }

const fixtures = JSON.parse(
  readFileSync(new URL('../e2e/fixtures/phone-states.json', import.meta.url), 'utf8'),
) as Record<string, Seeded>

describe('phone state fixtures', () => {
  it('each saved table still resumes through its normalizer', () => {
    for (const [name, seed] of Object.entries(fixtures)) {
      localStorage.clear()
      localStorage.setItem(
        saveKey(seed.game),
        JSON.stringify({ version: 2, gameId: seed.game, savedAt: 1, state: seed.state }),
      )
      const loaded = loadGame(seed.game)
      expect(loaded, name).not.toBeNull()
      expect(loaded?.state.phase, name).toBe(seed.state.phase)
    }
  })
})
