import { useEffect } from 'react'
import type { Card, Suit } from '../core/types'
import { SUIT_SYMBOL } from '../core/types'
import { formatCard } from '../core/cards'
import type { TrumpCallMethod } from '../games/euchre/engine'
import { namedAction } from '../games/namedAction'
import { CardView } from './CardView'
import { dramaHoldMs, systemReduceMotion } from '../dramaHold'
import type { GameSpeed } from '../prefs'
import { OverlayFrame } from './OverlayFrame'
import './Overlay.css'
import './EuchreTrumpPanel.css'

interface Props {
  makerName: string
  dealerName: string
  trump: Suit
  method: TrumpCallMethod
  pickedUpCard: Card | null
  turnedDownSuit: Suit | null
  passAndPlay?: boolean
  online?: boolean
  skipRecaps?: boolean
  gameSpeed?: GameSpeed
  onContinue: () => void
}

export function EuchreTrumpCallRecap({
  makerName,
  dealerName,
  trump,
  method,
  pickedUpCard,
  turnedDownSuit,
  passAndPlay = false,
  online = false,
  skipRecaps = false,
  gameSpeed = 'fast',
  onContinue,
}: Props) {
  const sym = SUIT_SYMBOL[trump]
  const turnedDownSym = turnedDownSuit ? SUIT_SYMBOL[turnedDownSuit] : null

  useEffect(() => {
    if (passAndPlay) return
    const ms = dramaHoldMs('info', {
      gameSpeed,
      skipRecaps,
      reduceMotion: systemReduceMotion(),
    })
    if (ms === 0) {
      onContinue()
      return
    }
    const t = window.setTimeout(onContinue, ms)
    return () => window.clearTimeout(t)
  }, [onContinue, passAndPlay, skipRecaps, gameSpeed, makerName, dealerName, trump, method])

  return (
    <OverlayFrame
      className="overlay overlay--euchre-trump"
      role="dialog"
      aria-modal="true"
      aria-labelledby="euchre-trump-recap-title"
    >
      <div className="overlay__card euchre-trump-recap">
        <div className="overlay__badge">Trump called</div>
        <p className="euchre-trump-recap__trump" aria-label={`Trump suit ${trump}`}>
          <span className="euchre-trump-recap__trump-label">Trump suit</span>
          <span className="euchre-trump-recap__trump-suit">{sym}</span>
        </p>
        <h2 id="euchre-trump-recap-title" className="euchre-trump-recap__title">
          {method === 'order_up' && pickedUpCard ? (
            <>
              <span className="euchre-trump-recap__maker">{dealerName}</span> picked up the{' '}
              {formatCard(pickedUpCard)} for trump
            </>
          ) : (
            <>
              <span className="euchre-trump-recap__maker">{makerName}</span> named trump
            </>
          )}
        </h2>

        {method === 'order_up' && pickedUpCard ? (
          <div className="euchre-trump-recap__kitty">
            <p className="euchre-trump-recap__kitty-label">
              {makerName === dealerName
                ? `${dealerName} ordered and picked up`
                : `${makerName} ordered up: ${namedAction(dealerName, 'pick up', 'picks up')}`}
            </p>
            <div className="euchre-trump-recap__kitty-card">
              <CardView card={pickedUpCard} size="hand" />
            </div>
            <p className="euchre-trump-recap__explain">
              Trump is <span className="euchre-trump-recap__suit-inline">{sym}</span> this hand.
            </p>
          </div>
        ) : (
          <p className="euchre-trump-recap__explain">
            {turnedDownSym ? (
              <>
                Round 2: kitty <span className="euchre-trump-recap__suit-inline">{turnedDownSym}</span>{' '}
                was turned down. Trump is{' '}
                <span className="euchre-trump-recap__suit-inline">{sym}</span>.
              </>
            ) : (
              <>
                Trump is <span className="euchre-trump-recap__suit-inline">{sym}</span> this hand.
              </>
            )}
          </p>
        )}

        <div className="overlay__actions">
          {online ? (
            <p className="euchre-trump-recap__explain">Continuing…</p>
          ) : (
            <button type="button" className="btn btn--primary" onClick={onContinue} autoFocus>
              {passAndPlay ? 'Ready to play' : 'Continue'}
            </button>
          )}
        </div>
      </div>
    </OverlayFrame>
  )
}