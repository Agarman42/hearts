import { APP_BUILD, APP_VERSION } from './appVersion'

import { APP_SLUG } from './appBrand'

const UPDATE_DISMISS_KEY = `${APP_SLUG}.pwa-update.dismissed-build`

let updateWaiting = false
let pendingRegistration: ServiceWorkerRegistration | null = null
const updateListeners = new Set<() => void>()

function notifyUpdate() {
  for (const fn of updateListeners) fn()
}

export function onPwaUpdateReady(listener: () => void): () => void {
  updateListeners.add(listener)
  return () => updateListeners.delete(listener)
}

export function hasPwaUpdate(): boolean {
  return updateWaiting
}

export function isPwaUpdateDismissed(): boolean {
  try {
    return localStorage.getItem(UPDATE_DISMISS_KEY) === APP_BUILD
  } catch {
    return false
  }
}

export function dismissPwaUpdate(): void {
  try {
    localStorage.setItem(UPDATE_DISMISS_KEY, APP_BUILD)
  } catch {
    /* ignore */
  }
  notifyUpdate()
}

/**
 * Deployed version.json differs from this page. A rebuild of the same
 * version (new build id only) does not count.
 */
export function noteDeployedVersion(version: string | null | undefined, _buildId?: string): void {
  if (!version || version === APP_VERSION) return
  if (updateWaiting) return
  updateWaiting = true
  notifyUpdate()
}

function reloadPage(): void {
  const loc = (globalThis as { location?: { reload?: () => void } }).location
  loc?.reload?.()
}

export function applyPwaUpdate(): void {
  const sw = (globalThis as { navigator?: Navigator }).navigator?.serviceWorker
  if (!sw) {
    reloadPage()
    return
  }

  const activate = (worker: ServiceWorker | null | undefined) => {
    if (!worker) return false
    worker.postMessage({ type: 'SKIP_WAITING' })
    return true
  }

  const reloadWhenControlling = () => {
    sw.addEventListener('controllerchange', () => reloadPage(), { once: true })
  }

  if (activate(pendingRegistration?.waiting)) {
    reloadWhenControlling()
    return
  }

  void sw.getRegistration().then((reg) => {
    if (activate(reg?.waiting)) {
      reloadWhenControlling()
      return
    }
    if (sw.controller) sw.controller.postMessage({ type: 'SKIP_WAITING' })
    reloadPage()
  }).catch(() => reloadPage())
}

/** Fetch version.json now, and again whenever the page comes forward. */
export function watchDeployedVersion(): void {
  const doc = (globalThis as { document?: Document }).document
  const pull = () => {
    if (doc && doc.visibilityState === 'hidden') return
    const base = import.meta.env.BASE_URL || './'
    void fetch(`${base}version.json`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((body: { version?: string; build?: string } | null) => {
        if (body && typeof body.version === 'string') noteDeployedVersion(body.version, body.build)
      })
      .catch(() => undefined)
  }
  pull()
  doc?.addEventListener('visibilitychange', pull)
}

/** Register for new service worker versions after initial registration. */
export function watchPwaUpdates(registration: ServiceWorkerRegistration): void {
  pendingRegistration = registration
  void registration.update()

  const onVisible = () => {
    if (document.visibilityState === 'visible') void registration.update()
  }
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('pageshow', () => {
    void registration.update()
  })

  const track = (worker: ServiceWorker | null) => {
    if (!worker) return
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed') pendingRegistration = registration
    })
  }

  track(registration.installing)
  if (registration.waiting) pendingRegistration = registration
  registration.addEventListener('updatefound', () => {
    track(registration.installing)
  })
}
