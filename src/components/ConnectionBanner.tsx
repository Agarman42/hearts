import { useEffect, useRef, useState } from 'react'
import type { Seat } from '../core/types'
import { fxTimeLow } from '../fx'
import { isLowTime } from '../lowTime'
import { awayLine, backLine, linkLine } from '../multiplayer/tableStatus'
import './ConnectionBanner.css'

export type ConnectionPaused = {
  name: string
  until: number
  seat?: Seat
}

interface Props {
  connected: boolean
  /** Hide the banner before a room code exists. */
  quiet?: boolean
  paused?: ConnectionPaused | null
  canReplace?: boolean
  onReplace?: () => void
  /** Set when reconnecting has stopped for good. */
  stopped?: string | null
  onRetry?: () => void
  onHome?: () => void
  onRefresh?: () => void
}

export function TurnClockBanner({
  until,
  hapticsEnabled = false,
}: {
  until: number
  hapticsEnabled?: boolean
}) {
  const [now, setNow] = useState(() => Date.now())
  const announced = useRef(false)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    tick()
    const timer = window.setInterval(tick, 250)
    return () => window.clearInterval(timer)
  }, [until])
  useEffect(() => {
    announced.current = false
  }, [until])
  const secs = Math.max(0, Math.ceil((until - now) / 1000))
  const low = isLowTime(secs)
  useEffect(() => {
    if (!low || announced.current) return
    announced.current = true
    fxTimeLow({ hapticsEnabled })
  }, [low, hapticsEnabled])
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
  return (
    <div
      className={
        low
          ? 'connection-banner connection-banner--clock connection-banner--low'
          : 'connection-banner connection-banner--clock'
      }
      role="timer"
      aria-label={`${secs} seconds left on this decision`}
    >
      <p className="connection-banner__text">Time left {clock}</p>
      {low && (
        <p className="connection-banner__low" aria-live="assertive">
          10 seconds left.
        </p>
      )}
    </div>
  )
}

export function ConnectionBanner({
  connected,
  quiet = false,
  paused = null,
  canReplace = false,
  onReplace,
  stopped = null,
  onRetry,
  onHome,
  onRefresh,
}: Props) {
  const [now, setNow] = useState(() => Date.now())
  const [back, setBack] = useState(false)
  const seenLive = useRef(false)
  const wasDown = useRef(false)

  useEffect(() => {
    if (quiet) return
    if (!connected) {
      if (seenLive.current) wasDown.current = true
      setBack(false)
      return
    }
    const returning = wasDown.current
    seenLive.current = true
    if (!returning) return
    setBack(true)
    const timer = window.setTimeout(() => {
      wasDown.current = false
      setBack(false)
    }, 4000)
    return () => window.clearTimeout(timer)
  }, [connected, quiet])

  useEffect(() => {
    if (!paused) return
    const tick = () => setNow(Date.now())
    tick()
    const t = window.setInterval(tick, 1000)
    return () => window.clearInterval(t)
  }, [paused])

  if (stopped) {
    return (
      <div className="connection-banner" role="alert">
        <p className="connection-banner__text">{stopped}</p>
        {onRefresh && (
          <button type="button" className="btn btn--primary" onClick={onRefresh}>
            Refresh
          </button>
        )}
        {onRetry && !onRefresh && (
          <button type="button" className="btn btn--primary" onClick={onRetry}>
            Try again
          </button>
        )}
        {onHome && (
          <button type="button" className="btn btn--ghost" onClick={onHome}>
            Home
          </button>
        )}
      </div>
    )
  }

  if (quiet) return null

  if (!connected) {
    return (
      <div className="connection-banner" role="status">
        <span className="connection-banner__pulse" aria-hidden />
        <p className="connection-banner__text">{linkLine(seenLive.current)}</p>
      </div>
    )
  }

  if (back && !paused) {
    return (
      <div className="connection-banner connection-banner--clock" role="status">
        <p className="connection-banner__text">{backLine()}</p>
      </div>
    )
  }

  if (!paused) return null

  const waiting = now < paused.until
  if (waiting) {
    const secs = Math.max(0, Math.ceil((paused.until - now) / 1000))
    const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
    return (
      <div className="connection-banner connection-banner--away" role="status">
        <p className="connection-banner__text">{awayLine(paused.name)}</p>
        <span className="connection-banner__hold" role="timer">
          Seat held {clock}
        </span>
      </div>
    )
  }

  return (
    <div className="connection-banner connection-banner--replace" role="status">
      <p className="connection-banner__text">{paused.name} left.</p>
      {canReplace && onReplace ? (
        <button type="button" className="connection-banner__action" onClick={onReplace}>
          Seat a computer
        </button>
      ) : (
        <p className="connection-banner__hint">Waiting on the other players.</p>
      )}
    </div>
  )
}
