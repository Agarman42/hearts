import { describe, expect, it } from 'vitest'
import { passPrompt } from './passPrompt'

describe('passPrompt', () => {
  it('names the viewer on a friends table even when the engine turn is someone else', () => {
    const text = passPrompt({
      online: true,
      receiving: false,
      canInteract: true,
      passCount: 3,
      direction: 'left',
      activeName: 'Ada',
    })
    expect(text).toBe('Your pass, 3 left')
    expect(text).not.toContain('Ada')
  })

  it('names the human who has the phone in pass-and-play', () => {
    expect(
      passPrompt({
        online: false,
        receiving: false,
        canInteract: true,
        passCount: 3,
        direction: 'right',
        activeName: 'Scott',
      }),
    ).toBe('Scott, pass 3 right')
  })

  it('waits on the other human without a dash', () => {
    expect(
      passPrompt({
        online: false,
        receiving: false,
        canInteract: false,
        passCount: 3,
        direction: 'across',
        activeName: 'Heather',
      }),
    ).toBe('Waiting for Heather to pass')
  })
})
