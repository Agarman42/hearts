import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { SpadesState } from '../games/spades/engine'
import { teamLabel } from '../games/spades/labels'
import { trickWinner } from '../games/spades/rules'
import { sortSpadesHand } from '../games/spades/hand'
import {
  teamContractBid,
  teamContractBids,
  teamHandResult,
} from '../games/spades/scoring'
import { Card, Seat } from '../core/types'
import type { TrickPlay } from '../games/types'
import { partnershipOf } from '../core/partnership'
import { seatViewsFromSpades } from '../games/tablePlayer'
import { seatPlayCue } from '../playStatus'
import { useOnlinePlayLock } from '../hooks/useOnlinePlayLock'
import type { GameAction } from '../multiplayer/protocol'
import { engineSeatFromSlot, screenSlot } from '../multiplayer/seats'
import { linkStatusLine } from '../multiplayer/tableStatus'
import { PlayerSeat } from './PlayerSeat'
import { Hand } from './Hand'
import { MatchStrip, matchTurnStatus, type MatchStripChip } from './MatchStrip'
import { TrickArea } from './TrickArea'
import { TableHeader } from './TableHeader'
import { TableMenu } from './TableMenu'
import { SpadesBidPanel, type BidChoice } from './SpadesBidPanel'
import { SpadesPlayerHud } from './SpadesPlayerHud'
import { SpadesScoreboard } from './SpadesScoreboard'
import { SpadesOverlay } from './SpadesOverlay'
import { SpadesDramaBanners, type SpadesBidRecap } from './SpadesDramaBanners'
import { LastTrickModal } from './LastTrickModal'
import { AchievementToast } from './AchievementToast'
import { Confetti } from './Confetti'
import { SetReaction } from './SetReaction'
import { Toast } from './Toast'
import { CoachTips } from './CoachTips'
import { gameCoachTips, hasSeenCoach } from '../coach'
import {
  CardFlight,
  type FlightRect,
  rectOf,
  seatOriginRect,
  trickSeatRect,
} from './CardFlight'
import { usePassReady } from '../hooks/usePassReady'
import {
  viewerPartnership,
  isHumanControlled,
  uiSeat,
  type HumanSeatsConfig,
} from '../passAndPlay'
import { SPADES_BID_RECAP_HOLD_MS } from '../games/spades/pacing'
import { dealIntroMs } from '../motion'
import { SPEED_TIMING, type GameSpeed } from '../prefs'
import { onlineFlightMs } from '../multiplayer/pacing'
import {
  dramaHoldMs,
  isCelebrateDramaKind,
  isHandEndDramaKind,
  isNegativeDramaKind,
  systemReduceMotion,
} from '../dramaHold'
import { PassDeviceBanner } from './PassDeviceBanner'
import {
  humorSpadesAiThinking,

  humorSpadesBidLocked,
  humorSpadesBroken,
  humorSpadesIllegal,

  humorSpadesTrickWin,

  humorActive,
  withHumor,
} from '../humor'

import {
  fxDeal,
  fxHandEnd,
  fxIllegal,
  fxNilMade,
  fxTeamSet,
  fxPlayCard,
  fxSpadesBroken,
  fxTrickWin,
  fxYourTurn,
} from '../fx'
import { noticeTone } from '../noticeTone'
import './Table.css'
import './SpadesTable.css'

interface Props {
  state: SpadesState
  legal: Card[]
  feltStyle?: string
  hapticsEnabled?: boolean
  soundEnabled?: boolean
  humorMode?: boolean
  leftHandLayout?: boolean
  passAndPlay?: boolean
  humanSeats?: HumanSeatsConfig
  gameSpeed?: GameSpeed
  coachTipsEnabled?: boolean
  skipRecaps?: boolean
  roomCode?: string | null
  connected?: boolean
  /** Online link has given up. The menu must not say the room is reconnecting. */
  connectionStopped?: boolean
  latencyMs?: number | null
  awaySeats?: Partial<Record<Seat, boolean>>
  canUndo?: boolean
  onUndoPlay?: () => void
  onCardClick: (card: Card) => void
  onSubmitBid: (choice: BidChoice) => void
  onNextHand: () => void
  onShowMatchResults?: () => void
  onNewGame: () => void
  onHome: () => void
  onSettings: () => void
  onStartOver: () => void
  onAbandon: () => void
  /** Release AI bid-recap hold (pass-and-play Ready). */
  onReleaseBidRecap?: () => void
  achievementToast?: import('../hooks/useAchievementToast').ToastUnlock | null
  onAchievementDone?: () => void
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

interface FlightState {
  kind: 'play-ai' | 'play-in'
  card: Card
  from: FlightRect
  to: FlightRect
  durationMs: number
}

export function SpadesTable({
  state,
  legal,
  feltStyle = 'green',
  hapticsEnabled = true,
  soundEnabled = false,
  humorMode = false,
  leftHandLayout = false,
  passAndPlay = false,
  humanSeats = { 0: true, 1: false, 2: false, 3: false },
  gameSpeed = 'fast',
  coachTipsEnabled = true,
  skipRecaps = false,
  roomCode = null,
  connected = true,
  connectionStopped = false,
  latencyMs = null,
  awaySeats = {},
  canUndo = false,
  onUndoPlay,
  onCardClick,
  onSubmitBid,
  onNextHand,
  onShowMatchResults,
  onNewGame,
  onHome,
  onSettings,
  onStartOver,
  onAbandon,
  onReleaseBidRecap,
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
  const [inFlightIds, setInFlightIds] = useState<Set<string>>(() => new Set())
  const [dealing, setDealing] = useState(false)
  const [handRevealed, setHandRevealed] = useState(() => !state.rules.blindNil)
  const [drama, setDrama] = useState<'spades' | 'nil' | 'bids' | 'set' | 'bag' | null>(null)
  const [dramaMsg, setDramaMsg] = useState<string | null>(null)
  const [dramaSub, setDramaSub] = useState<string | null>(null)
  const [bidRecap, setBidRecap] = useState<SpadesBidRecap | null>(null)
  const [peekFinalTrick, setPeekFinalTrick] = useState(false)
  const [coachOpen, setCoachOpen] = useState(
    () => coachTipsEnabled && !hasSeenCoach('spades'),
  )
  const [bidToast, setBidToast] = useState<string | null>(null)
  const [dramaToast, setDramaToast] = useState<string | null>(null)
  const [peekToast, setPeekToast] = useState<string | null>(null)
  const [pendingOnlineId, setPendingOnlineId] = useState<string | null>(null)
  const prevTurn = useRef<Seat | null>(state.whoseTurn)
  const prevTrickLen = useRef(state.currentTrick.length)
  const prevSpadesBroken = useRef(state.spadesBroken)
  const prevPhase = useRef(state.phase)
  const dramaTimer = useRef<number | null>(null)
  const ppDramaQueue = useRef<
    { kind: 'nil' | 'set' | 'bag'; message: string; subtitle?: string }[]
  >([])
  const settledFlights = useRef(new Set<string>())
  /** Cards already in the trick when this hand was first shown. They stay put. */
  const adoptedHand = useRef<number | null>(null)
  const dealtTrick = useRef(new Set<string>())
  const flightQueue = useRef<FlightState[]>([])
  const flightBusy = useRef(false)

  const biddingPhase = state.phase === 'bidding'
  const pace = SPEED_TIMING[gameSpeed]
  const flightMs = online ? onlineFlightMs(pace.flightMs) : pace.flightMs
  const fxPrefs = useMemo(() => ({ hapticsEnabled, soundEnabled }), [hapticsEnabled, soundEnabled])
  const legalIds = useMemo(() => new Set(legal.map((c) => c.id)), [legal])
  const pp = useMemo(() => ({ passAndPlay, humanSeats }), [passAndPlay, humanSeats])
  const you = online ? mySeat : uiSeat(state, pp)
  const seats = useMemo(() => seatViewsFromSpades(state.players, you), [state.players, you])
  const northSeat = engineSeatFromSlot(2, you)
  const westSeat = engineSeatFromSlot(1, you)
  const eastSeat = engineSeatFromSlot(3, you)
  const bidTrackOrder = [northSeat, westSeat, eastSeat, you] as const
  const yourTeam = viewerPartnership(pp, online ? you : null)
  const prevHumanBid = useRef(state.bids[you])
  const { showPass, acknowledge, canAct } = usePassReady(state.whoseTurn, pp)
  const passDeviceMode = useMemo((): import('./PassDeviceBanner').PassDeviceMode => {
    if (state.phase === 'bidding') return 'bid'
    return 'turn'
  }, [state.phase])
  const humanTurn = online
    ? state.whoseTurn === you
    : state.whoseTurn != null && isHumanControlled(state.whoseTurn, pp) && canAct
  const bidRecapActive = drama === 'bids' && bidRecap != null
  const yourTurn =
    humanTurn &&
    state.phase === 'playing' &&
    state.whoseTurn === you &&
    !flight &&
    !bidRecapActive
  const humanBidTurn = humanTurn && state.phase === 'bidding' && state.whoseTurn === you
  const hideHand =
    humanBidTurn && state.rules.blindNil && !handRevealed && state.players[you].bid == null
  const yourHand = useMemo(
    () =>
      sortSpadesHand(state.players[you].hand).filter((c) => c.id !== pendingOnlineId),
    [state.players, you, pendingOnlineId],
  )

  useEffect(() => {
    const hand = state.players[you].hand
    if (pendingOnlineId && !hand.some((c) => c.id === pendingOnlineId)) {
      setPendingOnlineId(null)
    }
  }, [state.players, you, pendingOnlineId])

  useEffect(() => {
    setHandRevealed(!state.rules.blindNil)
  }, [state.handNumber, state.rules.blindNil])

  const clearHandEndDrama = useCallback(() => {
    if (dramaTimer.current != null) window.clearTimeout(dramaTimer.current)
    dramaTimer.current = null
    setDrama(null)
    setDramaMsg(null)
    setDramaSub(null)
  }, [])

  const fireDrama = useCallback(
    (
      kind: 'spades' | 'nil' | 'bids' | 'set' | 'bag',
      message: string,
      subtitle?: string,
      opts?: { persist?: boolean },
    ) => {
      if (dramaTimer.current != null) window.clearTimeout(dramaTimer.current)
      const persistManual =
        opts?.persist === true &&
        (kind === 'bids' || kind === 'nil' || kind === 'set' || kind === 'bag')
      if (skipRecaps && isHandEndDramaKind(kind)) {
        setDrama(null)
        setDramaMsg(null)
        setDramaSub(null)
        setDramaToast(message)
        window.setTimeout(() => setDramaToast(null), 1800)
        dramaTimer.current = null
        return
      }
      setDrama(kind)
      setDramaMsg(message)
      setDramaSub(subtitle ?? null)
      if (!persistManual) {
        const holdKind = isNegativeDramaKind(kind)
          ? 'negative'
          : isCelebrateDramaKind(kind)
            ? 'celebrate'
            : 'info'
        const ms =
          kind === 'bids'
            ? skipRecaps
              ? 80
              : SPADES_BID_RECAP_HOLD_MS
            : dramaHoldMs(holdKind, {
                gameSpeed,
                skipRecaps,
                reduceMotion: systemReduceMotion(),
              })
        if (ms === 0) {
          setDrama(null)
          setDramaMsg(null)
          setDramaSub(null)
          dramaTimer.current = null
          return
        }
        dramaTimer.current = window.setTimeout(() => {
          setDrama(null)
          setDramaMsg(null)
          setDramaSub(null)
          if (kind === 'bids') {
            setBidRecap(null)
            onReleaseBidRecap?.()
          }
          dramaTimer.current = null
        }, ms)
      } else {
        dramaTimer.current = null
      }
    },
    [onReleaseBidRecap, skipRecaps, gameSpeed],
  )

  const dismissDrama = useCallback(() => {
    if (dramaTimer.current != null) window.clearTimeout(dramaTimer.current)
    dramaTimer.current = null
    const wasBids = drama === 'bids'
    setBidRecap(null)
    const queue = ppDramaQueue.current
    if (queue.length > 0) queue.shift()
    const next = queue[0]
    if (next) {
      setDrama(next.kind)
      setDramaMsg(next.message)
      setDramaSub(next.subtitle ?? null)
      if (wasBids) onReleaseBidRecap?.()
      return
    }
    ppDramaQueue.current = []
    setDrama(null)
    setDramaMsg(null)
    setDramaSub(null)
    if (wasBids) onReleaseBidRecap?.()
  }, [drama, onReleaseBidRecap])

  useEffect(() => {
    if (!drama || !isHandEndDramaKind(drama)) return
    if (state.phase !== 'bidding' && state.phase !== 'playing') return
    clearHandEndDrama()
  }, [state.phase, drama, clearHandEndDrama])

  const playerNames = useMemo(() => {
    const names = {} as Record<Seat, string>
    for (const s of [0, 1, 2, 3] as Seat[]) names[s] = state.players[s].name
    return names
  }, [state.players])

  const screenPlayerNames = useMemo(() => {
    const names = {} as Record<Seat, string>
    for (const s of [0, 1, 2, 3] as Seat[]) names[screenSlot(s, you)] = playerNames[s]
    return names
  }, [playerNames, you])

  const toScreenPlays = useCallback(
    (plays: TrickPlay[]) => plays.map((p) => ({ ...p, seat: screenSlot(p.seat, you) })),
    [you],
  )

  const resolveWinner = useCallback(
    (plays: Parameters<typeof trickWinner>[0]) => trickWinner(plays, state.spadesBroken),
    [state.spadesBroken],
  )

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

  useEffect(() => {
    if (!skipRecaps || online) return
    if (state.phase !== 'hand_result' || state.matchComplete) return
    const t = window.setTimeout(() => onNextHand(), 120)
    return () => window.clearTimeout(t)
  }, [skipRecaps, online, state.phase, state.handNumber, state.matchComplete, onNextHand])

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

  useEffect(() => {
    if (state.whoseTurn === you && prevTurn.current !== you) {
      if (state.phase === 'playing') fxYourTurn(fxPrefs)
    }
    prevTurn.current = state.whoseTurn
  }, [state.whoseTurn, state.phase, you, fxPrefs])

  const startFlight = useCallback((next: FlightState) => {
    if (showPass) {
      flightBusy.current = false
      return
    }
    flightBusy.current = true
    setInFlightIds((prev) => {
      const n = new Set(prev)
      n.add(next.card.id)
      return n
    })
    setFlight(next)
  }, [showPass])

  const enqueueOrStart = useCallback(
    (next: FlightState) => {
      if (showPass) return
      if (flightBusy.current) {
        if (flightQueue.current.some((f) => f.card.id === next.card.id)) return
        flightQueue.current.push(next)
        setInFlightIds((prev) => {
          const n = new Set(prev)
          n.add(next.card.id)
          return n
        })
        return
      }
      startFlight(next)
    },
    [showPass, startFlight],
  )

  const claimPlay = useOnlinePlayLock(state, () => setPendingOnlineId(null))

  const emitPlay = useCallback(
    (card: Card) => {
      if (online && onOnlineAction) {
        if (!claimPlay(card.id)) return
        setPendingOnlineId(card.id)
        onOnlineAction({ type: 'play_card', cardId: card.id })
        return
      }
      onCardClick(card)
    },
    [online, onOnlineAction, onCardClick, claimPlay],
  )

  const emitBid = useCallback(
    (choice: BidChoice) => {
      if (online && onOnlineAction) {
        onOnlineAction({
          type: 'submit_bid',
          bid: choice.bid,
          nil: choice.nil || undefined,
          blindNil: choice.blindNil || undefined,
        })
        return
      }
      onSubmitBid(choice)
    },
    [online, onOnlineAction, onSubmitBid],
  )

  const finishFlight = useCallback(() => {
    const current = flight
    if (!current) {
      flightBusy.current = false
      return
    }
    settledFlights.current.add(current.card.id)
    setInFlightIds((prev) => {
      const n = new Set(prev)
      n.delete(current.card.id)
      return n
    })
    setFlight(null)
    if (current.kind === 'play-in' && !online) {
      emitPlay(current.card)
    }
    const queued = flightQueue.current.shift()
    if (queued) startFlight(queued)
    else flightBusy.current = false
  }, [flight, emitPlay, startFlight, online])

  if (adoptedHand.current !== state.handNumber) {
    adoptedHand.current = state.handNumber
    const ids = state.currentTrick.map((p) => p.card.id)
    if (state.phase === 'trick_reveal' && state.lastTrick) {
      for (const play of state.lastTrick.plays) ids.push(play.card.id)
    }
    dealtTrick.current = new Set(ids)
  }

  /** AI play flights. Queued so fast speed never drops a card mid-air. */
  useLayoutEffect(() => {
    if (state.phase !== 'playing') return

    const plays = state.currentTrick
    if (plays.length === 0) return

    for (const p of plays) {
      if (online ? p.seat === you : isHumanControlled(p.seat, pp)) continue
      if (dealtTrick.current.has(p.card.id)) {
        settledFlights.current.add(p.card.id)
        continue
      }
      if (settledFlights.current.has(p.card.id)) continue
      if (inFlightIds.has(p.card.id)) continue

      settledFlights.current.add(p.card.id)

      const felt = document.querySelector('[data-trick-felt]') as HTMLElement | null
      const from = seatOriginRect(p.seat)
      if (!from) continue
      const to = felt
        ? trickSeatRect(felt, screenSlot(p.seat, you), p.card.id)
        : {
            left: window.innerWidth / 2 - 50,
            top: window.innerHeight / 2 + 40,
            width: 110,
            height: 154,
          }

      enqueueOrStart({
        kind: 'play-ai',
        card: p.card,
        from,
        to,
        durationMs: flightMs,
      })
    }
  }, [state.phase, state.currentTrick, inFlightIds, enqueueOrStart, flightMs, pp, online, you])

  useEffect(() => {
    if (state.phase === 'trick_reveal' && state.lastTrick) {
      setInFlightIds(new Set())
      flightQueue.current = []
      flightBusy.current = false
      setFlight(null)
      for (const p of state.lastTrick.plays) {
        settledFlights.current.add(p.card.id)
      }
    }
    if (state.currentTrick.length < prevTrickLen.current) {
      settledFlights.current.clear()
    }
    prevTrickLen.current = state.currentTrick.length
  }, [state.phase, state.lastTrick, state.currentTrick.length])

  useEffect(() => {
    settledFlights.current.clear()
    flightQueue.current = []
    flightBusy.current = false
    setInFlightIds(new Set())
    setFlight(null)
    ppDramaQueue.current = []
  }, [state.handNumber])

  useEffect(() => {
    if (state.phase === 'trick_reveal' && state.lastTrick) {
      fxTrickWin(fxPrefs)
    }
  }, [state.phase, state.lastTrick, fxPrefs])

  useEffect(() => {
    if (state.spadesBroken && !prevSpadesBroken.current) {
      fireDrama(
        'spades',
        humorMode && humorActive() ? humorSpadesBroken() : '♠ Spades are broken!',
      )
      fxSpadesBroken(fxPrefs)
    }
    prevSpadesBroken.current = state.spadesBroken
  }, [state.spadesBroken, fireDrama, fxPrefs, humorMode])

  useEffect(() => {
    const prev = prevPhase.current

    if (state.phase === 'playing' && prev === 'bidding') {
      const totals = teamContractBids(state.bids)
      const table = totals.ns + totals.ew
      const recap: SpadesBidRecap = {
        tableBooks: table,
        teams: totals,
        players: ([0, 2, 1, 3] as Seat[]).map((seat) => {
          const bid = state.bids[seat]
          const label = bid
            ? bid.blindNil
              ? 'B∅'
              : bid.nil
                ? 'Nil'
                : String(bid.bid)
            : 'none'
          return {
            seat,
            name: state.players[seat].name,
            label,
            team: partnershipOf(seat),
            isPartner: partnershipOf(seat) === yourTeam,
            isDealer: state.dealer === seat,
          }
        }),
      }
      setBidRecap(recap)
      fireDrama(
        'bids',
        `${teamLabel('ns', yourTeam)} ${totals.ns} · ${teamLabel('ew', yourTeam)} ${totals.ew}`,
        `${table} book${table === 1 ? '' : 's'} on the table`,
        passAndPlay ? { persist: true } : undefined,
      )
    }

    if (
      (state.phase === 'hand_result' || state.phase === 'game_over') &&
      prev !== 'hand_result' &&
      prev !== 'game_over'
    ) {
      fxHandEnd(fxPrefs)
      const handSummary = state.lastHandSummary
      if (
        handSummary &&
        (teamHandResult('ns', handSummary) === 'set' ||
          teamHandResult('ew', handSummary) === 'set')
      ) {
        fxTeamSet(fxPrefs)
      }
      if (passAndPlay && state.phase === 'hand_result') {
        const summary = state.lastHandSummary
        const queue: { kind: 'nil' | 'set' | 'bag'; message: string; subtitle?: string }[] =
          []

        const humanNilSeats = ([0, 1, 2, 3] as Seat[]).filter(
          (seat) => isHumanControlled(seat, pp) && state.bids[seat]?.nil,
        )
        if (humanNilSeats.length > 0) {
          const lines = humanNilSeats.map((seat) => {
            const bid = state.bids[seat]!
            const made = state.players[seat].tricksWon === 0
            const label = bid.blindNil
              ? made
                ? 'Blind nil made!'
                : 'Blind nil failed!'
              : made
                ? 'Nil made!'
                : 'Nil failed!'
            return `${state.players[seat].name}: ${label}`
          })
          if (humanNilSeats.some((seat) => state.players[seat].tricksWon === 0)) {
            fxNilMade(fxPrefs)
          }
          queue.push({ kind: 'nil', message: lines.join(' · ') })
        }

        if (summary) {
          const humanTeams = new Set(
            ([0, 1, 2, 3] as Seat[])
              .filter((seat) => isHumanControlled(seat, pp))
              .map((seat) => partnershipOf(seat)),
          )
          for (const team of humanTeams) {
            const teamDetail = summary.teams[team]
            if (teamHandResult(team, summary) === 'set') {
              queue.push({
                kind: 'set',
                message: humorMode ? 'Set: contract missed' : `${teamLabel(team)} set`,
                subtitle: `${teamDetail.tricksTaken} of ${teamDetail.teamBid} books`,
              })
            }
            if (teamDetail.bagPenalty > 0) {
              queue.push({
                kind: 'bag',
                message: humorMode
                  ? 'Bag penalty!'
                  : `${state.rules.bagsPerPenalty} bags: penalty off the board`,
                subtitle: `−${teamDetail.bagPenalty} points`,
              })
            } else if (teamDetail.bagsAdded >= 3) {
              queue.push({
                kind: 'bag',
                message: humorMode ? 'Sandbags piling up' : `+${teamDetail.bagsAdded} bags`,
                subtitle: `${summary.bagsAfter[team]} total`,
              })
            }
          }
        }

        if (queue.length > 0) {
          ppDramaQueue.current = queue
          const first = queue[0]
          fireDrama(first.kind, first.message, first.subtitle, { persist: true })
        }
        prevPhase.current = state.phase
        return
      }
      // Solo: queue dramas so nil/set/bag all get a turn (same as PP path)
      const soloQueue: Array<{
        kind: 'nil' | 'set' | 'bag'
        message: string
        subtitle?: string
      }> = []
      const summary = state.lastHandSummary
      const humanBid = state.bids[you]
      if (humanBid?.nil) {
        if (state.players[you].tricksWon === 0) {
          soloQueue.push({
            kind: 'nil',
            message: humanBid.blindNil ? 'Blind nil made!' : 'Nil made!',
          })
          fxNilMade(fxPrefs)
        } else {
          soloQueue.push({
            kind: 'nil',
            message: humanBid.blindNil ? 'Blind nil failed!' : 'Nil failed!',
          })
        }
      }
      if (summary) {
        const teamDetail = summary.teams[yourTeam]
        if (teamHandResult(yourTeam, summary) === 'set') {
          soloQueue.push({
            kind: 'set',
            message: humorMode ? 'Set: contract missed' : `${teamLabel(yourTeam)} set`,
            subtitle: `${teamDetail.tricksTaken} of ${teamDetail.teamBid} books`,
          })
        }
        if (teamDetail.bagPenalty > 0) {
          soloQueue.push({
            kind: 'bag',
message: humorMode
                  ? 'Bag penalty!'
                  : `${state.rules.bagsPerPenalty} bags: penalty off the board`,
                subtitle: `−${teamDetail.bagPenalty} points`,
          })
        } else if (teamDetail.bagsAdded >= 3) {
          soloQueue.push({
            kind: 'bag',
            message: humorMode ? 'Sandbags piling up' : `+${teamDetail.bagsAdded} bags`,
            subtitle: `${summary.bagsAfter[yourTeam]} total`,
          })
        }
      }
      if (soloQueue.length > 0) {
        const [first, ...rest] = soloQueue
        fireDrama(first.kind, first.message, first.subtitle)
        if (rest.length > 0) {
          ppDramaQueue.current = rest.map((d) => ({
            kind: d.kind,
            message: d.message,
            subtitle: d.subtitle,
          }))
          // Chain remaining after first auto-dismisses via timer. use sequential timeouts
          let delay = dramaHoldMs(first.kind === 'nil' ? 'celebrate' : 'negative', {
            gameSpeed,
            skipRecaps,
          })
          for (const item of rest) {
            window.setTimeout(() => {
              fireDrama(item.kind, item.message, item.subtitle)
            }, delay)
            delay += dramaHoldMs(item.kind === 'nil' ? 'celebrate' : 'negative', {
              gameSpeed,
              skipRecaps,
            })
          }
          ppDramaQueue.current = []
        }
      }
    }
    prevPhase.current = state.phase
  }, [
    state.phase,
    state.bids,
    state.players,
    state.dealer,
    state.lastHandSummary,
    fxPrefs,
    fireDrama,
    humorMode,
    passAndPlay,
    pp,
    you,
    yourTeam,
    gameSpeed,
    skipRecaps,
  ])

  useEffect(() => {
    const cur = state.bids[you]
    const hadBid = prevHumanBid.current != null
    if (!hadBid && cur != null && state.phase === 'bidding') {
      setBidToast(withHumor('Bid locked in', humorSpadesBidLocked, humorMode))
    }
    prevHumanBid.current = cur
  }, [state.bids, state.phase, humorMode, you])

  useEffect(() => {
    if (!bidToast) return
    const t = window.setTimeout(() => setBidToast(null), 2200)
    return () => window.clearTimeout(t)
  }, [bidToast])

  useEffect(() => {
    prevHumanBid.current = undefined
  }, [state.handNumber])

  useEffect(() => {
    const msg = onlineWarning ?? state.warning
    if (msg && /illegal|not a legal|not your turn/i.test(msg)) fxIllegal(fxPrefs)
  }, [state.warning, onlineWarning, fxPrefs])

  const statusText = useMemo(() => {
    if (state.phase === 'bidding') {
      if (humanBidTurn) {
        if (hideHand) return 'Cards face-down. Look at your cards or bid blind nil'
        return humorMode ? 'Your bid. Partner is sweating' : 'Your bid'
      }
      const seat = state.whoseTurn
      if (seat != null) {
        return humorMode
          ? humorSpadesAiThinking(state.players[seat].name)
          : `${state.players[seat].name} is bidding…`
      }
      return 'Bidding'
    }
    if (state.phase === 'trick_reveal' && state.message && humorMode) {
      const nameMatch = state.message.match(/^(.+?)\s+wins/)
      if (nameMatch) return humorSpadesTrickWin(nameMatch[1])
    }
    if (state.message && state.phase !== 'trick_reveal') return state.message
    // Play-turn prompt is the banner between HUD and hand
    if (yourTurn) return null
    if (state.whoseTurn != null) {
      const p = state.players[state.whoseTurn]
      const cue = seatPlayCue({
        whoseTurn: state.whoseTurn,
        you,
        name: p.name,
        isHuman: p.isHuman,
        online,
      })
      if (cue.kind === 'you') return null
      if (cue.kind === 'pass' || cue.kind === 'wait') return cue.text
      return withHumor(`${cue.name} is thinking…`, () => humorSpadesAiThinking(cue.name), humorMode)
    }
    return null
  }, [state, humanBidTurn, yourTurn, hideHand, humorMode, you, online])

  const handleHandClick = useCallback(
    (card: Card, el: HTMLElement) => {
      if (state.phase !== 'playing' || state.whoseTurn !== you) return
      if (!online && (flightBusy.current || flight)) return
      if (online && pendingOnlineId) return
      if (legalIds.size > 0 && !legalIds.has(card.id)) {
        emitPlay(card)
        return
      }
      const felt = document.querySelector('[data-trick-felt]') as HTMLElement | null
      const to = felt
        ? trickSeatRect(felt, screenSlot(you, you))
        : {
            left: window.innerWidth / 2 - 50,
            top: window.innerHeight / 2 + 40,
            width: 110,
            height: 154,
          }
      settledFlights.current.add(card.id)
      fxPlayCard(fxPrefs)
      if (online) emitPlay(card)
      startFlight({
        kind: 'play-in',
        card,
        from: rectOf(el),
        to,
        durationMs: flightMs,
      })
    },
    [
      state.phase,
      state.whoseTurn,
      flight,
      legalIds,
      emitPlay,
      fxPrefs,
      startFlight,
      flightMs,
      you,
      online,
      pendingOnlineId,
    ],
  )

  const partnerSeat = ((you + 2) % 4) as Seat
  const yourTeamId = yourTeam
  const nsBid = teamContractBid('ns', state.bids)
  const ewBid = teamContractBid('ew', state.bids)
  const nsTricks = state.players[0].tricksWon + state.players[2].tricksWon
  const ewTricks = state.players[1].tricksWon + state.players[3].tricksWon
  const matchChips: MatchStripChip[] = [
    {
      text: `NS ${nsTricks}/${nsBid || 'none'}`,
      tone: nsBid > 0 && nsTricks >= nsBid ? 'gold' : undefined,
    },
    {
      text: `EW ${ewTricks}/${ewBid || 'none'}`,
      tone: ewBid > 0 && ewTricks >= ewBid ? 'gold' : undefined,
    },
    {
      text: `bags ${state.teamBags.ns}/${state.teamBags.ew}`,
    },
  ]
  for (const seat of [0, 1, 2, 3] as Seat[]) {
    const bid = state.bids[seat]
    if (!bid?.nil) continue
    const clean = state.players[seat].tricksWon === 0
    matchChips.push({
      text: `${state.players[seat].name} NIL`,
      tone: clean ? 'gold' : 'hot',
    })
  }

  return (
    <div
      className={[
        'table-screen',
        'table-screen--spades',
        dealing ? 'table-screen--dealing' : '',
        humanBidTurn ? 'table-screen--bidding' : '',
        yourTurn || humanBidTurn ? 'table-screen--your-turn' : '',
        coachOpen ? 'table-screen--coach' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-felt={feltStyle}
    >
      <TableHeader
        gameLabel="Spades"
        gameIcon="♠"
        handNumber={state.handNumber}
        raceTo={state.rules.raceTo}
        metaExtra={state.spadesBroken ? '♠ broken' : '♠ unbroken'}
        onOpenMenu={() => setShowMenu(true)}
        onOpenScores={() => setShowScores(true)}
        onOpenLastTrick={() => setShowLast(true)}
        onSettings={onSettings}
        compact
        lastTrickPip={Boolean(state.lastTrick)}
        linkLabel={
          online
            ? linkStatusLine(connected, connectionStopped, latencyMs)
            : null
        }
        linkLive={connected && !connectionStopped}
      />
      <div className="table-strip-stack">
      {coachOpen && (
        <CoachTips
          open={coachOpen}
          onDone={() => setCoachOpen(false)}
          tips={gameCoachTips('spades', pp)}
          gameId="spades"
          onOpenChange={onCoachOpenChange}
        />
      )}
      <MatchStrip
        nowrap
        kicker={`Hand ${state.handNumber || 1}`}
        chips={
          state.phase === 'playing' || state.phase === 'trick_reveal' || state.phase === 'bidding'
            ? matchChips
            : [
                { text: `NS ${state.teamScores.ns}` },
                { text: `EW ${state.teamScores.ew}` },
              ]
        }
        status={
          yourTurn || humanBidTurn
            ? null
            : state.phase === 'bidding'
              ? matchTurnStatus(
                  state.whoseTurn,
                  you,
                  [0, 1, 2, 3].map((s) => state.players[s as Seat].name),
                  'Your bid',
                )
              : state.phase === 'playing' || state.phase === 'trick_reveal'
                ? matchTurnStatus(
                    state.whoseTurn,
                    you,
                    [0, 1, 2, 3].map((s) => state.players[s as Seat].name),
                  )
                : null
        }
      />
      </div>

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
            isDealer={state.dealer === northSeat}
            biddingPhase={biddingPhase}
            away={Boolean(awaySeats[northSeat])}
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
            isDealer={state.dealer === westSeat}
            biddingPhase={biddingPhase}
            away={Boolean(awaySeats[westSeat])}
          />
        </div>
        <div className="table-grid__center table-grid__center--spades">
          <SpadesDramaBanners
            drama={drama === 'bids' ? drama : null}
            message={drama === 'bids' ? dramaMsg : null}
            subtitle={drama === 'bids' ? dramaSub : null}
            bidRecap={drama === 'bids' ? bidRecap : null}
            onDismiss={passAndPlay && drama === 'bids' ? dismissDrama : undefined}
            centered
          />
          {!humanBidTurn && !biddingPhase && (
          <TrickArea
            plays={toScreenPlays(trickPlays)}
            playerNames={screenPlayerNames}
            reveal={trickReveal}
            hiddenCardIds={inFlightIds}
            holdMs={pace.holdMs}
            resolveWinner={resolveWinner}
            phase={state.phase}
            isYourTurn={state.whoseTurn === you}
            waitingName={
              state.whoseTurn != null ? state.players[state.whoseTurn].name : undefined
            }
          />
          )}
          {biddingPhase && !humanBidTurn && (
            <div className="spades-bid-track" aria-label="Bids this hand">
              {bidTrackOrder.map((seat) => {
                const bid = state.bids[seat]
                const isDealer = state.dealer === seat
                const biddingNow = state.whoseTurn === seat && bid == null
                const bidDone = bid != null
                const label = bidDone
                  ? bid.blindNil
                    ? 'B∅'
                    : bid.nil
                      ? '∅'
                      : String(bid.bid)
                  : biddingNow
                    ? '…'
                    : 'none'
                const status = bidDone
                  ? 'Bid in'
                  : biddingNow
                    ? 'Bidding'
                    : 'Waiting'
                return (
                  <div
                    key={seat}
                    className={[
                      'spades-bid-track__cell',
                      bidDone ? 'is-done' : '',
                      biddingNow ? 'is-active' : '',
                      !bidDone && !biddingNow ? 'is-waiting' : '',
                      isDealer ? 'is-dealer' : '',
                      partnershipOf(seat) === yourTeam ? 'is-partner' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                  >
                    <span className="spades-bid-track__name">
                      {isDealer && <span className="spades-bid-track__dealer">D</span>}
                      {state.players[seat].name}
                    </span>
                    <span className="spades-bid-track__val">{label}</span>
                    <span className="spades-bid-track__status">{status}</span>
                  </div>
                )
              })}
            </div>
          )}
          {!humanBidTurn && !biddingPhase && (
            <p
              className={[
                'spades-status',
                yourTurn || humanBidTurn ? 'spades-status--turn' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              role="status"
            >
              {statusText}
            </p>
          )}
          {humanBidTurn && !showMenu && !showScores && (
            <div className="spades-bid-stage">
              <SpadesBidPanel
                key={state.handNumber}
                nilAllowed={state.rules.nilBids}
                blindNilAllowed={state.rules.blindNil}
                handRevealed={handRevealed}
                partnerName={state.players[partnerSeat].name}
                bidderName={state.players[you].name}
                passAndPlay={passAndPlay}
                onPeek={() => {
                  setHandRevealed(true)
                  const bidder = state.players[you].name
                  setPeekToast(
                    passAndPlay
                      ? `${bidder} peeked: blind nil is closed`
                      : 'Cards revealed: blind nil is no longer available',
                  )
                  window.setTimeout(() => setPeekToast(null), 2800)
                }}
                onSubmit={emitBid}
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
            isDealer={state.dealer === eastSeat}
            biddingPhase={biddingPhase}
            away={Boolean(awaySeats[eastSeat])}
          />
        </div>

      </div>

      <div className="table-you">
        <div className="table-you__tools">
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
          {yourTurn && !humanBidTurn && (
            <div className="your-turn-banner your-turn-banner--below-hud" role="status">
              Your turn
            </div>
          )}
        </div>
        {(state.phase === 'bidding' ||
          state.phase === 'playing' ||
          state.phase === 'trick_reveal' ||
          state.phase === 'hand_result') && (
          <SpadesPlayerHud
            player={seats[you]}
            partner={seats[partnerSeat]}
            teamBags={state.teamBags[yourTeam]}
            bagsPerPenalty={state.rules.bagsPerPenalty}
            active={yourTurn || humanBidTurn}
            isDealer={state.dealer === you}
            biddingPhase={biddingPhase}
            yourBidTurn={humanBidTurn}
          />
        )}
      </div>

      <footer
        className={[
          'table-hand',
          yourTurn || (humanBidTurn && !hideHand) ? 'table-hand--your-turn' : '',
          hideHand ? 'spades-hand--concealed' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        data-seat-anchor={String(you)}
        style={{ position: 'relative' }}
      >
        <Hand
          leftHandLayout={leftHandLayout}
          cards={yourHand}
          legalIds={yourTurn ? legalIds : undefined}
          interactive={yourTurn && !flight}
          concealed={hideHand}
          yourTurn={yourTurn || (humanBidTurn && !hideHand)}
          flyingIds={inFlightIds}
          onCardClick={handleHandClick}
        />
        {hideHand && (
          <div className="spades-blind-veil" aria-hidden>
            <span className="spades-blind-veil__icon">🂠</span>
            <span className="spades-blind-veil__text">
              {passAndPlay
                ? `${state.players[you].name}: cards face-down. Peek from the bid panel.`
                : 'Cards face-down. Peek from the bid panel above'}
            </span>
          </div>
        )}
      </footer>

      {drama === 'set' && (
        <>
          <div className="drama-flash drama-flash--set" aria-hidden />
          <SetReaction />
        </>
      )}
      {drama === 'nil' && (
        <Confetti variant="party" count={72} intensity="epic" />
      )}

      <SpadesDramaBanners
        drama={drama && drama !== 'bids' ? drama : null}
        message={drama && drama !== 'bids' ? dramaMsg : null}
        subtitle={drama && drama !== 'bids' ? dramaSub : null}
        onDismiss={
          passAndPlay && (drama === 'nil' || drama === 'set' || drama === 'bag')
            ? dismissDrama
            : undefined
        }
      />

      {flight && (
        <CardFlight
          key={flight.card.id}
          card={flight.card}
          from={flight.from}
          to={flight.to}
          size="hand"
          durationMs={flight.durationMs}
          onDone={finishFlight}
        />
      )}

      <Toast
        message={
          !onlineWarning && noticeTone(state.warning) === 'info'
            ? state.warning
            : onlineWarning
              ? humorMode && /illegal|not a legal/i.test(onlineWarning)
                ? humorSpadesIllegal()
                : onlineWarning
              : state.warning && humorMode && /illegal|not a legal/i.test(state.warning)
                ? humorSpadesIllegal()
                : state.warning
        }
        tone={!onlineWarning && noticeTone(state.warning) === 'info' ? 'info' : 'warn'}
      />
      <Toast message={bidToast} tone="info" />
      <Toast message={peekToast} tone="info" />
      <Toast message={dramaToast} tone="info" />
      {!online && showPass && state.whoseTurn != null && (
        <PassDeviceBanner
          playerName={state.players[state.whoseTurn].name}
          characterId={state.players[state.whoseTurn].characterId}
          onReady={acknowledge}
          mode={passDeviceMode}
        />
      )}
      <SpadesScoreboard
        state={state}
        open={showScores}
        onClose={() => setShowScores(false)}
        yourTeam={yourTeamId}
        viewerSeat={you}
      />
      <LastTrickModal
        open={showLast}
        trick={
          state.lastTrick
            ? { ...state.lastTrick, plays: toScreenPlays(state.lastTrick.plays) }
            : null
        }
        playerNames={screenPlayerNames}
        resolveWinner={resolveWinner}
        gameIcon="♠"
        gameLabel="Last trick"
        onClose={() => setShowLast(false)}
      />
      <AchievementToast
        achievement={achievementToast ?? null}
        soundEnabled={soundEnabled}
        hapticsEnabled={hapticsEnabled}
        onDone={() => onAchievementDone?.()}
      />
      <SpadesOverlay
        state={state}
        passPlay={pp}
        humorMode={humorMode}
        online={online}
        canRematch={canRematch}
        hostName={hostName}
        hostAway={hostAway}
        viewerSeat={you}
        roomCode={roomCode}
        skipRecaps={skipRecaps}
        onNextHand={onNextHand}
        onShowMatchResults={onShowMatchResults}
        onNewGame={onNewGame}
        onHome={onHome}
        onReviewLastTrick={() => setShowLast(true)}
      />
      <TableMenu
        open={showMenu}
        gameLabel="Spades"
        gameIcon="♠"
        onClose={() => setShowMenu(false)}
        onSettings={onSettings}
        onHome={onHome}
        onStartOver={onStartOver}
        onAbandon={onAbandon}
        roomCode={roomCode}
        connected={connected}
        connectionStopped={connectionStopped}
      />
      <div className="table-notice" id="table-notice" />
    </div>
  )
}