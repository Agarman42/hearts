import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'
import { publicUrl } from './assetUrl'
import { initPwaInstallListeners } from './pwaInstall'
import { watchDeployedVersion, watchPwaUpdates } from './pwaUpdate'
import { installViewportHeight } from './viewport'
import './index.css'

initPwaInstallListeners()
installViewportHeight()

// Public assets (textures, card back) must use BASE_URL so GitHub Pages
// project sites resolve correctly (./textures/... not /textures/...).
const rootStyle = document.documentElement.style
rootStyle.setProperty('--tex-wood', `url(${publicUrl('textures/wood.svg')})`)
rootStyle.setProperty('--tex-damask', `url(${publicUrl('textures/damask.svg')})`)
rootStyle.setProperty('--tex-baize', `url(${publicUrl('textures/baize.svg')})`)
rootStyle.setProperty('--tex-linen', `url(${publicUrl('textures/linen.svg')})`)
rootStyle.setProperty('--tex-weave', `url(${publicUrl('textures/weave.svg')})`)
rootStyle.setProperty('--tex-card-back', `url(${publicUrl('cards/back.svg')})`)
rootStyle.setProperty('--tex-card-back-gold', `url(${publicUrl('cards/back-gold.svg')})`)
rootStyle.setProperty('--tex-card-back-rose', `url(${publicUrl('cards/back-rose.svg')})`)
rootStyle.setProperty('--tex-card-back-navy', `url(${publicUrl('cards/back-navy.svg')})`)
rootStyle.setProperty('--tex-card-back-emerald', `url(${publicUrl('cards/back-emerald.svg')})`)
rootStyle.setProperty('--tex-card-back-midnight', `url(${publicUrl('cards/back-midnight.svg')})`)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)

watchDeployedVersion()

// Tiny SW so Chromium treats this as installable. Skip in dev. Stale SW cache
// can serve broken bundles and cause a black screen on refresh.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`
    navigator.serviceWorker
      .register(swUrl, { updateViaCache: 'none' })
      .then((reg) => watchPwaUpdates(reg))
      .catch(() => {
        /* non-fatal: app still works without SW */
      })
  })
}
