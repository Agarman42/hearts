import { APP_BUILD, APP_VERSION } from '../appVersion'
import './AppVersionStamp.css'

export function AppVersionStamp() {
  return (
    <p className="app-version" aria-label={`Version ${APP_VERSION}, build ${APP_BUILD}`}>
      v{APP_VERSION}
    </p>
  )
}
