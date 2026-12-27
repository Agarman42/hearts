import { useEffect, useRef, useState } from 'react'
import { Seat } from '../core/types'
import { isEuchreExtras, isHeartsExtras, isSpadesExtras, type SeatView } from '../games/tablePlayer'
import { Avatar } from './Avatar'
import { CardView } from './CardView'
import { makeCard } from '../core/cards'
import './PlayerSeat.css'

interface Props {
  player: SeatView
  position: 'north' | 'east' | 'south' | 'west'
  isTurn: boolean
  cardCount?: number
  raceTo?: number
  isDealer?: boolean
  biddingPhase?: boolean
  thinking?: boolean
  /** Local player — follow viewer seat, never a sticky compass / "You" name. */
  isYou?: boolean
  away?: boolean
  onRename?: (name: string) => void
}

const DIFF_LABEL = {
  easy: 'Easy',
  medium: 'Medium',
  hard: 'Hard',
}

/** Dummy card for face-down fan rendering */
const BACK = makeCard('spades', 'A')

export function PlayerSeat({
  player,
  position,
  isTurn,
  cardCount,
  raceTo = 100,
  isDealer = false,
  biddingPhase = false,
  thinking = false,
  isYou = false,
  away = false,
  onRename,
}: Props) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(player.name)
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    setDraft(player.name)
  }, [player.name])
  useEffect(() => {
    if (editing) inputRef.current?.focus()
  }, [editing])
  const commitRename = () => {
    const next = draft.trim().slice(0, 16)
    setEditing(false)
    if (next && next !== player.name) onRename?.(next)
    else setDraft(player.name)
  }
  const count = cardCount ?? player.cardCount
  const extras = player.extras
  const heartsExtras = extras && isHeartsExtras(extras) ? extras : null
  const spadesExtras = extras && isSpadesExtras(extras) ? extras : null
  const euchreExtras = extras && isEuchreExtras(extras) ? extras : null
  const showPartnerTag =
    (spadesExtras?.isPartner || euchreExtras?.isPartner) &&
    position === 'north' &&
    !player.isHuman
  const handHearts = heartsExtras?.handHearts ?? 0
  const hasQueen = heartsExtras?.hasQueen ?? false

  const fanCount = Math.min(count, 10)
  const vertical = position === 'west' || position === 'east'

  const isMaker = euchreExtras?.isMaker ?? false

  const a11y = [
    player.name,
    `score ${player.totalScore}`,
    handHearts > 0 ? `${handHearts} hearts` : null,
    hasQueen ? 'has the queen' : null,
    spadesExtras?.bid != null
      ? `bid ${spadesExtras.blindNil ? 'blind nil' : spadesExtras.nil ? 'nil' : spadesExtras.bid}`
      : null,
    spadesExtras?.nil
      ? spadesExtras.tricksWon > 0
        ? 'nil broken'
        : 'nil clean'
      : null,
    spadesExtras ? `${spadesExtras.tricksWon} tricks` : null,
    euchreExtras ? `${euchreExtras.tricksWon} tricks` : null,
    isTurn ? 'their turn' : null,
    away ? 'away' : null,
    thinking ? 'thinking' : null,
    isDealer ? 'dealer' : null,
    isMaker ? 'ordered trump' : null,
    biddingPhase && spadesExtras?.bid == null ? 'has not bid' : null,
  ]
    .filter(Boolean)
    .join(', ')

  const bidLocked = spadesExtras?.bid != null
  const bidWaiting = biddingPhase && !bidLocked
  const bidChipLabel =
    spadesExtras && biddingPhase
      ? bidLocked
        ? spadesExtras.blindNil
          ? 'B∅'
          : spadesExtras.nil
            ? '∅'
            : String(spadesExtras.bid)
        : isTurn
          ? 'Bid'
          : 'none'
      : spadesExtras?.bid == null
        ? 'none'
        : spadesExtras.blindNil
          ? 'B∅'
          : spadesExtras.nil
            ? '∅'
            : spadesExtras.bid

  const sittingOut = euchreExtras?.sittingOut ?? false

  return (
    <div
      className={`seat seat--${position} ${isTurn ? 'seat--active' : ''} ${
        hasQueen ? 'seat--has-queen' : ''
      } ${handHearts > 0 ? 'seat--has-hearts' : ''} ${
        isDealer ? 'seat--dealer' : ''
      } ${isMaker ? 'seat--maker' : ''} ${
        bidWaiting && isTurn ? 'seat--bidding' : ''
      } ${sittingOut ? 'seat--sitting-out' : ''} ${away ? 'seat--away' : ''}`}
      data-seat={player.seat as Seat}
      data-seat-anchor={player.seat as Seat}
      role="group"
      aria-label={a11y}
    >
      {!player.isHuman && fanCount > 0 && (
        <div className={`seat__fan seat__fan--${position}`} aria-hidden>
          {Array.from({ length: fanCount }).map((_, i) => (
            <div
              key={i}
              className="seat__fan-card"
              style={
                vertical
                  ? { top: `${i * 7}px`, zIndex: i }
                  : { left: `${i * 8}px`, zIndex: i }
              }
            >
              <CardView card={BACK} faceDown size="mini" />
            </div>
          ))}
        </div>
      )}

      <div className="seat__core">
        <Avatar
          characterId={player.characterId}
          size={position === 'north' ? 'lg' : 'sm'}
          active={isTurn}
        />
        <div className="seat__info">
          <div className="seat__name-line">
            {editing && onRename ? (
              <input
                ref={inputRef}
                className="seat__name-input"
                value={draft}
                maxLength={16}
                aria-label={`Rename ${player.name}`}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={commitRename}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur()
                  if (e.key === 'Escape') {
                    setDraft(player.name)
                    setEditing(false)
                  }
                }}
              />
            ) : onRename ? (
              <button
                type="button"
                className="seat__name seat__name--edit"
                onClick={() => setEditing(true)}
              >
                {player.name}
              </button>
            ) : (
              <span className="seat__name">{player.name}</span>
            )}
            {isYou && (
              <span className="seat__you" title="You">
                You
              </span>
            )}
            {isDealer && (
              <span className="seat__dealer" title="Dealer this hand">
                {position === 'north' ? 'Dealer' : 'D'}
              </span>
            )}
            {isMaker && (
              <span className="seat__maker" title="Ordered trump this hand">
                {position === 'north' ? 'Trump' : 'T'}
              </span>
            )}
            {showPartnerTag && (
              <span className="seat__partner" title="Your partner">
                P
              </span>
            )}
            {thinking && (
              <span className="seat__thinking" title="Thinking">
                …
              </span>
            )}
            {away && (
              <span className="seat__away" title="Away">
                Away
              </span>
            )}
            {sittingOut && (
              <span className="seat__dealer" title="Sitting out this hand">
                Out
              </span>
            )}
            {!player.isHuman && (
              <span className="seat__diff">{DIFF_LABEL[player.difficulty]}</span>
            )}
          </div>
          <div className="seat__score-line">
            <span className="seat__score" title="Match score">
              <span className="seat__score-label">Score</span>
              <span className="seat__score-value">{player.totalScore}</span>
            </span>
          </div>
        </div>
      </div>

      {heartsExtras && (
        <div className="seat__penalties" aria-label="Points this hand">
          <div
            className={`seat__chip seat__chip--hearts ${handHearts > 0 ? 'is-hot' : ''}`}
            title="Hearts this hand"
          >
            <span className="seat__chip-icon">♥</span>
            <span className="seat__chip-value">{handHearts}</span>
          </div>
          <div
            className={`seat__chip seat__chip--queen ${hasQueen ? 'is-hot' : ''}`}
            title="Queen of Spades"
          >
            <span className="seat__chip-icon">♠</span>
            <span className="seat__chip-value">{hasQueen ? 'Q' : 'no'}</span>
          </div>
        </div>
      )}
      {euchreExtras && (
        <div className="seat__penalties" aria-label="Tricks won">
          <div
            className={`seat__chip seat__chip--tricks ${euchreExtras.tricksWon > 0 ? 'is-hot' : ''}`}
            title="Tricks won"
          >
            <span className="seat__chip-icon">✓</span>
            <span className="seat__chip-value">{euchreExtras.tricksWon}</span>
          </div>
        </div>
      )}
      {spadesExtras && (
        <div className="seat__penalties" aria-label="Bid and tricks">
          <div
            className={[
              'seat__chip',
              'seat__chip--bid',
              bidLocked ? 'is-hot is-locked' : '',
              bidWaiting && isTurn ? 'is-bidding' : '',
              bidWaiting && !isTurn ? 'is-waiting' : '',
            ]
              .filter(Boolean)
              .join(' ')}
            title={
              biddingPhase
                ? bidLocked
                  ? 'Bid locked in'
                  : isTurn
                    ? 'Bidding now'
                    : 'Waiting to bid'
                : 'Bid this hand'
            }
          >
            <span className="seat__chip-icon">🎯</span>
            <span className="seat__chip-value">{bidChipLabel}</span>
          </div>
          <div
            className={`seat__chip seat__chip--tricks ${spadesExtras.tricksWon > 0 ? 'is-hot' : ''}`}
            title="Tricks won"
          >
            <span className="seat__chip-icon">✓</span>
            <span className="seat__chip-value">{spadesExtras.tricksWon}</span>
          </div>
          {spadesExtras.nil && (
            <div
              className={[
                'seat__chip',
                'seat__chip--nil',
                spadesExtras.tricksWon > 0 ? 'is-broken' : 'is-clean',
              ].join(' ')}
              title={
                spadesExtras.tricksWon > 0
                  ? 'Nil broken. Took a trick'
                  : spadesExtras.blindNil
                    ? 'Blind nil: still clean'
                    : 'Nil: still clean'
              }
            >
              <span className="seat__chip-icon">{spadesExtras.blindNil ? 'B∅' : '∅'}</span>
              <span className="seat__chip-value">
                {spadesExtras.tricksWon > 0 ? 'Out' : 'OK'}
              </span>
            </div>
          )}
        </div>
      )}

      <div className="seat__race" title={`Score ${player.totalScore}`} aria-hidden>
        <div
          className="seat__race-fill"
          style={{
            width: `${Math.min(100, (player.totalScore / Math.max(1, raceTo)) * 100)}%`,
          }}
        />
      </div>

      {isTurn && <div className="seat__turn-pulse" aria-hidden />}
    </div>
  )
}