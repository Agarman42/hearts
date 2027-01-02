import { useCallback, useEffect, useMemo, useState } from 'react'
import { GAMES, gameMeta, type GameId } from '../games/registry'
import { getLatestSave } from '../gameSave'
import { savePhaseHint } from '../savePhaseHint'
import { dailyGoalChips, dailyGoalsSummary, goalsCompletedAllGames } from '../goals'
import { loadAchievements, visibleAchievements } from '../achievements'
import { loadEuchreAchievements, visibleEuchreAchievements } from '../achievements/euchre'
import { loadSpadesAchievements, visibleSpadesAchievements } from '../achievements/spades'

import { loadTrophyCase, visibleTrophies } from '../trophyCase'
import { loadStats, recentMatchesAllGames, winRate } from '../stats'
import { APP_NAME } from '../appBrand'
import { APP_BUILD, APP_VERSION } from '../appVersion'
import type { StatsOpenArg } from '../hooks/useCardTable'
import { dailyGoalLine } from '../dailyChallenge'
import { utcDateKey } from '../dailyDeal'
import { dailyButtonSubtitle, loadDailyStreaks, visibleStreak } from '../dailyResult'
import { extractRoomInvite, loadLastFriendsRoom, normalizeRoomCode } from '../multiplayer/lastRoom'
import {
  EUCHRE_HOUSE_PRESETS,
  HEARTS_HOUSE_PRESETS,
  SPADES_HOUSE_PRESETS,
} from '../games/tablePresets'
import { ensureTurnNotifications } from '../hooks/useYourTurnNudge'
import { EuchreNight } from './EuchreNight'
import { HomeCardFan } from './HomeCardFan'
import { PwaInstallTip } from './PwaInstallTip'
import './Home.css'

interface Props {
  saves: Partial<Record<GameId, boolean>>
  homeEpoch?: number
  showCareerBar?: boolean
  showDailyChallenges?: boolean
  showRecentMatches?: boolean
  onPlayGame: (id: GameId) => void
  onPlayDailyHearts?: () => void
  onPlayDailySpades?: () => void
  onPlayDailyEuchre?: () => void
  onContinueGame: (id: GameId) => void
  onPlayFriends: (id: GameId, presetId?: string) => void
  onJoinFriends: (code: string, gameId?: GameId) => void
  onSettings: () => void
  onStats?: (arg?: StatsOpenArg) => void
}

const GAME_ACCENT: Record<GameId, string> = {
  hearts: '♥',
  spades: '♠',
  euchre: '♦',
}

export function Home({
  saves,
  homeEpoch = 0,
  showCareerBar = true,
  showDailyChallenges = true,
  showRecentMatches = true,
  onPlayGame,
  onPlayDailyHearts,
  onPlayDailySpades,
  onPlayDailyEuchre,
  onContinueGame,
  onPlayFriends,
  onJoinFriends,
  onSettings,
  onStats,
}: Props) {
  const [pendingNewTable, setPendingNewTable] = useState<{
    gameId: GameId
    mode: 'replace' | 'other'
    pausedGameId?: GameId
    daily?: boolean
  } | null>(null)
  const [nightOpen, setNightOpen] = useState(false)
  const [joinCode, setJoinCode] = useState('')
  const [joinGame, setJoinGame] = useState<GameId | null>(null)
  const [hostOpen, setHostOpen] = useState(false)
  const [hostGame, setHostGame] = useState<GameId | null>(null)
  const [lastRoom, setLastRoom] = useState(loadLastFriendsRoom)
  useEffect(() => {
    setLastRoom(loadLastFriendsRoom())
  }, [homeEpoch])

  const requestNewTable = useCallback(
    (gameId: GameId) => {
      if (saves[gameId]) {
        setPendingNewTable({ gameId, mode: 'replace' })
        return
      }
      const pausedGameId = (['hearts', 'spades', 'euchre'] as GameId[]).find(
        (id) => id !== gameId && saves[id],
      )
      if (pausedGameId) {
        setPendingNewTable({ gameId, mode: 'other', pausedGameId })
        return
      }
      onPlayGame(gameId)
    },
    [onPlayGame, saves],
  )

  const requestDaily = useCallback(
    (gameId: GameId) => {
      const start =
        gameId === 'spades'
          ? onPlayDailySpades
          : gameId === 'euchre'
            ? onPlayDailyEuchre
            : onPlayDailyHearts
      if (!start) return
      if (saves[gameId]) {
        setPendingNewTable({ gameId, mode: 'replace', daily: true })
        return
      }
      const pausedGameId = (['hearts', 'spades', 'euchre'] as GameId[]).find(
        (id) => id !== gameId && saves[id],
      )
      if (pausedGameId) {
        setPendingNewTable({ gameId, mode: 'other', pausedGameId, daily: true })
        return
      }
      start()
    },
    [onPlayDailyEuchre, onPlayDailyHearts, onPlayDailySpades, saves],
  )

  const confirmNewTable = useCallback(() => {
    if (!pendingNewTable) return
    if (pendingNewTable.daily) {
      const start =
        pendingNewTable.gameId === 'spades'
          ? onPlayDailySpades
          : pendingNewTable.gameId === 'euchre'
            ? onPlayDailyEuchre
            : onPlayDailyHearts
      start?.()
    } else onPlayGame(pendingNewTable.gameId)
    setPendingNewTable(null)
  }, [onPlayDailyEuchre, onPlayDailyHearts, onPlayDailySpades, onPlayGame, pendingNewTable])

  const streaks = useMemo(() => {
    void homeEpoch
    return loadDailyStreaks()
  }, [homeEpoch])
  const heartsStats = useMemo(() => {
    void homeEpoch
    return loadStats('hearts')
  }, [homeEpoch])
  const spadesStats = useMemo(() => {
    void homeEpoch
    return loadStats('spades')
  }, [homeEpoch])
  const euchreStats = useMemo(() => {
    void homeEpoch
    return loadStats('euchre')
  }, [homeEpoch])
  const heartsUnlocked = useMemo(() => {
    void homeEpoch
    return loadAchievements('hearts')
  }, [homeEpoch])
  const spadesUnlocked = useMemo(() => {
    void homeEpoch
    return loadSpadesAchievements()
  }, [homeEpoch])
  const euchreUnlocked = useMemo(() => {
    void homeEpoch
    return loadEuchreAchievements()
  }, [homeEpoch])
  const globalTrophies = useMemo(() => {
    void homeEpoch
    return loadTrophyCase()
  }, [homeEpoch])
  const heartsRate = winRate(heartsStats)
  const spadesRate = winRate(spadesStats)
  const euchreRate = winRate(euchreStats)
  const combinedWins =
    heartsStats.matchesWon + spadesStats.matchesWon + euchreStats.matchesWon
  const showStats =
    heartsStats.matchesPlayed > 0 ||
    heartsStats.handsPlayed > 0 ||
    spadesStats.matchesPlayed > 0 ||
    euchreStats.matchesPlayed > 0
  const gameTrophyCount =
    visibleAchievements(heartsUnlocked).filter((a) => heartsUnlocked[a.id]).length +
    visibleSpadesAchievements(spadesUnlocked).filter((a) => spadesUnlocked[a.id]).length +
    visibleEuchreAchievements(euchreUnlocked).filter((a) => euchreUnlocked[a.id]).length
  const globalTrophyCount = visibleTrophies(globalTrophies).filter(
    (t) => globalTrophies[t.id],
  ).length
  const trophyCount = gameTrophyCount + globalTrophyCount
  const goalsDone = useMemo(() => {
    void homeEpoch
    return goalsCompletedAllGames()
  }, [homeEpoch])
  const dailySummary = useMemo(() => {
    void homeEpoch
    return dailyGoalsSummary()
  }, [homeEpoch])
  const storyGoal = useMemo(() => {
    void homeEpoch
    return dailyGoalChips()[0] ?? null
  }, [homeEpoch])
  const recentMatches = useMemo(() => {
    void homeEpoch
    return recentMatchesAllGames(5)
  }, [homeEpoch])
  const saveHints = useMemo(() => {
    void homeEpoch
    void saves.hearts
    void saves.spades
    void saves.euchre
    return {
      hearts: savePhaseHint('hearts'),
      spades: savePhaseHint('spades'),
      euchre: savePhaseHint('euchre'),
    }
  }, [homeEpoch, saves.hearts, saves.spades, saves.euchre])

  const formatMatchDate = (ts: number) =>
    new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

  const formatSavedAgo = (ts: number) => {
    const mins = Math.floor((Date.now() - ts) / 60000)
    if (mins < 1) return 'just now'
    if (mins < 60) return `${mins}m ago`
    const hrs = Math.floor(mins / 60)
    if (hrs < 24) return `${hrs}h ago`
    return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
  }

  const latestSave = useMemo(() => {
    void homeEpoch
    void saves.hearts
    void saves.spades
    void saves.euchre
    return getLatestSave()
  }, [homeEpoch, saves.hearts, saves.spades, saves.euchre])
  const continueGame = latestSave?.gameId

  if (nightOpen) return <EuchreNight onClose={() => setNightOpen(false)} />

  return (
    <div className="home">
      <div className="home__vignette" aria-hidden />
      <div className="home__lamp" aria-hidden />
      <div className="home__dust" aria-hidden />

      <main className="home__stage">
        <div className="home__top">
          <button type="button" className="home__top-btn" onClick={onSettings} aria-label="Settings">
            ⚙ Settings
          </button>
          {onStats && (
            <button
              type="button"
              className="home__top-btn"
              onClick={() => onStats()}
              aria-label="Career"
            >
              ✦ Career
            </button>
          )}
          <p className="home__version" aria-label={`Version ${APP_VERSION}, build ${APP_BUILD}`}>
            v{APP_VERSION} · build {APP_BUILD}
          </p>
        </div>
        <header className="home__hero" aria-labelledby="home-title">
          <div className="home__felt">
            <div className="home__felt-rim" aria-hidden />
            <div className="home__felt-noise" aria-hidden />
            <div className="home__felt-spotlight" aria-hidden />

            <div className="home__tableau">
              <HomeCardFan />
            </div>

            <div className="home__chip-pile home__chip-pile--left" aria-hidden>
              <span className="home__chip home__chip--gold" />
              <span className="home__chip home__chip--red" />
            </div>
            <div className="home__chip-pile home__chip-pile--right" aria-hidden>
              <span className="home__chip home__chip--navy" />
              <span className="home__chip home__chip--gold" />
            </div>

            <div className="home__brand">
              <div className="home__brand-glow" aria-hidden />
              <p className="home__kicker">Multi-game card table</p>
              <h1 id="home-title" className="home__title" aria-label={APP_NAME}>
                <span className="home__title-card">Card</span>
                <span className="home__title-parlour">Parlour</span>
              </h1>
              <p className="home__tagline">
                <span className="home__tagline-suit">♥</span>
                Hearts
                <span className="home__tagline-dot" aria-hidden>
                  ·
                </span>
                <span className="home__tagline-suit home__tagline-suit--dark">♠</span>
                Spades
                <span className="home__tagline-dot" aria-hidden>
                  ·
                </span>
                <span className="home__tagline-suit home__tagline-suit--red">♦</span>
                Euchre
              </p>
            </div>
          </div>
        </header>

        <section className="home__join" aria-label="Join a friends table">
          <p className="home__join-kicker">Friends</p>
          <button
            type="button"
            className="btn btn--primary home__host-btn"
            onClick={() => {
              ensureTurnNotifications()
              setHostOpen(true)
            }}
          >
            Host friends table
          </button>
          <form
            className="home__join-row"
            onSubmit={(e) => {
              e.preventDefault()
              const invite = extractRoomInvite(joinCode)
              if (invite.code.length !== 4) return
              ensureTurnNotifications()
              onJoinFriends(
                invite.code,
                invite.gameId ??
                  joinGame ??
                  (lastRoom?.code === invite.code ? lastRoom.gameId : undefined),
              )
            }}
          >
            <input
              className="home__join-input"
              inputMode="text"
              enterKeyHint="go"
              autoCapitalize="characters"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              maxLength={180}
              placeholder="Code or invite link"
              aria-label="Room code"
              value={joinCode}
              onChange={(e) => {
                const raw = e.target.value
                const invite = extractRoomInvite(raw)
                if (invite.code.length === 4 && raw.trim().length > 4) {
                  setJoinCode(invite.code)
                  setJoinGame(invite.gameId)
                  return
                }
                setJoinGame(null)
                setJoinCode(normalizeRoomCode(raw))
              }}
            />
            <button
              type="submit"
              className="btn btn--primary home__join-go"
              disabled={extractRoomInvite(joinCode).code.length !== 4}
            >
              Join
            </button>
          </form>
          {lastRoom && (
            <button
              type="button"
              className="home__join-rejoin home__join-rejoin--gold"
              onClick={() => {
                ensureTurnNotifications()
                onJoinFriends(lastRoom.code, lastRoom.gameId)
              }}
            >
              Rejoin {gameMeta(lastRoom.gameId).title} · {lastRoom.code}
            </button>
          )}
        </section>

        <ul className="home__games" aria-label="Choose a game">
          {GAMES.map((game) => {
            const hasSave = Boolean(saves[game.id])
            const isLatest = continueGame === game.id
            const tileClass = [
              'home__game-tile',
              `home__game-tile--${game.id}`,
              game.available ? '' : 'home__game-tile--soon',
              hasSave ? 'home__game-tile--resume' : '',
              isLatest ? 'home__game-tile--latest' : '',
            ]
              .filter(Boolean)
              .join(' ')

            return (
              <li key={game.id}>
                {hasSave ? (
                  <div
                    className={[
                      'home__game-stack',
                      isLatest ? 'home__game-stack--latest' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <button
                      type="button"
                      className={tileClass}
                      disabled={!game.available}
                      onClick={() => onContinueGame(game.id)}
                    >
                      <span className="home__game-plaque" aria-hidden>
                        <span className="home__game-plaque-icon">{GAME_ACCENT[game.id]}</span>
                      </span>
                      <span className="home__game-name">{game.title}</span>
                      <span className="home__game-sub">
                        {isLatest
                          ? `Resume · Latest${latestSave ? ` · ${formatSavedAgo(latestSave.savedAt)}` : ''}`
                          : 'Resume'}
                      </span>
                      {saveHints[game.id] && (
                        <span className="home__game-hint">{saveHints[game.id]}</span>
                      )}
                      <span className="home__game-resume-bar" aria-hidden />
                    </button>
                    <div className="home__game-actions">
                      <button
                        type="button"
                        className="home__game-new"
                        disabled={!game.available}
                        onClick={() => requestNewTable(game.id)}
                      >
                        New table
                      </button>
                      {game.available && (
                        <button
                          type="button"
                          className="home__game-friends"
                          onClick={() => onPlayFriends(game.id)}
                        >
                          Friends
                        </button>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="home__game-stack">
                    <button
                      type="button"
                      className={tileClass}
                      disabled={!game.available}
                      onClick={() => requestNewTable(game.id)}
                    >
                      <span className="home__game-plaque" aria-hidden>
                        <span className="home__game-plaque-icon">{GAME_ACCENT[game.id]}</span>
                      </span>
                      <span className="home__game-name">{game.title}</span>
                      <span className="home__game-sub">{game.subtitle}</span>
                      {!game.available && <span className="home__game-soon">Soon</span>}
                    </button>
                    {game.available && (
                      <button
                        type="button"
                        className="home__game-friends"
                        onClick={() => onPlayFriends(game.id)}
                      >
                        Friends
                      </button>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>

        <div className="home__rail">
          {onStats && showCareerBar && (
            <button
              type="button"
              className="home__career"
              onClick={() => onStats()}
              aria-label="Wins, trophies, and goals"
            >
              <span className="home__career-cell">
                <span className="home__career-icon" aria-hidden>
                  ✦
                </span>
                <strong className="home__career-num">{combinedWins}</strong>
                <span className="home__career-lbl">Wins</span>
              </span>
              <span className="home__career-divider" aria-hidden />
              <span className="home__career-cell">
                <span className="home__career-icon" aria-hidden>
                  🏆
                </span>
                <strong className="home__career-num">{trophyCount}</strong>
                <span className="home__career-lbl">Trophies</span>
              </span>
              <span className="home__career-divider" aria-hidden />
              <span className="home__career-cell">
                <span className="home__career-icon" aria-hidden>
                  ◎
                </span>
                <strong className="home__career-num">{goalsDone}</strong>
                <span className="home__career-lbl">Goals</span>
              </span>
              {showStats && (heartsStats.matchesPlayed > 0 ||
                spadesStats.matchesPlayed > 0 ||
                euchreStats.matchesPlayed > 0) && (
                <span className="home__career-rates">
                  {heartsStats.matchesPlayed > 0 && (
                    <span>
                      ♥ {heartsRate != null ? `${heartsRate}%` : 'n/a'}
                    </span>
                  )}
                  {spadesStats.matchesPlayed > 0 && (
                    <span>
                      ♠ {spadesRate != null ? `${spadesRate}%` : 'n/a'}
                    </span>
                  )}
                  {euchreStats.matchesPlayed > 0 && (
                    <span>
                      ♦ {euchreRate != null ? `${euchreRate}%` : 'n/a'}
                    </span>
                  )}
                </span>
              )}
            </button>
          )}

          {recentMatches.length > 0 && onStats && showRecentMatches && (
            <section className="home__recent" aria-labelledby="home-recent-title">
              <header className="home__recent-head">
                <h2 id="home-recent-title" className="home__recent-title">
                  Recent matches
                </h2>
                <p className="home__recent-sub">Latest results across all games</p>
              </header>
              <ul className="home__recent-list">
                {recentMatches.map((m) => {
                  const meta = gameMeta(m.gameId)
                  return (
                    <li key={`${m.gameId}-${m.at}`}>
                      <button
                        type="button"
                        className={[
                          'home__recent-row',
                          m.won ? 'home__recent-row--win' : '',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => onStats(m.gameId)}
                        aria-label={`${meta.title} ${m.won ? 'win' : 'loss'} on ${formatMatchDate(m.at)}. You scored ${m.yourScore}, winner ${m.winnerScore}. ${m.handsInMatch} hands.`}
                      >
                        <span className="home__recent-game" aria-hidden>
                          {meta.icon}
                        </span>
                        <span className="home__recent-body">
                          <span className="home__recent-kicker">
                            {meta.title} · {formatMatchDate(m.at)}
                          </span>
                          <span className="home__recent-score">
                            <span className="home__recent-result">{m.won ? 'Win' : 'Loss'}</span>
                            {' · '}
                            You {m.yourScore} · winner {m.winnerScore}
                          </span>
                          <span className="home__recent-meta">
                            {m.handsInMatch} hand{m.handsInMatch === 1 ? '' : 's'}
                            {m.gameId === 'hearts' && m.moonsShot > 0 && ` · ${m.moonsShot} moon`}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
            </section>
          )}

          {onPlayDailyHearts && (
            <button
              type="button"
              className="home__challenges-btn home__daily-btn"
              onClick={() => requestDaily('hearts')}
            >
              <span className="home__challenges-btn__icon" aria-hidden>
                ♥
              </span>
              <span className="home__challenges-btn__body">
                <span className="home__challenges-btn__title">Today&apos;s Hearts hand</span>
                <span className="home__challenges-btn__sub">
                  {dailyGoalLine('hearts', utcDateKey())} {dailyButtonSubtitle(visibleStreak(streaks.hearts, utcDateKey()))}
                </span>
              </span>
            </button>
          )}
          {onPlayDailySpades && (
            <button
              type="button"
              className="home__challenges-btn home__daily-btn"
              onClick={() => requestDaily('spades')}
            >
              <span className="home__challenges-btn__icon" aria-hidden>
                ♠
              </span>
              <span className="home__challenges-btn__body">
                <span className="home__challenges-btn__title">Today&apos;s Spades hand</span>
                <span className="home__challenges-btn__sub">
                  {dailyGoalLine('spades', utcDateKey())} {dailyButtonSubtitle(visibleStreak(streaks.spades, utcDateKey()))}
                </span>
              </span>
            </button>
          )}
          {onPlayDailyEuchre && (
            <button
              type="button"
              className="home__challenges-btn home__daily-btn"
              onClick={() => requestDaily('euchre')}
            >
              <span className="home__challenges-btn__icon" aria-hidden>
                ♦
              </span>
              <span className="home__challenges-btn__body">
                <span className="home__challenges-btn__title">Today&apos;s Euchre hand</span>
                <span className="home__challenges-btn__sub">
                  {dailyGoalLine('euchre', utcDateKey())} {dailyButtonSubtitle(visibleStreak(streaks.euchre, utcDateKey()))}
                </span>
              </span>
            </button>
          )}

          <button
            type="button"
            className="home__challenges-btn home__daily-btn"
            onClick={() => setNightOpen(true)}
          >
            <span className="home__challenges-btn__icon" aria-hidden>
              ♦
            </span>
            <span className="home__challenges-btn__body">
              <span className="home__challenges-btn__title">Euchre night</span>
              <span className="home__challenges-btn__sub">
                12, 16, or 20 players · scores stay on this phone
              </span>
            </span>
          </button>

          {dailySummary.total > 0 && onStats && showDailyChallenges && (
            <button
              type="button"
              className="home__challenges-btn"
              onClick={() => onStats({ focus: 'daily-challenges' })}
              aria-label={`Today's challenges: ${dailySummary.completed} of ${dailySummary.total} completed. View daily challenge details.`}
            >
              <span className="home__challenges-btn__icon" aria-hidden>
                ◎
              </span>
              <span className="home__challenges-btn__body">
                <span className="home__challenges-btn__title">Today&apos;s challenges</span>
                <span className="home__challenges-btn__sub">
                  {storyGoal
                    ? `${storyGoal.title} · ${storyGoal.current}/${storyGoal.target}`
                    : `${dailySummary.completed}/${dailySummary.total} completed · view dailies`}
                </span>
              </span>
              <span className="home__challenges-btn__count" aria-hidden>
                {dailySummary.completed}/{dailySummary.total}
              </span>
            </button>
          )}

          <PwaInstallTip />
        </div>
      </main>

      {pendingNewTable && (
        <div className="home-confirm" role="dialog" aria-labelledby="home-confirm-title">
          <button
            type="button"
            className="home-confirm__backdrop"
            aria-label="Dismiss dialog"
            onClick={() => setPendingNewTable(null)}
          />
          <div className="home-confirm__card">
            <p className="home-confirm__eyebrow">
              {pendingNewTable.mode === 'replace' ? 'In-progress match' : 'Match in progress'}
            </p>
            <h2 id="home-confirm-title" className="home-confirm__title">
              {pendingNewTable.mode === 'replace'
                ? `Start a new ${gameMeta(pendingNewTable.gameId).title} table?`
                : `Start ${gameMeta(pendingNewTable.gameId).title} anyway?`}
            </h2>
            <p className="home-confirm__sub">
              {pendingNewTable.mode === 'replace'
                ? 'Your saved match will be discarded. Career stats and achievements are kept.'
                : `Your ${gameMeta(pendingNewTable.pausedGameId!).title} match stays saved on the home screen. Resume it anytime.`}
            </p>
            {pendingNewTable.mode === 'replace' && saveHints[pendingNewTable.gameId] && (
              <p className="home-confirm__hint">{saveHints[pendingNewTable.gameId]}</p>
            )}
            {pendingNewTable.mode === 'other' &&
              pendingNewTable.pausedGameId &&
              saveHints[pendingNewTable.pausedGameId] && (
                <p className="home-confirm__hint">
                  Paused · {saveHints[pendingNewTable.pausedGameId]}
                </p>
              )}
            <div className="home-confirm__actions">
              <button
                type="button"
                className="btn btn--ghost btn--lg"
                onClick={() => setPendingNewTable(null)}
              >
                Cancel
              </button>
              <button type="button" className="btn btn--primary btn--lg" onClick={confirmNewTable}>
                New table
              </button>
            </div>
          </div>
        </div>
      )}

      {hostOpen && (
        <div className="home-confirm" role="dialog" aria-labelledby="home-host-title">
          <button
            type="button"
            className="home-confirm__backdrop"
            aria-label="Dismiss dialog"
            onClick={() => {
              setHostOpen(false)
              setHostGame(null)
            }}
          />
          <div className="home-confirm__card">
            <p className="home-confirm__eyebrow">Friends table</p>
            <h2 id="home-host-title" className="home-confirm__title">
              {hostGame ? 'House table?' : 'Host which game?'}
            </h2>
            <div className="home-confirm__actions">
              {!hostGame
                ? GAMES.filter((g) => g.available).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className="btn btn--primary btn--lg"
                      onClick={() => setHostGame(g.id)}
                    >
                      {g.icon} {g.title}
                    </button>
                  ))
                : (
                    hostGame === 'spades'
                      ? SPADES_HOUSE_PRESETS
                      : hostGame === 'euchre'
                        ? EUCHRE_HOUSE_PRESETS
                        : HEARTS_HOUSE_PRESETS
                  ).map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      className="btn btn--primary btn--lg"
                      onClick={() => {
                        const id = hostGame
                        setHostOpen(false)
                        setHostGame(null)
                        onPlayFriends(id, preset.id)
                      }}
                    >
                      {preset.label}
                      <span className="home-confirm__hint">{preset.description}</span>
                    </button>
                  ))}
              {hostGame && (
                <button type="button" className="btn btn--ghost btn--lg" onClick={() => setHostGame(null)}>
                  Back
                </button>
              )}
              <button
                type="button"
                className="btn btn--ghost btn--lg"
                onClick={() => {
                  setHostOpen(false)
                  setHostGame(null)
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}