import { useState, type ReactNode } from 'react'
import type { FinalRow, FinalSheet } from '../matchEnd'
import { careerNoteForRoom } from '../onlineCareer'
import { Confetti } from './Confetti'
import { HostRematch } from './HostRematch'
import { OverlayFrame } from './OverlayFrame'

interface Props {
  headline: string
  place: string
  youWon: boolean
  rows: FinalRow[]
  canRematch: boolean
  hostName: string
  hostAway: boolean
  onRematch: () => void
  onLeave: () => void
  careerNote?: string | null
  children?: ReactNode
}

export function FriendsFinal({
  headline,
  place,
  youWon,
  rows,
  canRematch,
  hostName,
  hostAway,
  onRematch,
  onLeave,
  careerNote,
  children,
}: Props) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <div className="overlay__body">
        <div className={`overlay__badge ${youWon ? 'overlay__badge--win' : ''}`}>
          {youWon ? 'You win' : 'Match over'}
        </div>
        <h2 className="overlay__title">{headline}</h2>
        <p className="overlay__sub">{place}</p>
        {careerNote ? (
          <p className="overlay__career" role="status">
            {careerNote}
          </p>
        ) : null}
        <div className="final-totals" data-final-totals>
          {rows.map((row) => (
            <div
              key={row.key}
              className={row.you ? 'final-totals__row final-totals__row--you' : 'final-totals__row'}
            >
              <span className="final-totals__name">
                {row.label}
                {row.showTag ? <span className="final-totals__you">you</span> : null}
              </span>
              <strong className="final-totals__score">{row.total}</strong>
            </div>
          ))}
        </div>
        {children != null && (
          <button
            type="button"
            className="overlay__link"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? 'Hide last hand' : 'Last hand'}
          </button>
        )}
        {open && children != null && <div className="final-last">{children}</div>}
      </div>
      <div className="overlay__actions">
        <HostRematch
          canRematch={canRematch}
          hostName={hostName}
          hostAway={hostAway}
          onRematch={onRematch}
          onLeave={onLeave}
        />
      </div>
    </>
  )
}

/** Online match end for Hearts, Spades, and Euchre. */
export function FriendsFinalSheet({
  className,
  sheet,
  canRematch,
  hostName,
  hostAway,
  onRematch,
  onLeave,
  lines,
  careerNote,
  roomCode,
}: {
  className: string
  sheet: FinalSheet
  canRematch: boolean
  hostName: string
  hostAway: boolean
  onRematch: () => void
  onLeave: () => void
  lines: string[]
  careerNote?: string | null
  roomCode?: string | null
}) {
  const note = careerNote ?? careerNoteForRoom(roomCode)?.text ?? null
  return (
    <OverlayFrame className={`${className} final-sheet`}>
      {sheet.youWon && <Confetti variant="win" count={72} intensity="normal" />}
      <div className="overlay__card">
        <FriendsFinal
          headline={sheet.headline}
          place={sheet.place}
          youWon={sheet.youWon}
          rows={sheet.rows}
          canRematch={canRematch}
          hostName={hostName}
          hostAway={hostAway}
          onRematch={onRematch}
          onLeave={onLeave}
          careerNote={note}
        >
          {lines.length > 0 ? (
            <ul className="final-last">
              {lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : null}
        </FriendsFinal>
      </div>
    </OverlayFrame>
  )
}
