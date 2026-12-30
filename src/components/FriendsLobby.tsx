import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { Seat } from '../core/types'
import { SEATS } from '../core/types'
import { gameMeta, type GameId } from '../games/registry'
import { getLegalForHuman as getLegalHearts } from '../games/hearts/engine'
import { getLegalForHuman as getLegalSpades } from '../games/spades/engine'
import { getLegalForHuman as getLegalEuchre } from '../games/euchre/engine'
import { cleanDisplayName } from '../displayName'
import { canStart } from '../multiplayer/lobby'
import { screenSlot, seatOfPlayer } from '../multiplayer/seats'
import { previewChairName } from '../multiplayer/identity'
import { lobbyRosterLine } from '../multiplayer/lobby'
import { useOnlineGame } from '../hooks/useOnlineGame'
import { createRoomOnce, emptyCreateRoomCache, postCreateRoom } from '../multiplayer/createRoom'
import { clearLastFriendsRoom, isStandaloneDisplay, saveLastFriendsRoom } from '../multiplayer/lastRoom'
import { formatRoomRules, snapshotRoomRules } from '../multiplayer/roomRules'
import {
  clockLine,
  computerSeatLabel,
  linkStatusLine,
  partnerLine,
  waitingForHostLine,
  watchingLine,
} from '../multiplayer/tableStatus'
import type { RoomRulesSnapshot } from '../multiplayer/protocol'
import { ensureTurnNotifications, useYourTurnNudge } from '../hooks/useYourTurnNudge'
import type { GameSpeed } from '../prefs'
import { tableErrorModel } from '../tableError'
import { useOnlineCareer } from '../hooks/useOnlineCareer'
import { markOnlineMatchAbandoned } from '../onlineCareer'
import type { Achievement } from '../achievements'
import type { ToastUnlock } from '../hooks/useAchievementToast'
import { ConnectionBanner, TurnClockBanner } from './ConnectionBanner'
import { AppVersionStamp } from './AppVersionStamp'
import { TableError } from './TableError'
import { EuchreTable } from './EuchreTable'
import { SpadesTable } from './SpadesTable'
import { Table } from './Table'
import './FriendsLobby.css'

type ChairPos = 'north' | 'west' | 'east' | 'south'

const SLOT_POS: Record<Seat, ChairPos> = {
  0: 'south',
  1: 'west',
  2: 'north',
  3: 'east',
}

const FREEZE_TARGET =
  'button, a, input, select, textarea, [role="button"], .hand__slot'

/** Dim and lock the felt after the connection has stopped. The banner stays outside. */
function FrozenTable({ frozen, children }: { frozen: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = ref.current
    if (!root || !frozen) return
    const touched: { el: HTMLElement; had: boolean; prev: string | null }[] = []
    root.querySelectorAll<HTMLElement>(FREEZE_TARGET).forEach((el) => {
      if (el.dataset.freezeLock === '1') return
      if (el.getAttribute('aria-disabled') === 'true') return
      touched.push({
        el,
        had: el.hasAttribute('aria-disabled'),
        prev: el.getAttribute('aria-disabled'),
      })
      el.dataset.freezeLock = '1'
      el.setAttribute('aria-disabled', 'true')
    })
    return () => {
      for (const item of touched) {
        delete item.el.dataset.freezeLock
        if (!item.had) item.el.removeAttribute('aria-disabled')
        else if (item.prev != null) item.el.setAttribute('aria-disabled', item.prev)
      }
    }
  }, [frozen, children])
  return (
    <div ref={ref} className={frozen ? 'table-frozen table-frozen--on' : 'table-frozen'}>
      {children}
      {frozen ? <div className="table-frozen__shield" aria-hidden /> : null}
    </div>
  )
}

interface Props {
  wsUrl: string
  gameId: GameId
  name: string
  initialCode?: string | null
  onLeave: () => void
  feltStyle?: string
  hapticsEnabled?: boolean
  soundEnabled?: boolean
  humorMode?: boolean
  leftHandLayout?: boolean
  gameSpeed?: GameSpeed
  coachTipsEnabled?: boolean
  skipRecaps?: boolean
  onLobbyGame?: (gameId: GameId) => void
  onSettings?: () => void
  onDisplayName?: (name: string) => void
  houseRules?: RoomRulesSnapshot
  achievementToast?: ToastUnlock | null
  onAchievementDone?: () => void
  onUnlocks?: (items: Achievement[]) => void
}

function readUrlRoom(): string | null {
  if (typeof window === 'undefined') return null
  const raw = new URLSearchParams(window.location.search).get('room')
  if (!raw) return null
  const code = raw.trim().toUpperCase()
  return code.length >= 4 ? code.slice(0, 4) : null
}

function writeRoomToUrl(code: string, gameId: GameId): void {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  url.searchParams.set('room', code)
  url.searchParams.set('game', gameId)
  window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
}

function clearRoomFromUrl(): void {
  if (typeof window === 'undefined') return
  const url = new URL(window.location.href)
  url.searchParams.delete('room')
  url.searchParams.delete('game')
  const q = url.searchParams.toString()
  window.history.replaceState({}, '', `${url.pathname}${q ? `?${q}` : ''}${url.hash}`)
}

function shareUrl(code: string, gameId: GameId): string {
  const path = typeof window === 'undefined' ? '/' : window.location.pathname
  const origin = typeof window === 'undefined' ? '' : window.location.origin
  return `${origin}${path}?room=${code}&game=${gameId}`
}

function LobbyChairName({
  name,
  empty,
  isYou,
  host,
  away,
  ready,
  onCommit,
}: {
  name: string
  empty: boolean
  isYou: boolean
  host?: boolean
  away?: boolean
  ready?: boolean
  onCommit: (name: string) => void
}) {
  const [draft, setDraft] = useState(name)
  useEffect(() => {
    setDraft(name)
  }, [name])
  return (
    <label className="friends-lobby__name-edit">
      <input
        className="friends-lobby__chair-input"
        value={draft}
        maxLength={16}
        aria-label={empty ? 'Name this open seat' : `Rename ${name}`}
        placeholder={empty ? 'Computer name' : 'Name'}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          const next = draft.trim()
          if (!next) {
            setDraft(name)
            return
          }
          if (next !== name) onCommit(next)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
      <span className="friends-lobby__chair-tags">
        {isYou ? 'You' : empty ? computerSeatLabel() : ''}
        {host ? ' · host' : ''}
        {away ? ' · away' : ''}
        {!empty && !host ? (ready ? ' · ready' : ' · not ready') : ''}
      </span>
    </label>
  )
}

export function FriendsLobby({
  wsUrl,
  gameId,
  name,
  initialCode = null,
  onLeave,
  feltStyle = 'green',
  hapticsEnabled = true,
  soundEnabled = false,
  humorMode = false,
  leftHandLayout = false,
  gameSpeed = 'fast',
  coachTipsEnabled = true,
  skipRecaps = false,
  onLobbyGame,
  onSettings,
  onDisplayName,
  houseRules,
  achievementToast = null,
  onAchievementDone,
  onUnlocks,
}: Props) {
  const [nameDraft, setNameDraft] = useState(name === 'You' ? '' : name)
  const [nameReady, setNameReady] = useState(() => Boolean(name.trim()) && name.trim() !== 'You')
  const [code, setCode] = useState<string | null>(() => initialCode ?? readUrlRoom())
  const [createError, setCreateError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)
  const [copied, setCopied] = useState<'code' | 'link' | null>(null)
  const createCache = useRef(emptyCreateRoomCache())

  useEffect(() => {
    if (!nameReady) return
    if (code) {
      writeRoomToUrl(code, gameId)
      return
    }
    let cancelled = false
    setCreating(true)
    setCreateError(null)
    createRoomOnce(createCache.current, () =>
      postCreateRoom(wsUrl, gameId, name, houseRules ?? snapshotRoomRules(gameId, {})),
    )
      .then((next) => {
        if (cancelled) return
        setCode(next.code)
        writeRoomToUrl(next.code, gameId)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setCreateError(err instanceof Error ? err.message : 'Could not create room.')
      })
      .finally(() => {
        if (!cancelled) setCreating(false)
      })
    return () => {
      cancelled = true
    }
  }, [code, gameId, name, wsUrl, houseRules, nameReady])

  const retryCreate = useCallback(() => {
    createCache.current = emptyCreateRoomCache()
    setCreateError(null)
    setCode(null)
  }, [])

  const joinName = nameReady
    ? name.trim() || nameDraft.trim()
    : name.trim() && name.trim() !== 'You'
      ? name.trim()
      : ''
  const online = useOnlineGame({
    wsUrl,
    code,
    name: joinName,
    gameId,
  })
  const mySeat =
    seatOfPlayer(online.lobby?.chairs, online.playerId) ??
    online.view?.viewerSeat ??
    online.mySeat
  useOnlineCareer({
    room: code,
    view: online.view,
    mySeat,
    onUnlocks,
  })
  useYourTurnNudge(online.view, mySeat, {
    hapticsEnabled,
    soundEnabled,
  })
  const sendOnline = online.send
  const lobbyGame = online.lobby?.gameId
  useEffect(() => {
    if (lobbyGame && lobbyGame !== gameId) onLobbyGame?.(lobbyGame)
  }, [lobbyGame, gameId, onLobbyGame])
  const tableGame = lobbyGame ?? gameId
  const meta = gameMeta(tableGame)
  const hasPartners = meta.hasPartners
  const [coachOpen, setCoachOpen] = useState(false)
  const joinedFromLink = Boolean(initialCode)

  useEffect(() => {
    if (code) saveLastFriendsRoom({ code, gameId: tableGame })
  }, [code, tableGame])

  useEffect(() => {
    if (!nameReady || mySeat == null || !online.connected) return
    const next = cleanDisplayName(name.trim() || nameDraft.trim())
    if (!next) return
    sendOnline({ type: 'set_name', seat: mySeat, name: next })
  }, [nameReady, mySeat, online.connected, name, nameDraft, sendOnline])

  useEffect(() => {
    if (!online.connected) return
    sendOnline({ type: 'hold_clock', hold: coachOpen })
  }, [coachOpen, online.connected, sendOnline])

  const leaving = useRef(false)
  const handleLeave = useCallback(() => {
    if (leaving.current) return
    leaving.current = true
    // Stay on the socket briefly so the host handoff arrives before the close.
    online.send({ type: 'leave' })
    const matchLive =
      online.view != null &&
      online.view.state.phase !== 'game_over' &&
      !online.view.state.matchComplete
    if (matchLive) markOnlineMatchAbandoned(code)
    window.setTimeout(() => {
      clearLastFriendsRoom()
      clearRoomFromUrl()
      onLeave()
    }, 250)
  }, [online, onLeave, code])

  const copyText = useCallback(async (text: string, kind: 'code' | 'link') => {
    try {
      await navigator.clipboard.writeText(text)
      setCopied(kind)
      window.setTimeout(() => setCopied(null), 1600)
    } catch {
      setCopied(null)
    }
  }, [])

  const onCopyCode = useCallback(() => {
    if (code) void copyText(code, 'code')
  }, [code, copyText])

  const onShare = useCallback(async () => {
    if (!code) return
    const url = shareUrl(code, gameId)
    const share = navigator.share
    if (typeof share === 'function') {
      try {
        await share.call(navigator, {
          title: `${meta.title} with friends`,
          text: `Join my ${meta.title} table in Card Parlour. Code ${code}. Open the home-screen app and tap Join with code, or use this link.`,
          url,
        })
        return
      } catch {
        /* fall through to copy */
      }
    }
    await copyText(url, 'link')
  }, [code, copyText, gameId, meta.title])

  const smsHref = code
    ? `sms:?&body=${encodeURIComponent(`Join my ${meta.title} table. Code ${code} ${shareUrl(code, gameId)}`)}`
    : undefined

  const startReady = online.lobby ? canStart(online.lobby, online.playerId ?? undefined) : false
  const emptyCount = online.lobby
    ? SEATS.filter((s) => online.lobby!.chairs[s] == null).length
    : 0
  const pendingForMe =
    online.lobby?.pendingSwap &&
    mySeat != null &&
    online.lobby.pendingSwap.toSeat === mySeat
      ? online.lobby.pendingSwap
      : null
  const isHost = online.playerId != null && online.playerId === online.lobby?.hostId
  const inRoom = online.lobby != null || online.view != null
  const hostOccupant = online.lobby
    ? (SEATS.map((seat) => online.lobby!.chairs[seat]).find(
        (chair) => chair?.playerId === online.lobby!.hostId,
      ) ?? null)
    : null
  const hostName = hostOccupant?.name?.trim() || 'the host'
  const hostAway = Boolean(hostOccupant && !hostOccupant.connected)
  const errorSheet = tableErrorModel({
    inRoom,
    fatalKind: online.fatalKind,
    fatal: online.fatal,
    errorCode: online.error?.code,
    errorMessage: online.error?.message,
    createError: !code && !creating ? createError : null,
  })
  const awaySeats = {
    0: online.lobby?.chairs[0] != null && !online.lobby.chairs[0].connected,
    1: online.lobby?.chairs[1] != null && !online.lobby.chairs[1].connected,
    2: online.lobby?.chairs[2] != null && !online.lobby.chairs[2].connected,
    3: online.lobby?.chairs[3] != null && !online.lobby.chairs[3].connected,
  }
  const [dealNote, setDealNote] = useState<string | null>(null)
  const prevHostId = useRef<string | null>(null)
  useEffect(() => {
    const next = online.lobby?.hostId ?? null
    const inMatch = online.view != null && online.lobby?.phase !== 'lobby'
    const becameHost =
      next != null &&
      next === online.playerId &&
      prevHostId.current !== next &&
      (prevHostId.current != null || inMatch)
    if (becameHost) {
      setDealNote(inMatch ? 'You are the host now. You start the next game.' : 'You deal now.')
    }
    prevHostId.current = next
  }, [online.lobby?.hostId, online.lobby?.phase, online.playerId, online.view])
  useEffect(() => {
    if (!dealNote) return
    const timer = window.setTimeout(() => setDealNote(null), 6000)
    return () => window.clearTimeout(timer)
  }, [dealNote])
  const renameSeat = useCallback(
    (seat: Seat, next: string) => {
      const name = next.trim().slice(0, 16)
      if (!name) return
      online.send({ type: 'set_name', seat, name })
      if (seat === mySeat) onDisplayName?.(name)
    },
    [online, mySeat, onDisplayName],
  )
  const pausedSeat = online.paused?.seat
  const canReplace =
    online.connected &&
    online.paused != null &&
    online.playerId != null &&
    (pausedSeat == null || online.lobby?.chairs[pausedSeat]?.playerId !== online.playerId)
  const waitName = (() => {
    const view = online.view
    const seat = mySeat
    if (!view || seat == null || online.paused) return null
    const turn = view.state.whoseTurn
    if (turn == null || turn === seat) return null
    const phase = view.state.phase
    if (phase !== 'playing' && phase !== 'bidding' && phase !== 'discard' && phase !== 'loner_choice') {
      return null
    }
    return view.state.players[turn]?.name ?? null
  })()
  const banner = (
    <>
      <ConnectionBanner
        connected={online.connected}
        quiet={!code}
        stopped={online.fatal}
        paused={online.paused}
        canReplace={canReplace}
        onReplace={() => online.send({ type: 'vote_replace_ai', approve: true })}
        onRetry={
          online.fatalKind === 'stopped' || online.fatalKind === 'unreachable'
            ? () => online.retry()
            : undefined
        }
        onHome={online.fatal ? handleLeave : undefined}
        onRefresh={online.fatalKind === 'update' ? () => window.location.reload() : undefined}
      />
      {dealNote && (
        <div className="connection-banner connection-banner--clock" role="status">
          <p className="connection-banner__text">{dealNote}</p>
        </div>
      )}
      {online.turnUntil != null && online.fatal == null && (
        <TurnClockBanner until={online.turnUntil} hapticsEnabled={hapticsEnabled} />
      )}
      {online.clockNote && (
        <div className="connection-banner connection-banner--clock" role="status">
          <p className="connection-banner__text">{online.clockNote}</p>
        </div>
      )}
      {online.lobby && !online.view && (
        <ul className="friends-lobby__rules friends-lobby__rules--bar" aria-label="House rules">
          {formatRoomRules(online.lobby.rules, tableGame).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
    </>
  )
  const onRematch = () => {
    if (isHost) online.send({ type: 'rematch' })
  }

  const roomGone =
    online.fatalKind === 'bad_code' ||
    online.fatalKind === 'closed' ||
    online.error?.code === 'room_full'
  if (errorSheet && !inRoom && (roomGone || nameReady)) {
    return (
      <TableError
        title={meta.title}
        model={errorSheet}
        onHome={handleLeave}
        onPrimary={
          errorSheet.action === 'refresh'
            ? () => window.location.reload()
            : errorSheet.action === 'retry'
              ? () => {
                  if (createError && !code) retryCreate()
                  else online.retry()
                }
              : undefined
        }
      />
    )
  }

  if (!nameReady) {
    return (
      <div className="friends-lobby">
        <div className="friends-lobby__vignette" aria-hidden />
        <main className="friends-lobby__stage">
          <form
            className="friends-lobby__name-gate"
            onSubmit={(e) => {
              e.preventDefault()
              const trimmed = nameDraft.trim()
              if (!trimmed) return
              const next = cleanDisplayName(trimmed)
              setNameDraft(next)
              onDisplayName?.(next)
              setNameReady(true)
            }}
          >
            <p className="friends-lobby__kicker">Friends table</p>
            <h1 className="friends-lobby__title">What should we call you?</h1>
            <input
              className="friends-lobby__name-input"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              maxLength={16}
              autoComplete="nickname"
              placeholder="Your name"
              aria-label="Your name at the table"
            />
            {code && !online.connected && !online.fatal && (
              <p className="friends-lobby__status" role="status">
                Checking that table…
              </p>
            )}
            <button type="submit" className="btn btn--primary btn--lg" disabled={!nameDraft.trim()}>
              Sit down
            </button>
          </form>
        </main>
      </div>
    )
  }

  const watching =
    online.view != null &&
    mySeat != null &&
    !online.view.state.players[mySeat].isHuman

  if (online.view?.gameId === 'hearts' && mySeat != null) {
    const view = online.view
    const noop = () => {}
    return (
      <div className="friends-play">
      {banner}
      <FrozenTable frozen={online.fatal != null}>
      <Table
        state={view.state}
        legal={getLegalHearts(view.state, mySeat)}
        mySeat={mySeat}
        online
        canRematch={isHost}
        hostName={hostName}
        hostAway={hostAway}
        onOnlineAction={online.sendAction}
        feltStyle={feltStyle}
        hapticsEnabled={hapticsEnabled}
        soundEnabled={soundEnabled}
        humorMode={humorMode}
        leftHandLayout={leftHandLayout}
        gameSpeed={gameSpeed}
        coachTipsEnabled={coachTipsEnabled}
        skipRecaps={skipRecaps}
        achievementToast={achievementToast}
        onAchievementDone={onAchievementDone}
        roomCode={code}
        connected={online.connected}
        connectionStopped={online.fatal != null}
        latencyMs={online.latencyMs}
        awaySeats={awaySeats}
        passAndPlay={false}
        humanSeats={{ 0: mySeat === 0, 1: mySeat === 1, 2: mySeat === 2, 3: mySeat === 3 }}
        onCoachOpenChange={setCoachOpen}
        onCardClick={noop}
        onConfirmPass={noop}
        onAcceptReceived={noop}
        onAckPassComplete={noop}
        onNextHand={noop}
        onNewGame={onRematch}
        onHome={handleLeave}
        onSettings={onSettings ?? noop}
        onStartOver={handleLeave}
        onAbandon={handleLeave}
        onlineWarning={online.error?.message ?? null}
      />
      </FrozenTable>
      {watching && (
        <p className="friends-lobby__watch" role="status">
          {watchingLine()}
        </p>
      )}
      </div>
    )
  }

  if (online.view?.gameId === 'spades' && mySeat != null) {
    const view = online.view
    const noop = () => {}
    return (
      <div className="friends-play">
      {banner}
      <FrozenTable frozen={online.fatal != null}>
      <SpadesTable
        state={view.state}
        legal={getLegalSpades(view.state, mySeat)}
        mySeat={mySeat}
        online
        canRematch={isHost}
        hostName={hostName}
        hostAway={hostAway}
        onOnlineAction={online.sendAction}
        feltStyle={feltStyle}
        hapticsEnabled={hapticsEnabled}
        soundEnabled={soundEnabled}
        humorMode={humorMode}
        leftHandLayout={leftHandLayout}
        gameSpeed={gameSpeed}
        coachTipsEnabled={coachTipsEnabled}
        skipRecaps={skipRecaps}
        achievementToast={achievementToast}
        onAchievementDone={onAchievementDone}
        roomCode={code}
        connected={online.connected}
        connectionStopped={online.fatal != null}
        latencyMs={online.latencyMs}
        awaySeats={awaySeats}
        passAndPlay={false}
        humanSeats={{ 0: mySeat === 0, 1: mySeat === 1, 2: mySeat === 2, 3: mySeat === 3 }}
        onCoachOpenChange={setCoachOpen}
        onCardClick={noop}
        onSubmitBid={noop}
        onNextHand={noop}
        onNewGame={onRematch}
        onHome={handleLeave}
        onSettings={onSettings ?? noop}
        onStartOver={handleLeave}
        onAbandon={handleLeave}
        onlineWarning={online.error?.message ?? null}
      />
      </FrozenTable>
      {watching && (
        <p className="friends-lobby__watch" role="status">
          {watchingLine()}
        </p>
      )}
      </div>
    )
  }

  if (online.view?.gameId === 'euchre' && mySeat != null) {
    const view = online.view
    const noop = () => {}
    return (
      <div className="friends-play">
      {banner}
      <FrozenTable frozen={online.fatal != null}>
      <EuchreTable
        state={view.state}
        legal={getLegalEuchre(view.state, mySeat)}
        mySeat={mySeat}
        online
        canRematch={isHost}
        hostName={hostName}
        hostAway={hostAway}
        onOnlineAction={online.sendAction}
        feltStyle={feltStyle}
        hapticsEnabled={hapticsEnabled}
        soundEnabled={soundEnabled}
        humorMode={humorMode}
        leftHandLayout={leftHandLayout}
        gameSpeed={gameSpeed}
        coachTipsEnabled={coachTipsEnabled}
        skipRecaps={skipRecaps}
        achievementToast={achievementToast}
        onAchievementDone={onAchievementDone}
        roomCode={code}
        connected={online.connected}
        connectionStopped={online.fatal != null}
        latencyMs={online.latencyMs}
        awaySeats={awaySeats}
        passAndPlay={false}
        humanSeats={{ 0: mySeat === 0, 1: mySeat === 1, 2: mySeat === 2, 3: mySeat === 3 }}
        onCoachOpenChange={setCoachOpen}
        onCardClick={noop}
        onPass={noop}
        onOrderUp={noop}
        onNameTrump={noop}
        onGoAlone={noop}
        onWithPartner={noop}
        onAckTrumpCall={noop}
        onAckLonerChoice={noop}
        onAckDiscardComplete={noop}
        onNextHand={noop}
        onNewGame={onRematch}
        onHome={handleLeave}
        onSettings={onSettings ?? noop}
        onStartOver={handleLeave}
        onAbandon={handleLeave}
        onlineWarning={online.error?.message ?? null}
        onRenameSeat={renameSeat}
      />
      </FrozenTable>
      {watching && (
        <p className="friends-lobby__watch" role="status">
          {watchingLine()}
        </p>
      )}
      </div>
    )
  }

  if (online.lobby && online.playerId && mySeat == null && online.lobby.phase !== 'lobby') {
    const openSeats = SEATS.filter((seat) => online.lobby!.chairs[seat] == null)
    return (
      <div className="friends-lobby">
        {banner}
        <div className="friends-lobby__vignette" aria-hidden />
        <main className="friends-lobby__stage">
          <div className="friends-lobby__starting" role="status">
            <p className="friends-lobby__kicker">{meta.title}</p>
            <AppVersionStamp />
            <h1 className="friends-lobby__title">This hand already started</h1>
            <p className="friends-lobby__sub">
              {openSeats.length > 0
                ? 'A computer is holding an open chair. Sit there, or wait for the next hand.'
                : 'Every chair has a person. Wait for the next hand, then sit if a computer is in.'}
            </p>
            {openSeats.map((seat) => (
              <button
                key={seat}
                type="button"
                className="btn btn--primary btn--lg"
                onClick={() => online.send({ type: 'sit', seat })}
              >
                Sit in the open chair
              </button>
            ))}
            <button type="button" className="btn btn--ghost btn--lg" onClick={handleLeave}>
              Back home
            </button>
          </div>
        </main>
      </div>
    )
  }

  if (online.view) {
    return (
      <div className="friends-lobby">
        {banner}
        <div className="friends-lobby__vignette" aria-hidden />
        <main className="friends-lobby__stage">
          <div className="friends-lobby__starting" role="status">
            <p className="friends-lobby__kicker">{meta.title}</p>
            <h1 className="friends-lobby__title">Match starting…</h1>
            <p className="friends-lobby__sub">
              {waitName ? `Waiting on ${waitName}` : 'Cards hit the felt in a moment.'}
            </p>
          </div>
        </main>
      </div>
    )
  }

  return (
    <div className="friends-lobby">
      {banner}
      <div className="friends-lobby__vignette" aria-hidden />
      <main className="friends-lobby__stage">
        <header className="friends-lobby__head">
          <button type="button" className="friends-lobby__back" onClick={handleLeave}>
            ← Leave
          </button>
          <div className="friends-lobby__brand">
            <p className="friends-lobby__kicker">Friends table</p>
            <h1 className="friends-lobby__title">{meta.title}</h1>
            <div className="friends-lobby__meta">
              <AppVersionStamp />
              {code && (
                <p className="friends-lobby__link" role="status">
                  {linkStatusLine(online.connected, online.fatal != null, online.latencyMs)}
                </p>
              )}
            </div>
          </div>
          {onSettings && (
            <button type="button" className="friends-lobby__gear" onClick={onSettings}>
              Settings
            </button>
          )}
        </header>

        <section className="friends-lobby__code-card" aria-label="Room code">
          {code ? (
            <>
              <p className="friends-lobby__code-label">Room code</p>
              <p className="friends-lobby__code">{code}</p>
              <div className="friends-lobby__share-row">
                <button type="button" className="btn btn--ghost friends-lobby__share-btn" onClick={onCopyCode}>
                  {copied === 'code' ? 'Copied' : 'Copy'}
                </button>
                <button type="button" className="btn btn--primary friends-lobby__share-btn" onClick={() => void onShare()}>
                  {copied === 'link' ? 'Link copied' : 'Share'}
                </button>
                <a className="btn btn--ghost friends-lobby__share-btn" href={smsHref}>
                  SMS
                </a>
              </div>
            </>
          ) : creating ? (
            <p className="friends-lobby__status">Opening a table…</p>
          ) : createError ? (
            <div className="friends-lobby__error-block">
              <p className="friends-lobby__error" role="alert">
                {createError}
              </p>
              <div className="friends-lobby__share-row">
                <button type="button" className="btn btn--primary" onClick={retryCreate}>
                  Try again
                </button>
                <button type="button" className="btn btn--ghost" onClick={handleLeave}>
                  Join a different table
                </button>
              </div>
            </div>
          ) : (
            <p className="friends-lobby__status">Joining…</p>
          )}
        </section>

        {code && !isStandaloneDisplay() && (
          <p
            className={
              joinedFromLink
                ? 'friends-lobby__pwa-hint friends-lobby__pwa-hint--join'
                : 'friends-lobby__pwa-hint'
            }
            role="note"
          >
            Playing in the browser. To use the home-screen app, open Card Parlour and enter
            code <strong>{code}</strong>.
          </p>
        )}

        {(online.fatal || online.error) && (
          <div className="friends-lobby__error-block">
            {!online.fatal && online.error && (
              <p className="friends-lobby__error" role="alert">
                {online.error.message}
              </p>
            )}
            <div className="friends-lobby__share-row">
              {online.fatal === 'Update available, tap to refresh.' && (
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={() => window.location.reload()}
                >
                  Refresh
                </button>
              )}
              <button type="button" className="btn btn--ghost" onClick={handleLeave}>
                Join a different table
              </button>
            </div>
          </div>
        )}

        {online.lobby && hasPartners && online.mySeat != null && (
          <p className="friends-lobby__partners" role="status">
            {partnerLine()}
          </p>
        )}

        <p className="friends-lobby__seat-hint" role="status">
          {online.fatal
            ? 'Nothing else to do on this code. Join a different table, or go back and start one.'
            : online.lobby
              ? `${lobbyRosterLine(online.lobby, online.playerId)} Tap a name to change it.`
              : 'Opening the table…'}
        </p>
        <div className="friends-lobby__felt" aria-label="Seats">
          {SEATS.map((engineSeat) => {
            const occupant = online.lobby?.chairs[engineSeat] ?? null
            const slot = screenSlot(engineSeat, mySeat ?? 0)
            const pos = SLOT_POS[slot]
            const preview = online.lobby
              ? previewChairName(occupant, engineSeat, online.playerId, online.lobby)
              : { name: 'Empty', isYou: false, empty: true }
            const isMe = preview.isYou
            const empty = preview.empty
            return (
              <div key={engineSeat} className={`friends-lobby__chair-wrap friends-lobby__chair-wrap--${pos}`}>
                <div
                  className={[
                    'friends-lobby__chair',
                    empty ? 'friends-lobby__chair--empty' : '',
                    isMe ? 'friends-lobby__chair--me' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  {!empty && (
                    <span
                      className={[
                        'friends-lobby__dot',
                        occupant!.connected
                          ? 'friends-lobby__dot--on'
                          : 'friends-lobby__dot--away',
                      ].join(' ')}
                      aria-hidden
                    />
                  )}
                  <LobbyChairName
                    name={preview.name}
                    empty={empty}
                    isYou={isMe}
                    host={Boolean(occupant && occupant.playerId === online.lobby?.hostId)}
                    away={occupant != null && !occupant.connected}
                    ready={Boolean(occupant?.ready)}
                    onCommit={(next) => renameSeat(engineSeat, next)}
                  />
                  <button
                    type="button"
                    className="friends-lobby__sit"
                    disabled={!online.lobby || (!empty && !isMe)}
                    onClick={() => {
                      if (!online.lobby) return
                      if (empty) online.send({ type: 'sit', seat: engineSeat })
                      else if (isMe) online.send({ type: 'stand' })
                    }}
                    aria-label={
                      empty
                        ? `Sit ${pos}`
                        : isMe
                          ? 'Stand up'
                          : `${preview.name} is seated`
                    }
                  >
                    {empty ? 'Sit' : isMe ? 'Stand' : pos}
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        {hasPartners && online.lobby && mySeat != null && (
          <div className="friends-lobby__partner-bar">
            {SEATS.map((engineSeat) => {
              const occupant = online.lobby!.chairs[engineSeat]
              if (!occupant || engineSeat === mySeat) return null
              const first = occupant.name.split(' ')[0]
              return (
                <div key={engineSeat} className="friends-lobby__rel">
                  <button
                    type="button"
                    className="friends-lobby__rel-btn"
                    onClick={() =>
                      online.send({
                        type: 'sit_relative',
                        vsSeat: engineSeat,
                        relation: 'partner',
                      })
                    }
                  >
                    Be {first}'s partner
                  </button>
                  <button
                    type="button"
                    className="friends-lobby__rel-btn"
                    onClick={() =>
                      online.send({
                        type: 'sit_relative',
                        vsSeat: engineSeat,
                        relation: 'opponent',
                      })
                    }
                  >
                    Sit against {first}
                  </button>
                </div>
              )
            })}
          </div>
        )}

        {pendingForMe && (
          <div className="friends-lobby__swap" role="dialog" aria-label="Seat swap">
            <p>
              {online.lobby?.chairs[pendingForMe.fromSeat]?.name ?? 'Someone'} wants to swap
              seats.
            </p>
            <div className="friends-lobby__share-row">
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => online.send({ type: 'swap_respond', accept: false })}
              >
                Decline
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => online.send({ type: 'swap_respond', accept: true })}
              >
                Accept
              </button>
            </div>
          </div>
        )}

        <div className="friends-lobby__actions">
          {emptyCount > 0 && (
            <p className="friends-lobby__waiting" role="status">
              {startReady
                ? 'Empty chairs play as the computer.'
                : 'The host deals when the table is ready.'}
            </p>
          )}
          <div className="friends-lobby__clock" role="group" aria-label="Turn limit">
            <span className="friends-lobby__clock-label">Turn limit</span>
            <p className="friends-lobby__clock-note">{clockLine(isHost)}</p>
            <div className="friends-lobby__clock-row">
              {(
                [
                  [30, '30s'],
                  [60, '60s'],
                  ['off', 'Off'],
                ] as const
              ).map(([value, label]) => {
                const current = online.lobby?.turnClock ?? 60
                const on = current === value
                return (
                  <button
                    key={label}
                    type="button"
                    className={
                      on
                        ? 'friends-lobby__clock-btn friends-lobby__clock-btn--on'
                        : 'friends-lobby__clock-btn'
                    }
                    aria-pressed={on}
                    disabled={!isHost}
                    onClick={() => online.send({ type: 'set_turn_clock', turnClock: value })}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
          </div>
          {!isHost && online.lobby && mySeat != null && (
            <button
              type="button"
              className={
                online.lobby.chairs[mySeat]?.ready
                  ? 'btn btn--ghost btn--lg'
                  : 'btn btn--primary btn--lg'
              }
              onClick={() =>
                online.send({
                  type: 'set_ready',
                  ready: !online.lobby?.chairs[mySeat!]?.ready,
                })
              }
            >
              {online.lobby.chairs[mySeat]?.ready ? 'You are ready' : 'Tap when ready'}
            </button>
          )}
          {isHost ? (
            <button
              type="button"
              className="btn btn--primary btn--lg"
              disabled={!startReady}
              onClick={() => {
                ensureTurnNotifications()
                online.send({ type: 'start' })
              }}
            >
              Deal now
            </button>
          ) : (
            <p className="friends-lobby__waiting" role="status">
              {waitingForHostLine(hostName, hostAway)}
            </p>
          )}
        </div>
      </main>
    </div>
  )
}
