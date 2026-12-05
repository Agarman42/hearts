import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('deployed version prompt', () => {
  beforeEach(() => {
    vi.resetModules()
    localStorage.clear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('offers an update when the deployed version differs', async () => {
    const { noteDeployedVersion, hasPwaUpdate } = await import('./pwaUpdate')
    expect(hasPwaUpdate()).toBe(false)
    noteDeployedVersion('9.9.9')
    expect(hasPwaUpdate()).toBe(true)
  })

  it('stays quiet when the deployed version matches, even with another build id', async () => {
    const { APP_VERSION } = await import('./appVersion')
    const { noteDeployedVersion, hasPwaUpdate } = await import('./pwaUpdate')
    noteDeployedVersion(APP_VERSION, '1999.01.01.0000')
    expect(hasPwaUpdate()).toBe(false)
  })

  it('reads version.json on load and again when the app comes forward', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ version: '9.9.9' }),
    })
    vi.stubGlobal('fetch', fetchMock)
    const listeners: Record<string, Array<() => void>> = {}
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: (type: string, fn: () => void) => {
        ;(listeners[type] ??= []).push(fn)
      },
    })
    const { watchDeployedVersion, hasPwaUpdate } = await import('./pwaUpdate')
    watchDeployedVersion()
    await vi.waitFor(() => expect(hasPwaUpdate()).toBe(true))
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('version.json'),
      expect.objectContaining({ cache: 'no-store' }),
    )
    fetchMock.mockClear()
    for (const fn of listeners.visibilitychange ?? []) fn()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
  })

  it('reloads when update is tapped and no worker is waiting', async () => {
    const reload = vi.fn()
    vi.stubGlobal('navigator', {})
    vi.stubGlobal('location', { reload })
    const { applyPwaUpdate } = await import('./pwaUpdate')
    applyPwaUpdate()
    expect(reload).toHaveBeenCalled()
  })
})
