import { describe, expect, it } from 'vitest'
import { tableErrorModel } from './tableError'

describe('tableErrorModel', () => {
  it('stays quiet once the viewer is in the room', () => {
    expect(
      tableErrorModel({
        inRoom: true,
        errorCode: 'room_full',
        errorMessage: 'This table is full.',
      }),
    ).toBeNull()
  })

  it('maps a dead socket to a connection sentence with try again', () => {
    const model = tableErrorModel({
      inRoom: false,
      fatalKind: 'unreachable',
      fatal: "Can't reach the table server. Check your connection.",
    })
    expect(model?.action).toBe('retry')
    expect(model?.primaryLabel).toBe('Try again')
    expect(model?.message).not.toMatch(/code/i)
  })

  it('keeps a real missing code on the home path', () => {
    const model = tableErrorModel({
      inRoom: false,
      fatalKind: 'bad_code',
      fatal: 'No table with that code.',
    })
    expect(model?.action).toBe('home')
    expect(model?.message).toBe('No table with that code. Check the invite, or ask for a new one.')
  })

  it('says a closed table needs a new invite', () => {
    const model = tableErrorModel({
      inRoom: false,
      fatalKind: 'closed',
      fatal: 'This table has closed.',
    })
    expect(model?.action).toBe('home')
    expect(model?.message).toBe('This table has closed. Ask for a new invite.')
  })

  it('asks for a refresh when the protocol is old', () => {
    const model = tableErrorModel({
      inRoom: false,
      fatalKind: 'update',
      fatal: 'Update available, tap to refresh.',
    })
    expect(model?.action).toBe('refresh')
    expect(model?.primaryLabel).toBe('Refresh')
  })

  it('turns a raw unknown token into a plain late-join sentence', () => {
    const model = tableErrorModel({
      inRoom: false,
      errorCode: 'unknown_token',
      errorMessage: 'Unknown token.',
    })
    expect(model?.message).toBe(
      'This hand already started. Join again when a computer chair is open, or wait for the next hand.',
    )
    expect(model?.action).toBe('home')
  })

  it('uses the server full-room sentence', () => {
    const model = tableErrorModel({
      inRoom: false,
      errorCode: 'room_full',
      errorMessage: 'This table is full. Start a new one, or wait for someone to leave.',
    })
    expect(model?.message).toBe('This table is full. Start a new one, or wait for someone to leave.')
  })

  it('retries a failed create with the server sentence', () => {
    const model = tableErrorModel({
      inRoom: false,
      createError: 'Could not reach the table server. Check your connection and try again.',
    })
    expect(model?.action).toBe('retry')
    expect(model?.message).toMatch(/connection/i)
  })
})
