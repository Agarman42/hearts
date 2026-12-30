import { useEffect, useState } from 'react'
import { Seat, SEATS } from '../core/types'
import { HeartsState } from '../games/hearts/engine'
import { humanWonHearts, isYourSeat, primaryHumanSeat, type PassPlayPrefs } from '../passAndPlay'
import { Avatar } from './Avatar'
import { peekGoalTick } from '../goals'
import { dailyShareText } from '../dailyResult'
import { heartsFinal } from '../matchEnd'
import { FriendsFinalSheet } from './FriendsFinal'
import { DailyShareNote, HostRematch } from './HostRematch'
import { moonResultSentence } from '../games/hearts/rules'
import { buildShareText, heartsHandRecapLines, shareOrCopy } from '../shareScore'
import { Confetti } from './Confetti'
import { OverlayFrame } from './OverlayFrame'
import './Overlay.css'

interface Props {
  state: HeartsState
  passPlay?: PassPlayPrefs
  /** Online: hide next-hand / rematch; server auto-advances recaps. */
  online?: boolean
  canRematch?: boolean
  hostName?: string
  hostAway?: boolean
  viewerSeat?: Seat
  roomCode?: string | null
  onNextHand: () => void
  onShowMatchResults?: () => void
  onNewGame: () => void
  onHome: () => void
  onReviewLastTrick?: () => void
  humorMode?: boolean
  humorLine?: string | null
  skipRecaps?: boolean
}

const HAND_RESULT_DELAY_MS = 520

export function Overlay({
  state,
  onNextHand,
  onShowMatchResults,
  onNewGame,
  onHome,
  onReviewLastTrick,
  humorLine,
  online = false,
  canRematch = false,
  hostName = 'the host',
  hostAway = false,
  viewerSeat,
  roomCode = null,
  skipRecaps = false,
  passPlay = { passAndPlay: false, humanSeats: { 0: true, 1: false, 2: false, 3: false } },
}: Props) {
  const [visible, setVisible] = useState(false)
  const [recapReady, setRecapReady] = useState(false)
  const passAndPlay = passPlay.passAndPlay

  useEffect(() => {
    if (state.phase !== 'hand_result' && state.phase !== 'game_over') {
      setVisible(false)
      return
    }
    if (state.phase === 'game_over') {
      setRecapReady(false)
      setVisible(true)
      return
    }
    setRecapReady(false)
    setVisible(false)
    const t = window.setTimeout(() => setVisible(true), online ? 0 : HAND_RESULT_DELAY_MS)
    return () => window.clearTimeout(t)
  }, [state.phase, state.handNumber, online])

  if (state.phase !== 'hand_result' && state.phase !== 'game_over') return null
  if (skipRecaps && state.phase === 'hand_result' && !state.matchComplete) return null
  if (!visible) return null

  const seats: Seat[] = [0, 1, 2, 3]
  const sorted = [...seats].sort(
    (a, b) => state.players[a].totalScore - state.players[b].totalScore,
  )

  const you = viewerSeat ?? primaryHumanSeat(passPlay)
  const dailyShare = state.dealSeed
    ? dailyShareText(
        'hearts',
        state.dealSeed,
        state.phase === 'game_over'
          ? state.players[you].totalScore
          : (state.handScores?.[you] ?? state.players[you].handPoints),
      )
    : null
  const moon = state.moonShooter != null
  const gameOver = state.phase === 'game_over'
  const matchEndingHand = state.phase === 'hand_result' && state.matchComplete
  const youWon =
    gameOver &&
    humanWonHearts(state.winner, passPlay, viewerSeat)
  const winner = state.winner != null ? state.players[state.winner] : null
  const showConfetti = gameOver && (moon || youWon)
  const epicCelebration = showConfetti
  const showHandColumn = state.handScores != null
  const handPts = ([0, 1, 2, 3] as const).map(
    (s) => state.handScores?.[s] ?? state.players[s].handPoints,
  ) as [number, number, number, number]
  const queenSeat =
    ([0, 1, 2, 3] as const).find((s) => state.players[s].hasQueen) ?? null
  const recapLines = heartsHandRecapLines({
    names: [
      state.players[0].name,
      state.players[1].name,
      state.players[2].name,
      state.players[3].name,
    ],
    handPoints: handPts,
    queenSeat,
    moonShooter: state.moonShooter,
  })
  const goalTick = peekGoalTick()

  if (online && (gameOver || matchEndingHand)) {
    const sheet = heartsFinal({
      names: [
        state.players[0].name,
        state.players[1].name,
        state.players[2].name,
        state.players[3].name,
      ],
      totals: [
        state.players[0].totalScore,
        state.players[1].totalScore,
        state.players[2].totalScore,
        state.players[3].totalScore,
      ],
      winner: state.winner,
      you,
    })
    return (
      <FriendsFinalSheet
        className="overlay overlay--game-over"
        sheet={sheet}
        canRematch={canRematch}
        hostName={hostName}
        hostAway={hostAway}
        onRematch={onNewGame}
        onLeave={onHome}
        lines={recapLines}
        roomCode={roomCode}
      />
    )
  }

  return (
    <OverlayFrame
      className={[
        'overlay',
        moon ? 'overlay--moon' : '',
        gameOver ? 'overlay--game-over' : '',
        youWon ? 'overlay--you-win' : '',
        epicCelebration ? 'overlay--celebrate' : '',
        !gameOver && !matchEndingHand ? 'overlay--hand-result' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {epicCelebration && (
        <div
          className={`overlay__flash ${moon ? 'overlay__flash--moon' : 'overlay__flash--win'}`}
          aria-hidden
        />
      )}
      {showConfetti && (
        <Confetti
          variant={moon ? 'moon' : youWon ? 'win' : 'party'}
          count={moon ? 100 : youWon ? 120 : 64}
          intensity="epic"
        />
      )}

      <div className="overlay__card">
        <div className="overlay__body">
        {gameOver ? (
          <>
            <div className={`overlay__badge ${youWon ? 'overlay__badge--win' : ''}`}>
              {youWon ? 'You win the match' : 'Match over'}
            </div>
            <h2 className="overlay__title">
              {winner ? (
                <span className="overlay__winner-line">
                  <Avatar characterId={winner.characterId} size="lg" active />
                  <span className="overlay__winner-text">
                    <span className="overlay__winner-name">{winner.name}</span>
                    <span className="overlay__winner-sub">wins the table</span>
                  </span>
                </span>
              ) : (
                'Game over'
              )}
            </h2>
            <p className="overlay__sub">
              First to {state.rules.raceTo}. Lowest score takes it.
              {humorLine ? ` ${humorLine}` : ''}
            </p>
          </>
        ) : (
          <>
            <div
              className={`overlay__badge ${moon ? 'overlay__badge--moon' : ''} ${
                matchEndingHand ? 'overlay__badge--final' : ''
              }`}
            >
              {moon ? 'Moon shot' : matchEndingHand ? 'Final hand' : `Hand ${state.handNumber}`}
            </div>
            <h2 className="overlay__title">
              {moon ? (
                <span className="overlay__moon-line">
                  <span className="overlay__moon-icon" aria-hidden>
                    🌙
                  </span>
                  <span>
                    {state.players[state.moonShooter!].name}
                    <span className="overlay__moon-sub"> shot the moon!</span>
                  </span>
                </span>
              ) : matchEndingHand ? (
                'Match-ending hand'
              ) : (
                'Hand complete'
              )}
            </h2>
            <p className={moon ? 'overlay__wait' : 'overlay__sub'}>
              {moon
                ? moonResultSentence(state.rules)
                : matchEndingHand
                  ? 'How the last hand played out, then final standings.'
                  : 'Points this hand · running totals'}
              {humorLine ? ` ${humorLine}` : ''}
            </p>
            {goalTick && (
              <p className="overlay__message overlay__message--compact">{goalTick}</p>
            )}
          </>
        )}

        <div className="score-list">
          <div className="score-list__head" aria-hidden>
            <span />
            <span />
            <span />
            {showHandColumn && (
              <span className="score-list__head-delta">
                {gameOver ? 'Last hand' : 'Hand'}
              </span>
            )}
            <span className="score-list__head-total">Total</span>
          </div>
          {sorted.map((seat, i) => {
            const p = state.players[seat]
            const handPts = state.handScores?.[seat] ?? p.handPoints
            const isWinner = gameOver && seat === state.winner
            const isMoon = moon && seat === state.moonShooter
            return (
              <div
                key={seat}
                className={[
                  'score-list__row',
                  i === 0 ? 'score-list__row--lead' : '',
                  isWinner ? 'score-list__row--winner' : '',
                  isMoon ? 'score-list__row--moon' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
              >
                <span className="score-list__rank">#{i + 1}</span>
                <Avatar characterId={p.characterId} size="md" active={isWinner || isMoon} />
                <span className="score-list__name">
                  {p.name}
                  {isYourSeat(seat, passPlay, viewerSeat) ? (
                    <span className="score-list__you"> you</span>
                  ) : null}
                </span>
                {showHandColumn && (
                  <span
                    className={`score-list__delta ${
                      handPts === 0 ? 'is-zero' : handPts >= 13 ? 'is-heavy' : ''
                    }`}
                  >
                    +{handPts}
                  </span>
                )}
                <span className="score-list__total">{p.totalScore}</span>
              </div>
            )
            })}
        </div>
        </div>

        <div className="overlay__actions">
          {online ? (
            matchEndingHand || gameOver ? (
              <HostRematch canRematch={canRematch} onRematch={onNewGame} onLeave={onHome} />
            ) : (
              <>
                {state.phase === 'hand_result' && (
                  <p className="overlay__wait" role="status">
                    Next hand dealing…
                  </p>
                )}
                <button type="button" className="btn btn--ghost" onClick={onHome}>
                  Leave
                </button>
              </>
            )
          ) : state.phase === 'hand_result' ? (
            passAndPlay && !recapReady ? (
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => setRecapReady(true)}
              >
                Ready to continue
              </button>
            ) : matchEndingHand ? (
              <button
                type="button"
                className="btn btn--primary"
                onClick={onShowMatchResults ?? onNextHand}
              >
                Final standings
              </button>
            ) : (
              <button type="button" className="btn btn--primary" onClick={onNextHand}>
                Next hand
              </button>
            )
          ) : passAndPlay && !recapReady ? (
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => setRecapReady(true)}
            >
              Ready to continue
            </button>
          ) : (
            <button type="button" className="btn btn--primary" onClick={onNewGame}>
              Rematch
            </button>
          )}
          {!online && (
            <button type="button" className="btn btn--ghost" onClick={onHome}>
              Home
            </button>
          )}
          <div className="overlay__links">
            {state.lastTrick && onReviewLastTrick && (
              <button type="button" className="overlay__link" onClick={onReviewLastTrick}>
                Last trick
              </button>
            )}
            <button
              type="button"
              className="overlay__link"
              onClick={() => {
                void shareOrCopy(
                  dailyShare ??
                    buildShareText({
                      game: 'Hearts',
                      title: gameOver ? (youWon ? 'I won!' : 'Match over') : `Hand ${state.handNumber}`,
                      lines: gameOver
                        ? SEATS.map((seat) => `${state.players[seat].name}: ${state.players[seat].totalScore}`)
                        : recapLines,
                    }),
                )
              }}
            >
              Share
            </button>
            <DailyShareNote show={dailyShare != null} />
          </div>
        </div>
      </div>
    </OverlayFrame>
  )
}