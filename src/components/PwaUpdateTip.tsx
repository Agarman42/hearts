import { useLayoutEffect, useState } from 'react'
import {
  applyPwaUpdate,
  dismissPwaUpdate,
  hasPwaUpdate,
  isPwaUpdateDismissed,
  onPwaUpdateReady,
} from '../pwaUpdate'
import './PwaInstallTip.css'

export function PwaUpdateTip() {
  const [visible, setVisible] = useState(
    () => hasPwaUpdate() && !isPwaUpdateDismissed(),
  )

  useLayoutEffect(() => {
    const sync = () => {
      if (!isPwaUpdateDismissed()) setVisible(hasPwaUpdate())
    }
    // A fast version.json can resolve before the listener exists.
    sync()
    return onPwaUpdateReady(sync)
  }, [])

  if (!visible) return null

  return (
    <aside className="pwa-tip pwa-tip--update" aria-label="App update available">
      <div className="pwa-tip__icon" aria-hidden>
        ↻
      </div>
      <div className="pwa-tip__body">
        <p className="pwa-tip__title">Update ready</p>
        <p className="pwa-tip__blurb">A newer version of Card Parlour is available.</p>
        <button
          type="button"
          className="btn btn--primary pwa-tip__install"
          onClick={() => {
            applyPwaUpdate()
            dismissPwaUpdate()
            setVisible(false)
          }}
        >
          Reload now
        </button>
      </div>
      <button
        type="button"
        className="pwa-tip__close"
        onClick={() => {
          dismissPwaUpdate()
          setVisible(false)
        }}
        aria-label="Dismiss update notice"
      >
        ×
      </button>
    </aside>
  )
}