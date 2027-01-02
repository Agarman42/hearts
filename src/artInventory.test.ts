import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CHARACTERS } from './characters'

const ROOT = process.cwd()

function svgFiles(dir: string): string[] {
  return readdirSync(join(ROOT, dir)).filter((name) => name.endsWith('.svg')).sort()
}

describe('original art', () => {
  it('ships 32 portraits, vector backs, and cloth with no outside pictures', () => {
    const portraits = svgFiles('public/characters')
    expect(portraits).toEqual(CHARACTERS.map((character) => `${character.id}.svg`).sort())
    expect(portraits).toHaveLength(32)

    const backs = svgFiles('public/cards')
    expect(backs).toEqual(
      [
        'back-emerald.svg',
        'back-gold.svg',
        'back-midnight.svg',
        'back-navy.svg',
        'back-rose.svg',
        'back.svg',
      ].sort(),
    )

    const cloth = svgFiles('public/textures')
    expect(cloth).toEqual(['baize.svg', 'damask.svg', 'linen.svg', 'weave.svg', 'wood.svg'])

    for (const dir of ['public/characters', 'public/cards', 'public/textures']) {
      for (const name of svgFiles(dir)) {
        const text = readFileSync(join(ROOT, dir, name), 'utf8').split('http://www.w3.org/2000/svg').join('')
        expect(text, name).not.toMatch(/<image\b|xlink:href|https?:|feTurbulence/i)
      }
    }
  })
})
