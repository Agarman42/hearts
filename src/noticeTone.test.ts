import { describe, expect, it } from 'vitest'
import { noticeTone } from './noticeTone'

describe('noticeTone', () => {
  it('treats routine bids and passes as info', () => {
    expect(noticeTone('Heather passes.')).toBe('info')
    expect(noticeTone('You pass.')).toBe('info')
    expect(noticeTone('Heather bids 6.')).toBe('info')
    expect(noticeTone('You bid 1.')).toBe('info')
    expect(noticeTone('Heather bids nil!')).toBe('info')
    expect(noticeTone('You bid nil!')).toBe('info')
    expect(noticeTone('Heather bids blind nil!')).toBe('info')
    expect(noticeTone('You bid blind nil!')).toBe('info')
    expect(noticeTone('Heather ordered hearts trump.')).toBe('info')
    expect(noticeTone('Heather calls spades trump.')).toBe('info')
  })

  it('keeps real errors on the warn tone', () => {
    expect(noticeTone('Not a legal play.')).toBe('warn')
    expect(noticeTone('Select 3 cards.')).toBe('warn')
    expect(noticeTone('Stick the dealer.')).toBe('warn')
    expect(noticeTone('')).toBe('warn')
  })
})
