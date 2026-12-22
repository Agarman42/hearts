import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { HeartsState } from '../games/hearts/engine'
import { Card, Seat } from '../core/types'
import type { TrickPlay } from '../games/types'
import type { GameAction } from '../multiplayer/protocol'
import { engineSeatFromSlot, screenSlot } from '../multiplayer/seats'
import { isQueenOfSpades } from '../games/hearts/scoring'
import { PlayerSeat } from './PlayerSeat'
import { TableHeader } from './TableHeader'
import { MatchStrip, matchTurnStatus } from './MatchStrip'
import { HeartsDramaBanners } from './HeartsDramaBanners'
import { seatViewsFromHearts } from '../games/tablePlayer'
import { heartsPassStatus, seatPlayCue } from '../playStatus'
import { useOnlinePlayLock } from '../hooks/useOnlinePlayLock'
import { Hand } from './Hand'
import { TrickArea } from './TrickArea'
import { PassTray } from './PassTray'
import {
  CardFlight,
  type FlightRect,
  rectOf,
  seatOriginRect,
  trickSeatRect,
} from './CardFlight'
import { AchievementToast } from './AchievementToast'
import { Toast } from './Toast'
import { LastTrickModal } from './LastTrickModal'
import { TableMenu } from './TableMenu'
import { Scoreboard } from './Scoreboard'
import { noticeTone } from '../noticeTone'
import { Overlay } from './Overlay'
import {
  fxDeal,
  fxHandEnd,
  fxMoonShot,
  fxHeartsBroken,
  fxIllegal,
  fxPassCard,
  fxPassConfirm,
  fxPlayCard,
  fxQueenTaken,
  fxTrickWin,
  fxYourTurn,
} from '../fx'
import { dealIntroMs } from '../motion'
import { SPEED_TIMING, type GameSpeed } from '../prefs'
import { onlineFlightMs } from '../multiplayer/pacing'
import { passSource, passTarget } from '../games/hearts/rules'
import { sortHeartsHand } from '../games/hearts/hand'
import { gameCoachTips, hasSeenCoach } from '../coach'
import { CoachTips } from './CoachTips'
import { usePassReady } from '../hooks/usePassReady'
import { humanWonHearts, isHumanControlled, uiSeat, type HumanSeatsConfig } from '../passAndPlay'
import { PassDeviceBanner } from './PassDeviceBanner'
import { HeartsPassRecap } from './HeartsPassRecap'
import {
  humorAiThinking,
  humorDeal,
  humorHandDone,
  humorHeartsBroken,
  humorIllegal,
  humorMatchEnd,
  humorMoon,
  humorPass,
  humorQueen,
  humorRacing,
  humorReceive,
  humorTrickWin,

  humorActive,
  withHumor,
} from '../humor'
import './Table.css'

interface Props {
  state: HeartsState
  legal: Card[]
  autoFinishHand?: boolean
  feltStyle?: string
  hapticsEnabled?: boolean
  soundEnabled?: boolean
  humorMode?: boolean
  leftHandLayout?: boolean
  passAndPlay?: boolean
  humanSeats?: HumanSeatsConfig
  /** Used for deal intro + animation timing */
  gameSpeed?: GameSpeed
  coachTipsEnabled?: boolean
  canUndo?: boolean
  onUndoPlay?: () => void
  skipRecaps?: boolean
  roomCode?: string | null
  connected?: boolean
  /** Online link has given up. The menu must not say the room is reconnecting. */
  connectionStopped?: boolean
  onCardClick: (card: Card) => void
  onConfirmPass: () => void
  onAcceptReceived: () => void
  onAckPassComplete: () => void
  onNextHand: () => void
  onShowMatchResults?: () => void
  onNewGame: () => void
  onHome: () => void
  achievementToast?: import('../hooks/useAchievementToast').ToastUnlock | null
  onAchievementDone?: () => void
  onSettings: () => void
  onStartOver: () => void
  onAbandon: () => void
  /** Online: your engine seat (drawn as South). */
  mySeat?: Seat
  online?: boolean
  onOnlineAction?: (action: GameAction) => void
  /** Host-only rematch after an online match ends. */
  canRematch?: boolean
  hostName?: string
  hostAway?: boolean
  /** Server `error` while the table is mounted (illegal play, not your turn). */
  onlineWarning?: string | null
  onCoachOpenChange?: (open: boolean) => void
}

type FlightKind = 'pass' | 'pass-out' | 'pass-in' | 'play-in' | 'play-ai'

interface FlightState {
  kind: FlightKind
  card: Card
  from: FlightRect
  to: FlightRect
  size: 'hand' | 'trick' | 'slot'
  durationMs: number
}

type DramaKind = 'hearts' | 'queen' | null

export function Table({
  state,
  legal,
  autoFinishHand = true,
  feltStyle = 'green',
  hapticsEnabled = true,
  soundEnabled = false,
  humorMode = false,
  leftHandLayout = false,
  passAndPlay = false,
  humanSeats = { 0: true, 1: false, 2: false, 3: false },
  gameSpeed = 'fast',
  coachTipsEnabled = true,
  canUndo = false,
  onUndoPlay,
  skipRecaps = false,
  roomCode = null,
  connected = true,
  connectionStopped = false,
  onCardClick,
  onConfirmPass,
  onAcceptReceived,
  onAckPassComplete,
  onNextHand,
  onShowMatchResults,
  onNewGame,
  onHome,
  onSettings,
  onStartOver,
  onAbandon,
  achievementToast,
  onAchievementDone,
  mySeat = 0,
  online = false,
  onOnlineAction,
  canRematch = false,
  hostName = 'the host',
  hostAway = false,
  onlineWarning = null,
  onCoachOpenChange,
}: Props) {
  const [showLast, setShowLast] = useState(false)
  const [showScores, setShowScores] = useState(false)
  const [showMenu, setShowMenu] = useState(false)
  const [flight, setFlight] = useState<FlightState | null>(null)
  /** Simultaneous pass-out / pass-in animations (all cards at once). */
  const [batchFlights, setBatchFlights] = useState<FlightState[]>([])
  /** Cards mid-flight — hidden in the pile until they land (includes queue). */
  const [inFlightIds, setInFlightIds] = useState<Set<string>>(() => new Set())
  const [drama, setDrama] = useState<DramaKind>(null)
  const [dramaMsg, setDramaMsg] = useState<string | null>(null)
  const prevHeartsBroken = useRef(state.heartsBroken)
  const lastQueenTrick = useRef('')
  /** Card ids that have already completed (or started) a play flight this hand */
  const settledFlights = useRef(new Set<string>())
  const flightQueue = useRef<FlightState[]>([])
  const flightBusy = useRef(false)
  const batchDoneRef = useRef<(() => void) | null>(null)
  const dramaTimer = useRef<number | null>(null)
  const prevTurn = useRef<Seat | null>(state.whoseTurn)
  const prevPhase = useRef(state.phase)
  const [dealing, setDealing] = useState(false)
  const [coachOpen, setCoachOpen] = useState(
    () => coachTipsEnabled && !hasSeenCoach('hearts'),
  )
  const [peekFinalTrick, setPeekFinalTrick] = useState(false)
  const [pendingOnlineId, setPendingOnlineId] = useState<string | null>(null)
  const passInAnimated = useRef(false)

  useEffect(() => {
    if (state.awaitingPassAck && !passAndPlay) {
      onAckPassComplete()
    }
  }, [state.awaitingPassAck, passAndPlay, onAckPassComplete])
  const seats = useMemo(() => seatViewsFromHearts(state.players), [state.players])

  const fxPrefs = useMemo(
    () => ({ hapticsEnabled, soundEnabled }),
    [hapticsEnabled, soundEnabled],
  )
  const pace = SPEED_TIMING[gameSpeed]
  const flightMs = online ? onlineFlightMs(pace.flightMs) : pace.flightMs

  // Deal intro — skip only Instant + reduced motion; Fast gets a snappy cascade
  useEffect(() => {
    if (state.handNumber <= 0) return
    if (gameSpeed === 'instant') return
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return
    }
    setDealing(true)
    fxDeal(fxPrefs)
    const ms = dealIntroMs(gameSpeed)
    const t = window.setTimeout(() => setDealing(false), ms)
    return () => window.clearTimeout(t)
  }, [state.handNumber, gameSpeed, fxPrefs])

  const pp = useMemo(() => ({ passAndPlay, humanSeats }), [passAndPlay, humanSeats])
  const you = online ? mySeat : uiSeat(state, pp)
  const northSeat = online ? engineSeatFromSlot(2, you) : 2
  const westSeat = online ? engineSeatFromSlot(1, you) : 1
  const eastSeat = online ? engineSeatFromSlot(3, you) : 3
  const { showPass, acknowledge, canAct } = usePassReady(state.whoseTurn, pp)
  const humanTurn = online
    ? state.whoseTurn === you
    : state.whoseTurn != null && isHumanControlled(state.whoseTurn, pp) && canAct
  const hasConfirmedPass = (state.passSelections[you]?.length ?? 0) === state.rules.passCount
  const viewer = state.players[you]
  const legalIds = useMemo(() => new Set(legal.map((c) => c.id)), [legal])
  const selectedIds = useMemo(
    () => new Set(viewer.selectedPass.map((c) => c.id)),
    [viewer.selectedPass],
  )
  const flyingIds = inFlightIds

  const playerNames = useMemo(() => {
    const names = {} as Record<Seat, string>
    for (const s of [0, 1, 2, 3] as Seat[]) names[s] = state.players[s].name
    return names
  }, [state.players])

  const screenPlayerNames = useMemo(() => {
    if (!online) return playerNames
    const names = {} as Record<Seat, string>
    for (const s of [0, 1, 2, 3] as Seat[]) names[screenSlot(s, you)] = playerNames[s]
    return names
  }, [online, playerNames, you])

  const toScreenPlays = useCallback(
    (plays: TrickPlay[]) =>
      online ? plays.map((p) => ({ ...p, seat: screenSlot(p.seat, you) })) : plays,
    [online, you],
  )

  const claimPlay = useOnlinePlayLock(state, () => setPendingOnlineId(null))

  const emitCard = useCallback(
    (card: Card) => {
      if (online && onOnlineAction) {
        if (state.phase === 'passing') {
          onOnlineAction({ type: 'toggle_pass_card', cardId: card.id })
          return
        }
        if (state.phase === 'playing') {
          if (!claimPlay(card.id)) return
          setPendingOnlineId(card.id)
          onOnlineAction({ type: 'play_card', cardId: card.id })
          return
        }
      }
      onCardClick(card)
    },
    [online, onOnlineAction, onCardClick, state.phase, claimPlay],
  )

  const emitConfirmPass = useCallback(() => {
    if (online && onOnlineAction) {
      onOnlineAction({ type: 'confirm_pass' })
      return
    }
    onConfirmPass()
  }, [online, onOnlineAction, onConfirmPass])

  const emitAcceptReceived = useCallback(() => {
    if (online && onOnlineAction) {
      onOnlineAction({ type: 'accept_received' })
      return
    }
    onAcceptReceived()
  }, [online, onOnlineAction, onAcceptReceived])

  const passFocus =
    state.phase === 'passing' || state.phase === 'receiving'

  const yourTurn =
    humanTurn && state.phase === 'playing' && state.whoseTurn === you && !flight
  const passYourTurn = online
    ? state.phase === 'passing' && !hasConfirmedPass && !flight
    : humanTurn && state.phase === 'passing' && state.whoseTurn === you && !flight
  const receiveYourTurn = online
    ? state.phase === 'receiving' && state.receivedCards.length > 0 && !flight
    : humanTurn && state.phase === 'receiving' && state.whoseTurn === you && !flight

  const receivedFromName = useMemo(() => {
    if (state.phase !== 'receiving') return undefined
    const dir = state.passDirection
    if (dir === 'hold') return undefined
    // Inverse of pass: who is sending cards TO you this round
    const seat = online ? you : (state.whoseTurn ?? 0)
    return state.players[passSource(seat, dir)].name
  }, [state.phase, state.passDirection, state.players, state.whoseTurn, online, you])

  // Stable banter for the current beat (don't re-roll every render)
  const passDeviceMode = useMemo((): import('./PassDeviceBanner').PassDeviceMode => {
    if (state.phase === 'passing') return 'pass'
    if (state.phase === 'receiving') return 'receive'
    return 'turn'
  }, [state.phase])

  const completedTrickLen = state.completedTricks.length

  const statusText = useMemo(() => {
    void completedTrickLen
    if (passFocus) {
      if (state.phase === 'passing') {
        if (online) {
          if (humorMode && humorActive() && !hasConfirmedPass) return humorPass()
          return heartsPassStatus({
            passCount: state.rules.passCount,
            direction: state.passDirection,
            confirmed: hasConfirmedPass,
          })
        }
        if (state.whoseTurn != null) {
          const name = state.players[state.whoseTurn].name
          if (humorMode && humorActive()) return humorPass()
          return state.whoseTurn === you
            ? heartsPassStatus({
                passCount: state.rules.passCount,
                direction: state.passDirection,
                confirmed: false,
              })
            : `Waiting for ${name} to pass`
        }
      }
      if (state.phase === 'receiving') {
        if (online) {
          if (receiveYourTurn) {
            if (humorMode && humorActive() && receivedFromName) return humorReceive(receivedFromName)
            return receivedFromName
              ? `Review cards from ${receivedFromName}`
              : 'Review received cards'
          }
          return 'Waiting for others to accept'
        }
        if (state.whoseTurn != null) {
          const name = state.players[state.whoseTurn].name
          if (humorMode && humorActive() && receivedFromName) return humorReceive(receivedFromName)
          return state.whoseTurn === you
            ? receivedFromName
              ? `Review cards from ${receivedFromName}`
              : 'Review received cards'
            : `Waiting for ${name} to accept`
        }
      }
      return null
    }
    if (state.racingOut) {
      if (humorMode && humorActive()) return humorRacing()
      return autoFinishHand
        ? '⚡ All points out. Auto-finishing…'
        : 'All points are out. Play out the hand'
    }
    if (state.message && state.phase === 'trick_reveal') {
      if (!humorMode || !humorActive()) return state.message
      const ptsMatch = state.message.match(/(\d+)\s*pt/)
      const pts = ptsMatch ? Number(ptsMatch[1]) : 0
      const nameMatch = state.message.match(/^(.+?)\s+(takes|wins)/i)
      if (nameMatch) return humorTrickWin(nameMatch[1], pts)
      return state.message
    }
    if (state.phase === 'playing' && state.whoseTurn != null) {
      const p = state.players[state.whoseTurn]
      const cue = seatPlayCue({
        whoseTurn: state.whoseTurn,
        you,
        name: p.name,
        isHuman: p.isHuman,
        online,
      })
      if (cue.kind === 'you') {
        // Banner under this bar says "Your turn" — keep score row visible
        return ' '
      }
      if (cue.kind === 'pass' || cue.kind === 'wait') return cue.text
      return withHumor(`${cue.name} is thinking…`, () => humorAiThinking(cue.name), humorMode)
    }
    if (state.message) {
      if (humorMode && humorActive() && /cards passed|2♣ leads/i.test(state.message)) {
        return humorDeal()
      }
      return state.message
    }
    return ''
  }, [
    passFocus,
    humorMode,
    state.phase,
    state.racingOut,
    state.message,
    state.whoseTurn,
    state.players,
    autoFinishHand,
    receivedFromName,
    you,
    receiveYourTurn,
    hasConfirmedPass,
    online,
    state.rules.passCount,
    state.passDirection,
    completedTrickLen,
  ])

  const overlayHumor = useMemo(() => {
    if (!humorMode) return null
    if (state.phase === 'game_over' && state.winner != null) {
      return humorMatchEnd(
        state.players[state.winner].name,
        humanWonHearts(state.winner, pp),
      )
    }
    if (state.phase === 'hand_result') {
      if (state.moonShooter != null) {
        return humorMoon(state.players[state.moonShooter].name)
      }
      return humorHandDone()
    }
    return null
  }, [humorMode, state.phase, state.winner, state.moonShooter, state.players, pp])

  const showLastTrickOnTable =
    (state.phase === 'trick_reveal' ||
      (state.phase === 'hand_result' && peekFinalTrick)) &&
    state.lastTrick
  const trickPlays = showLastTrickOnTable ? state.lastTrick!.plays : state.currentTrick
  const trickReveal =
    state.phase === 'trick_reveal' || (state.phase === 'hand_result' && peekFinalTrick)

  useEffect(() => {
    if (state.phase === 'trick_reveal' && state.players[you].hand.length === 0) {
      setPeekFinalTrick(true)
      return
    }
    if (state.phase === 'hand_result') {
      setPeekFinalTrick(true)
      const t = window.setTimeout(() => setPeekFinalTrick(false), 500)
      return () => window.clearTimeout(t)
    }
    setPeekFinalTrick(false)
  }, [state.phase, state.handNumber, state.players, you])

  const fireDrama = useCallback((kind: DramaKind, message: string) => {
    if (dramaTimer.current != null) window.clearTimeout(dramaTimer.current)
    setDrama(kind)
    setDramaMsg(message)
    const ms = kind === 'queen' ? 2000 : kind === 'hearts' ? 2400 : 1600
    dramaTimer.current = window.setTimeout(() => {
      setDrama(null)
      setDramaMsg(null)
      dramaTimer.current = null
    }, ms)
  }, [])

  // Hearts broken moment
  useEffect(() => {
    if (state.heartsBroken && !prevHeartsBroken.current) {
      fireDrama(
        'hearts',
        humorMode && humorActive() ? humorHeartsBroken() : '♥ Hearts are broken!',
      )
      fxHeartsBroken(fxPrefs)
    }
    prevHeartsBroken.current = state.heartsBroken
  }, [state.heartsBroken, fireDrama, fxPrefs, humorMode])

  // Queen of Spades taken — purple banner + felt flash (always name the taker)
  useEffect(() => {
    if (state.phase !== 'trick_reveal' || !state.lastTrick) return
    const key = state.lastTrick.plays.map((p) => p.card.id).join(',')
    if (key === lastQueenTrick.current) return
    lastQueenTrick.current = key
    const hasQueen = state.lastTrick.plays.some((p) => isQueenOfSpades(p.card))
    if (hasQueen) {
      const taker = state.players[state.lastTrick.winner]
      // Always lead with who took it; humor is extra flavor after the name
      const line =
        humorMode && humorActive()
          ? `${taker.name} takes the Queen! ${humorQueen()}`
          : `${taker.name} takes the Queen!`
      fireDrama('queen', line)
      fxQueenTaken(fxPrefs)
    } else {
      fxTrickWin(fxPrefs)
    }
  }, [state.phase, state.lastTrick, state.players, fireDrama, fxPrefs, humorMode])

  // Your turn chime
  useEffect(() => {
    if (
      state.phase === 'playing' &&
      state.whoseTurn === you &&
      prevTurn.current !== you
    ) {
      fxYourTurn(fxPrefs)
    }
    prevTurn.current = state.whoseTurn
  }, [state.phase, state.whoseTurn, you, fxPrefs])

  // Deal / hand-end cues
  useEffect(() => {
    if (state.phase === 'passing' && prevPhase.current !== 'passing') {
      fxDeal(fxPrefs)
    }
    if (
      (state.phase === 'hand_result' || state.phase === 'game_over') &&
      prevPhase.current !== 'hand_result' &&
      prevPhase.current !== 'game_over'
    ) {
      if (state.moonShooter != null) fxMoonShot(fxPrefs)
      else fxHandEnd(fxPrefs)
    }
    prevPhase.current = state.phase
  }, [state.phase, state.moonShooter, fxPrefs])

  useEffect(() => {
    if (!skipRecaps || online) return
    if (state.phase !== 'hand_result' || state.matchComplete) return
    const t = window.setTimeout(() => onNextHand(), 120)
    return () => window.clearTimeout(t)
  }, [skipRecaps, online, state.phase, state.handNumber, state.matchComplete, onNextHand])

  // Illegal play toast → haptic/sound
  useEffect(() => {
    const msg = onlineWarning ?? state.warning
    if (!msg) return
    if (!onlineWarning && noticeTone(state.warning) === 'info') return
    fxIllegal(fxPrefs)
  }, [state.warning, onlineWarning, fxPrefs])

  const startFlight = useCallback((next: FlightState) => {
    if (showPass) {
      flightBusy.current = false
      if (!online && (next.kind === 'pass' || next.kind === 'play-in')) emitCard(next.card)
      return
    }
    flightBusy.current = true
    setInFlightIds((prev) => {
      const n = new Set(prev)
      n.add(next.card.id)
      return n
    })
    setFlight(next)
  }, [showPass, online, emitCard])

  const startBatchFlights = useCallback(
    (flights: FlightState[], onAllDone?: () => void) => {
      if (showPass) {
        onAllDone?.()
        return
      }
      if (flights.length === 0) {
        onAllDone?.()
        return
      }
      flightBusy.current = true
      batchDoneRef.current = onAllDone ?? null
      setInFlightIds((prev) => {
        const n = new Set(prev)
        flights.forEach((f) => n.add(f.card.id))
        return n
      })
      setBatchFlights(flights)
    },
    [showPass],
  )

  const finishBatchFlight = useCallback((cardId: string) => {
    settledFlights.current.add(cardId)
    setInFlightIds((prev) => {
      const n = new Set(prev)
      n.delete(cardId)
      return n
    })
    setBatchFlights((prev) => {
      const next = prev.filter((f) => f.card.id !== cardId)
      if (next.length === 0) {
        flightBusy.current = false
        const done = batchDoneRef.current
        batchDoneRef.current = null
        queueMicrotask(() => done?.())
      }
      return next
    })
  }, [])

  const enqueueOrStart = useCallback(
    (next: FlightState) => {
      if (flightBusy.current) {
        // Don't stack two visuals for the same card
        if (flightQueue.current.some((f) => f.card.id === next.card.id)) {
          return
        }
        flightQueue.current.push(next)
        // Hide immediately even while queued
        setInFlightIds((prev) => {
          const n = new Set(prev)
          n.add(next.card.id)
          return n
        })
        return
      }
      startFlight(next)
    },
    [startFlight],
  )

  const finishFlight = useCallback(() => {
    const current = flight
    if (!current) {
      flightBusy.current = false
      return
    }
    const doneId = current.card.id
    const kind = current.kind
    const landed = current.card
    settledFlights.current.add(doneId)

    setInFlightIds((prev) => {
      const n = new Set(prev)
      n.delete(doneId)
      return n
    })
    setFlight(null)

    // Local: commit after the flight. Online already sent on tap.
    if (!online && (kind === 'pass' || kind === 'play-in')) {
      emitCard(landed)
    }
    // pass-out / pass-in: visual only — engine already advanced (or will)

    const next = flightQueue.current.shift()
    if (next) startFlight(next)
    else flightBusy.current = false
  }, [flight, emitCard, startFlight, online])

  /** AI play flights only — human flights start from the hand click. */
  useLayoutEffect(() => {
    if (state.phase !== 'playing' && state.phase !== 'trick_reveal') return

    const plays =
      state.phase === 'trick_reveal' && state.lastTrick
        ? state.lastTrick.plays
        : state.currentTrick
    if (plays.length === 0) return

    for (const p of plays) {
      if (online ? p.seat === you : isHumanControlled(p.seat, pp)) continue
      if (settledFlights.current.has(p.card.id)) continue
      if (inFlightIds.has(p.card.id)) continue

      settledFlights.current.add(p.card.id)

      const felt = document.querySelector(
        '[data-trick-felt]',
      ) as HTMLElement | null
      const from = seatOriginRect(p.seat)
      if (!from) continue
      const face = document.querySelector(
        `[data-trick-card="${p.card.id}"] .card`,
      ) as HTMLElement | null
      const visualSeat = online ? screenSlot(p.seat, you) : p.seat
      const to =
        face && face.getBoundingClientRect().width > 8
          ? rectOf(face)
          : felt
            ? trickSeatRect(felt, visualSeat, p.card.id)
            : {
                left: window.innerWidth / 2 - 40,
                top: window.innerHeight / 2 - 56,
                width: 100,
                height: 140,
              }

      enqueueOrStart({
        kind: 'play-ai',
        card: p.card,
        from,
        to,
        size: 'hand',
        durationMs: flightMs,
      })
    }
  }, [
    state.phase,
    state.currentTrick,
    state.lastTrick,
    inFlightIds,
    enqueueOrStart,
    flightMs,
    pp,
    online,
    you,
  ])

  // Clear per-hand flight tracking
  useEffect(() => {
    settledFlights.current = new Set()
    flightQueue.current = []
    flightBusy.current = false
    setInFlightIds(new Set())
    setFlight(null)
    setBatchFlights([])
    batchDoneRef.current = null
    lastQueenTrick.current = ''
    passInAnimated.current = false
  }, [state.handNumber])

  useEffect(() => {
    if (state.phase !== 'passing') return
    flightQueue.current = []
    flightBusy.current = false
    setFlight(null)
    setInFlightIds(new Set())
  }, [state.phase, state.handNumber, state.whoseTurn])

  const handleHandClick = useCallback(
    (card: Card, el: HTMLElement) => {
      if (!online && (flightBusy.current || flight || batchFlights.length > 0)) return
      if (online && pendingOnlineId) return

      // —— Pass mode: fly into tray ——
      if (state.phase === 'passing') {
        if (selectedIds.has(card.id)) {
          emitCard(card)
          return
        }
        if (viewer.selectedPass.length >= state.rules.passCount) {
          emitCard(card)
          return
        }
        const slotIndex = viewer.selectedPass.length
        const slot = document.querySelector(
          `[data-pass-slot="${slotIndex}"]`,
        ) as HTMLElement | null
        if (!slot) {
          emitCard(card)
          return
        }
        fxPassCard(fxPrefs)
        settledFlights.current.add(card.id)
        if (online) emitCard(card)
        startFlight({
          kind: 'pass',
          card,
          from: rectOf(el),
          to: rectOf(slot),
          size: 'slot',
          durationMs: Math.min(flightMs, 280),
        })
        return
      }

      // —— Play: fly from exact hand card → pile, then commit ——
      if (state.phase === 'playing' && state.whoseTurn === you) {
        if (legalIds.size > 0 && !legalIds.has(card.id)) {
          emitCard(card)
          return
        }
        const from = rectOf(el)
        const felt = document.querySelector(
          '[data-trick-felt]',
        ) as HTMLElement | null
        const to = felt
          ? trickSeatRect(felt, online ? screenSlot(you, you) : you)
          : {
              left: window.innerWidth / 2 - 50,
              top: window.innerHeight / 2 + 40,
              width: 110,
              height: 154,
            }
        settledFlights.current.add(card.id)
        fxPlayCard(fxPrefs)
        if (online) emitCard(card)
        startFlight({
          kind: 'play-in',
          card,
          from,
          to,
          size: 'hand',
          durationMs: flightMs,
        })
        return
      }

      emitCard(card)
    },
    [
      state.phase,
      state.whoseTurn,
      state.rules.passCount,
      flight,
      batchFlights.length,
      selectedIds,
      viewer.selectedPass.length,
      legalIds,
      emitCard,
      fxPrefs,
      startFlight,
      flightMs,
      you,
      online,
      pendingOnlineId,
    ],
  )

  // Confirm pass: fly cards to target seat, then engine exchange + receive flights
  const handleConfirmPass = useCallback(() => {
    if (state.phase !== 'passing') return
    const need = state.rules.passCount
    const selected = viewer.selectedPass
    if (selected.length !== need) {
      emitConfirmPass() // engine sets warning
      return
    }
    fxPassConfirm(fxPrefs)

    const dir = state.passDirection
    if (dir === 'hold') {
      emitConfirmPass()
      return
    }

    // Reduced motion / instant: skip seat flights
    if (
      gameSpeed === 'instant' ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    ) {
      emitConfirmPass()
      return
    }

    const targetSeat = passTarget(you, dir)
    const to =
      seatOriginRect(targetSeat) ?? {
        left: window.innerWidth / 2 - 28,
        top: window.innerHeight * 0.28,
        width: 56,
        height: 78,
      }

    passInAnimated.current = false
    const flights = selected.map((card, i) => {
      const slot = document.querySelector(
        `[data-pass-slot="${i}"]`,
      ) as HTMLElement | null
      const from = slot
        ? rectOf(slot)
        : {
            left: window.innerWidth / 2 - 30 + i * 12,
            top: window.innerHeight * 0.45,
            width: 60,
            height: 84,
          }
      return {
        kind: 'pass-out' as const,
        card,
        from,
        to: {
          ...to,
          left: to.left + (i - 1) * 10,
          top: to.top + (i - 1) * 6,
        },
        size: 'slot' as const,
        durationMs: Math.min(flightMs + 40, 360),
      }
    })
    startBatchFlights(flights, emitConfirmPass)
  }, [
    state.phase,
    state.rules.passCount,
    state.passDirection,
    viewer.selectedPass,
    emitConfirmPass,
    you,
    fxPrefs,
    gameSpeed,
    startBatchFlights,
    flightMs,
  ])

  // After confirmPass → receiving: fly cards from source seat into tray
  useEffect(() => {
    if (state.phase !== 'receiving') {
      if (state.phase === 'passing') passInAnimated.current = false
      return
    }
    if (passInAnimated.current) return
    if (state.receivedCards.length === 0) return

    if (
      gameSpeed === 'instant' ||
      (typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
    ) {
      passInAnimated.current = true
      return
    }

    const dir = state.passDirection
    if (dir === 'hold') {
      passInAnimated.current = true
      return
    }

    passInAnimated.current = true
    const fromSeat = passSource(you, dir)
    const from =
      seatOriginRect(fromSeat) ?? {
        left: window.innerWidth / 2 - 28,
        top: 80,
        width: 56,
        height: 78,
      }

    // Small delay so tray mounts
    const t = window.setTimeout(() => {
      const flights = state.receivedCards.map((card, i) => {
        const slot = document.querySelector(
          `[data-pass-slot="${i}"]`,
        ) as HTMLElement | null
        const to = slot
          ? rectOf(slot)
          : {
              left: window.innerWidth / 2 - 40 + i * 40,
              top: window.innerHeight * 0.4,
              width: 72,
              height: 100,
            }
        return {
          kind: 'pass-in' as const,
          card,
          from: {
            ...from,
            left: from.left + (i - 1) * 8,
          },
          to,
          size: 'slot' as const,
          durationMs: Math.min(flightMs + 60, 380),
        }
      })
      startBatchFlights(flights)
    }, 40)
    return () => window.clearTimeout(t)
  }, [
    state.phase,
    state.receivedCards,
    state.passDirection,
    gameSpeed,
    startBatchFlights,
    flightMs,
    you,
  ])

  useEffect(() => {
    if (pendingOnlineId && !viewer.hand.some((c) => c.id === pendingOnlineId)) {
      setPendingOnlineId(null)
    }
  }, [viewer.hand, pendingOnlineId])

  // Pass: selected leave hand. Play-in flight: hide until commit.
  const southHand = useMemo(
    () => sortHeartsHand(viewer.hand),
    [viewer.hand],
  )
  const passHandCards =
    state.phase === 'passing'
      ? southHand.filter(
          (c) =>
            !selectedIds.has(c.id) &&
            !flyingIds.has(c.id) &&
            c.id !== pendingOnlineId,
        )
      : southHand.filter((c) => !flyingIds.has(c.id) && c.id !== pendingOnlineId)

  return (
    <div
      className={[
        'table-screen',
        'table-screen--hearts',
        passFocus ? 'table-screen--passing' : '',
        online && passFocus ? 'table-screen--online-pass' : '',
        coachOpen ? 'table-screen--coach' : '',
        drama === 'hearts' ? 'table-screen--drama-hearts' : '',
        drama === 'queen' ? 'table-screen--drama-queen' : '',
        yourTurn ? 'table-screen--your-turn' : '',
        dealing ? 'table-screen--dealing' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-felt={feltStyle}
    >
      <TableHeader
        gameLabel="Hearts"
        gameIcon="♥"
        handNumber={state.handNumber}
        raceTo={state.rules.raceTo}
        metaExtra={state.heartsBroken ? '♥ broken' : '♥ locked'}
        onOpenMenu={() => setShowMenu(true)}
        onOpenScores={() => setShowScores(true)}
        onOpenLastTrick={() => setShowLast(true)}
        onSettings={onSettings}
        compact
        lastTrickPip={Boolean(state.lastTrick)}
      />
      {coachOpen && (
        <CoachTips
          open={coachOpen}
          onDone={() => setCoachOpen(false)}
          tips={gameCoachTips('hearts', pp, { heartsPassCount: state.rules.passCount })}
          gameId="hearts"
          onOpenChange={onCoachOpenChange}
        />
      )}
      <MatchStrip
        nowrap
        kicker={`Hand ${state.handNumber || 1}`}
        chips={[
          {
            text: `Hand ${[0, 1, 2, 3].map((s) => state.players[s as Seat].handPoints).join(' · ')}`,
          },
          {
            text: `Match ${[0, 1, 2, 3].map((s) => state.players[s as Seat].totalScore).join(' · ')}`,
          },
          ...(state.heartsBroken
            ? [{ text: '♥ broken', tone: 'gold' as const }]
            : [{ text: '♥ locked', tone: 'dim' as const }]),
        ]}
        status={
          yourTurn
            ? null
            : state.phase === 'playing' || state.phase === 'trick_reveal'
              ? matchTurnStatus(
                  state.whoseTurn,
                  you,
                  [0, 1, 2, 3].map((s) => state.players[s as Seat].name),
                  'Your play',
                )
              : null
        }
      />

      <div className="table-grid">
        <div className="table-grid__north">
          <PlayerSeat
            player={seats[northSeat]}
            position="north"
            isTurn={state.whoseTurn === northSeat}
            thinking={
              online &&
              state.whoseTurn === northSeat &&
              !state.players[northSeat].isHuman
            }
            raceTo={state.rules.raceTo}
          />
        </div>

        <div className="table-grid__west">
          <PlayerSeat
            player={seats[westSeat]}
            position="west"
            isTurn={state.whoseTurn === westSeat}
            thinking={
              online &&
              state.whoseTurn === westSeat &&
              !state.players[westSeat].isHuman
            }
            raceTo={state.rules.raceTo}
          />
        </div>

        <div className="table-grid__center">
          {online && passFocus ? null : (
          <TrickArea
            plays={toScreenPlays(trickPlays)}
            playerNames={screenPlayerNames}
            reveal={trickReveal}
            hiddenCardIds={flyingIds}
            holdMs={pace.holdMs}
            phase={state.phase}
            isYourTurn={state.whoseTurn === you}
            waitingName={
              state.whoseTurn != null ? state.players[state.whoseTurn].name : undefined
            }
          />
          )}
          {online &&
            passFocus &&
            ((state.phase === 'passing' && !hasConfirmedPass) ||
              (state.phase === 'receiving' && receiveYourTurn)) &&
            !showMenu &&
            !showScores && (
            <div className="pass-stage pass-stage--online">
              <PassTray
                selected={
                  state.phase === 'receiving' ? state.receivedCards : viewer.selectedPass
                }
                passCount={state.rules.passCount}
                direction={state.passDirection}
                handNumber={state.handNumber}
                receiving={state.phase === 'receiving'}
                receivedFromName={receivedFromName}
                activePlayerName={
                  state.whoseTurn != null ? state.players[state.whoseTurn].name : undefined
                }
                online={online}
                canInteract={passYourTurn || receiveYourTurn}
                onConfirm={
                  state.phase === 'receiving' ? emitAcceptReceived : handleConfirmPass
                }
                onRemove={
                  state.phase === 'passing' && passYourTurn ? emitCard : undefined
                }
                nextSlotIndex={
                  state.phase === 'passing' &&
                  viewer.selectedPass.length < state.rules.passCount
                    ? viewer.selectedPass.length
                    : undefined
                }
              />
            </div>
          )}
        </div>

        <div className="table-grid__east">
          <PlayerSeat
            player={seats[eastSeat]}
            position="east"
            isTurn={state.whoseTurn === eastSeat}
            thinking={
              online &&
              state.whoseTurn === eastSeat &&
              !state.players[eastSeat].isHuman
            }
            raceTo={state.rules.raceTo}
          />
        </div>

        <div className="table-grid__south">
          {(statusText || state.phase === 'playing' || state.phase === 'trick_reveal') && (
            <div
              className={`status-bar ${
                state.racingOut && autoFinishHand ? 'status-bar--racing' : ''
              } ${passFocus ? 'status-bar--pass' : ''} ${
                yourTurn || passYourTurn ? 'status-bar--your-turn' : ''
              }`}
              role="status"
            >
              {statusText && statusText.trim() !== '' && (
                <span className="status-bar__text">{statusText}</span>
              )}
              <span className="status-bar__score-block">
                <span className="status-bar__score" title="Match score">
                  <span className="status-bar__score-label">Score</span>
                  <span className="status-bar__score-value">
                    {viewer.totalScore}
                  </span>
                </span>
                <span
                  className={`status-bar__pill status-bar__pill--h ${
                    viewer.handHearts > 0 ? 'is-hot' : ''
                  }`}
                  title="Hearts this hand"
                >
                  <span className="status-bar__pill-icon">♥</span>
                  <span className="status-bar__pill-value">{viewer.handHearts}</span>
                </span>
                <span
                  className={`status-bar__pill status-bar__pill--q ${
                    viewer.hasQueen ? 'is-hot' : ''
                  }`}
                  title="Queen of Spades"
                >
                  <span className="status-bar__pill-icon">♠</span>
                  <span className="status-bar__pill-value">
                    {viewer.hasQueen ? 'Q' : 'no'}
                  </span>
                </span>
              </span>
            </div>
          )}
          {!online && canUndo && onUndoPlay && yourTurn && (
            <button
              type="button"
              className="undo-play-btn"
              onClick={onUndoPlay}
              aria-label="Undo last card"
            >
              Undo card
            </button>
          )}
          {yourTurn && state.phase === 'playing' && (
            <div className="your-turn-banner your-turn-banner--below-hud" role="status">
              Your turn
            </div>
          )}
        </div>
      </div>

      {!online &&
        ((state.phase === 'passing' && !hasConfirmedPass) ||
        (state.phase === 'receiving' && receiveYourTurn)) &&
        !showMenu &&
        !showScores && (
        <div className="pass-stage">
          <PassTray
            selected={
              state.phase === 'receiving' ? state.receivedCards : viewer.selectedPass
            }
            passCount={state.rules.passCount}
            direction={state.passDirection}
            handNumber={state.handNumber}
            receiving={state.phase === 'receiving'}
            receivedFromName={receivedFromName}
            activePlayerName={
              state.whoseTurn != null ? state.players[state.whoseTurn].name : undefined
            }
            online={online}
            canInteract={
              online
                ? passYourTurn || receiveYourTurn
                : !showPass &&
                  state.whoseTurn === you &&
                  (state.phase === 'passing' || state.phase === 'receiving')
            }
            onConfirm={
              state.phase === 'receiving' ? emitAcceptReceived : handleConfirmPass
            }
            onRemove={
              state.phase === 'passing' && (online ? passYourTurn : !showPass)
                ? emitCard
                : undefined
            }
            nextSlotIndex={
              state.phase === 'passing' &&
              viewer.selectedPass.length < state.rules.passCount
                ? viewer.selectedPass.length
                : undefined
            }
          />
        </div>
      )}

      <footer
        className={`table-hand ${yourTurn ? 'table-hand--your-turn' : ''}`}
        data-seat-anchor={String(you)}
      >
        <Hand
          leftHandLayout={leftHandLayout}
          cards={passHandCards}
          legalIds={
            state.phase === 'playing' && state.whoseTurn === you
              ? legalIds
              : undefined
          }
          interactive={
            !flight &&
            batchFlights.length === 0 &&
            state.phase !== 'receiving' &&
            (passYourTurn || yourTurn)
          }
          passMode={state.phase === 'passing'}
          yourTurn={yourTurn || passYourTurn}
          flyingIds={flyingIds}
          onCardClick={handleHandClick}
        />
      </footer>

      {flight && (
        <CardFlight
          key={flight.card.id}
          card={flight.card}
          from={flight.from}
          to={flight.to}
          size={flight.size}
          durationMs={flight.durationMs}
          onDone={finishFlight}
        />
      )}

      {batchFlights.map((f) => (
        <CardFlight
          key={f.card.id}
          card={f.card}
          from={f.from}
          to={f.to}
          size={f.size}
          durationMs={f.durationMs}
          onDone={() => finishBatchFlight(f.card.id)}
        />
      ))}

      {/* Full-screen purple/rose flash + center banner — hard to miss on mobile */}
      {drama === 'queen' && (
        <div className="drama-flash drama-flash--queen" aria-hidden />
      )}
      {drama === 'hearts' && (
        <div className="drama-flash drama-flash--hearts" aria-hidden />
      )}
      <HeartsDramaBanners drama={drama} message={dramaMsg} />

      <Toast
        message={
          !onlineWarning && noticeTone(state.warning) === 'info'
            ? state.warning
            : onlineWarning
              ? humorMode && /illegal|not a legal/i.test(onlineWarning)
                ? `${humorIllegal()} ${onlineWarning}`
                : onlineWarning
              : state.warning
                ? humorMode
                  ? `${humorIllegal()} ${state.warning}`
                  : state.warning
                : null
        }
        tone={!onlineWarning && noticeTone(state.warning) === 'info' ? 'info' : 'warn'}
      />
      {passAndPlay && state.awaitingPassAck && (
        <HeartsPassRecap
          direction={state.passDirection}
          passCount={state.rules.passCount}
          handNumber={state.handNumber}
          onContinue={onAckPassComplete}
        />
      )}
      {!online && showPass && state.whoseTurn != null && (
        <PassDeviceBanner
          playerName={state.players[state.whoseTurn].name}
          onReady={acknowledge}
          mode={passDeviceMode}
        />
      )}
      <Scoreboard
        state={state}
        open={showScores}
        onClose={() => setShowScores(false)}
        viewerSeat={you}
      />
      <LastTrickModal
        open={showLast}
        trick={
          state.lastTrick
            ? {
                ...state.lastTrick,
                plays: toScreenPlays(state.lastTrick.plays),
                winner: online ? screenSlot(state.lastTrick.winner, you) : state.lastTrick.winner,
              }
            : null
        }
        playerNames={screenPlayerNames}
        gameIcon="♥"
        gameLabel="Last trick"
        onClose={() => setShowLast(false)}
      />
      <AchievementToast
        achievement={achievementToast ?? null}
        soundEnabled={soundEnabled}
        hapticsEnabled={hapticsEnabled}
        onDone={() => onAchievementDone?.()}
      />
      <Overlay
        state={state}
        passPlay={pp}
        online={online}
        canRematch={canRematch}
        hostName={hostName}
        hostAway={hostAway}
        viewerSeat={you}
        skipRecaps={skipRecaps}
        onNextHand={onNextHand}
        onShowMatchResults={onShowMatchResults}
        onNewGame={onNewGame}
        onHome={onHome}
        onReviewLastTrick={() => setShowLast(true)}
        humorMode={humorMode}
        humorLine={overlayHumor}
      />

      <TableMenu
        open={showMenu}
        gameLabel="Hearts"
        gameIcon="♥"
        onClose={() => setShowMenu(false)}
        onSettings={onSettings}
        onHome={onHome}
        onStartOver={onStartOver}
        onAbandon={onAbandon}
        roomCode={roomCode}
        connected={connected}
        connectionStopped={connectionStopped}
      />
    </div>
  )
}
