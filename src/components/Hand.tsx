import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Card } from '../core/types'
import {
  handFanBlockHeight,
  handFanSideOverhang,
  layoutHandFan,
  type HandFanSize,
} from '../handFan'
import { nextHandCardId, type HandMoveKey } from '../handKeys'
import {
  HAND_TAP_SLOP_PX,
  playGestureDistance,
  resolvePlayerBoxPlayLineY,
  shouldCommitPlay,
} from '../handPlayGesture'
import { CardView } from './CardView'
import './Hand.css'

interface Props {
  cards: Card[]
  legalIds?: Set<string>
  /** Glowing outline. e.g. kitty card just picked up in Euchre. */
  highlightIds?: Set<string>
  /** Visible but not selectable. e.g. kitty pickup during dealer discard. */
  lockedIds?: Set<string>
  interactive?: boolean
  passMode?: boolean
  /** Euchre dealer discard phase. adjusts a11y copy. */
  discardMode?: boolean
  yourTurn?: boolean
  flyingIds?: Set<string>
  /** Face-down fan (e.g. Spades blind-nil bidding before peek). */
  concealed?: boolean
  /** Fan from the left edge. easier left-thumb reach on phones. */
  leftHandLayout?: boolean
  /** Confirmed play / pass select */
  onCardClick?: (card: Card, el: HTMLElement) => void
}

type DragState = {
  cardId: string
  pointerId: number
  startX: number
  startY: number
  x: number
  y: number
}

/**
 * Large-face hand fan. Play: tap to play, or drag past the south player box. 
 * release above that box commits; pull back to cancel.
 */
export function Hand({
  cards,
  legalIds,
  highlightIds,
  lockedIds,
  interactive,
  passMode,
  discardMode = false,
  yourTurn,
  flyingIds,
  concealed = false,
  leftHandLayout = false,
  onCardClick,
}: Props) {
  const handAria = passMode
    ? 'Your hand. Arrow keys move between cards. Enter selects a card to pass.'
    : discardMode
      ? 'Your hand. Arrow keys move between cards. Enter discards.'
      : 'Your hand. Arrow keys move between cards. Enter plays. You can also drag a card past your player box.'
  const cardActionAria = passMode
    ? 'Tap to select for pass'
    : discardMode
      ? 'Tap to discard'
      : 'Tap to play, or drag past your player box'
  const railRef = useRef<HTMLDivElement>(null)
  const handRef = useRef<HTMLDivElement>(null)
  const cardEls = useRef(new Map<string, HTMLElement>())
  const lastFireRef = useRef(0)
  const dragRef = useRef<DragState | null>(null)
  const [layout, setLayout] = useState({ cardW: 86, step: 28, cardH: 122 })
  // Mount the fan at the measured size. Updating an already-mounted fan can
  // leave the used box on the first height while the slots move.
  const [fitted, setFitted] = useState(false)
  const [pressedId, setPressedId] = useState<string | null>(null)
  const [drag, setDrag] = useState<DragState | null>(null)
  const [focusId, setFocusId] = useState<string | null>(null)
  const pendingFocusId = useRef<string | null>(null)

  useLayoutEffect(() => {
    const el = railRef.current
    if (!el) return

    const measure = () => {
      const raw = document.documentElement.getAttribute('data-card-size')
      const size: HandFanSize = raw === 'small' || raw === 'large' ? raw : 'medium'
      const footer = el.closest('.table-hand') as HTMLElement | null
      const slot = footer ? footer.clientHeight : 0
      let pad = 0
      if (footer) {
        const cs = getComputedStyle(footer)
        pad = (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0)
      }
      const handEl = footer?.querySelector('.hand') as HTMLElement | null
      let handPad = 0
      if (handEl) {
        const hs = getComputedStyle(handEl)
        handPad = (parseFloat(hs.paddingTop) || 0) + (parseFloat(hs.paddingBottom) || 0)
      }
      const room = slot > pad + handPad ? slot - pad - handPad : 0
      // Leave the tilt and a small inset so the face can use the rail.
      // A larger reserve made Large and Medium collapse to the same width.
      const narrow = el.clientWidth < 340
      const short = window.innerHeight <= 430
      const reserve = short && room >= 108 ? 36 : room >= 150 ? 52 : narrow ? 14 : 12
      const fitted = room > 12 ? Math.max(36, room - reserve) : undefined
      // Keep the fan inside the rail so it cannot cover the You bar.
      const maxCardH =
        fitted == null ? undefined : room >= 120 ? Math.min(fitted, Math.max(72, room - 32)) : fitted
      if (el.clientWidth < 8) return

      if (!leftHandLayout) {
        el.style.paddingLeft = ''
        el.style.paddingRight = ''
      }
      let padL = parseFloat(getComputedStyle(el).paddingLeft) || 0
      let padR = parseFloat(getComputedStyle(el).paddingRight) || 0
      const layoutFor = (width: number, cap?: number) =>
        layoutHandFan(width, cards.length, Boolean(passMode), size, cap)

      // Tilted end cards need side pad, or the first index clips at 360 and desktop.
      // On a narrow rail, spare pad is given back so each face stays at least 72px tall.
      let contentW = Math.max(0, el.clientWidth - padL - padR)
      let next = layoutFor(contentW, maxCardH)
      if (cards.length > 1) {
        const extra = window.innerWidth >= 360 ? 14 : 8
        const need = Math.ceil(handFanSideOverhang(cards.length, next.cardH)) + extra
        if (leftHandLayout) {
          if (need > padL + 0.5) {
            el.style.paddingLeft = `${need}px`
            padL = need
          }
        } else if (need > padL + 0.5 || need > padR + 0.5) {
          el.style.paddingLeft = `${need}px`
          el.style.paddingRight = `${need}px`
          padL = need
          padR = need
        }
        contentW = Math.max(0, el.clientWidth - padL - padR)
        next = layoutFor(contentW, maxCardH)
        // A narrow rail can shrink the face under 72px. Give back spare pad,
        // but keep the tilt overhang so the first index stays on screen.
        if (!leftHandLayout && next.cardH > 0 && next.cardH < 72) {
          while (next.cardH < 72) {
            const floor = Math.floor(handFanSideOverhang(cards.length, next.cardH))
            if (padL <= floor || padR <= floor) break
            padL -= 1
            padR -= 1
            el.style.paddingLeft = `${padL}px`
            el.style.paddingRight = `${padR}px`
            contentW = Math.max(0, el.clientWidth - padL - padR)
            next = layoutFor(contentW, maxCardH)
          }
        }
      }

      setLayout({ cardW: next.cardW, step: next.step, cardH: next.cardH })
      setFitted(true)
    }

    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    const footer = el.closest('.table-hand')
    if (footer) ro.observe(footer)
    const mo = new MutationObserver(measure)
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-card-size'],
    })
    const screen = el.closest('.table-screen')
    if (screen) {
      mo.observe(screen, {
        attributes: true,
        attributeFilter: ['class'],
      })
    }
    window.addEventListener('resize', measure)
    return () => {
      ro.disconnect()
      mo.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [cards.length, passMode, leftHandLayout])

  const n = cards.length
  const fanWidth =
    n === 0 ? 0 : layout.cardW + Math.max(0, n - 1) * layout.step

  const archPx = layout.cardH < 80 || n <= 1 ? 0 : Math.min(22, 8 + n * 0.9)
  const maxRotate = Math.min(12, 5 + n * 0.45)
  const fanHeight = handFanBlockHeight(n, layout.cardW, layout.cardH)

  const isPlayable = useCallback(
    (card: Card) => {
      if (flyingIds?.has(card.id)) return false
      if (passMode) return true
      if (legalIds != null && legalIds.size > 0 && !legalIds.has(card.id)) {
        return false
      }
      return true
    },
    [flyingIds, legalIds, passMode],
  )

  const fireCard = useCallback(
    (card: Card) => {
      if (!interactive || !onCardClick) return
      const now = performance.now()
      if (now - lastFireRef.current < 220) return
      lastFireRef.current = now
      const el = cardEls.current.get(card.id)
      if (!el) return
      onCardClick(card, el)
    },
    [interactive, onCardClick],
  )

  const clearDrag = useCallback((pointerId?: number) => {
    const d = dragRef.current
    if (d && (pointerId == null || d.pointerId === pointerId)) {
      const slot = cardEls.current.get(d.cardId)
      try {
        slot?.releasePointerCapture(d.pointerId)
      } catch {
        /* ignore */
      }
      dragRef.current = null
      setDrag(null)
      setPressedId(null)
    }
  }, [])

  /** Release above this Y (client) → play. Top of the south player info box. */
  const playLineY = useCallback(() => resolvePlayerBoxPlayLineY(handRef.current), [])

  const onSlotPointerDown = useCallback(
    (card: Card, e: ReactPointerEvent<HTMLElement>) => {
      if (!interactive || !onCardClick) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      if (!isPlayable(card)) return
      if (flyingIds?.has(card.id)) return

      // Pass mode: tap only
      if (passMode) {
        e.preventDefault()
        e.stopPropagation()
        fireCard(card)
        return
      }

      e.preventDefault()
      e.stopPropagation()

      const next: DragState = {
        cardId: card.id,
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
      }
      dragRef.current = next
      setDrag(next)
      setPressedId(card.id)

      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        /* ignore */
      }
    },
    [interactive, onCardClick, isPlayable, flyingIds, passMode, fireCard],
  )

  const onSlotPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const d = dragRef.current
      if (!d || d.pointerId !== e.pointerId) return
      // Keep drag following finger. preventDefault stops scroll steal
      e.preventDefault()
      const next = { ...d, x: e.clientX, y: e.clientY }
      dragRef.current = next
      setDrag(next)
    },
    [],
  )

  const onSlotPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      const d = dragRef.current
      if (!d || d.pointerId !== e.pointerId) return

      const line = playLineY()
      const commit = shouldCommitPlay({
        startX: d.startX,
        startY: d.startY,
        releaseX: e.clientX,
        releaseY: e.clientY,
        playLineY: line,
        leftHandLayout,
      })

      const card = cards.find((c) => c.id === d.cardId)
      clearDrag(e.pointerId)
      if (commit && card) fireCard(card)
    },
    [cards, clearDrag, fireCard, playLineY, leftHandLayout],
  )

  const onSlotPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLElement>) => {
      clearDrag(e.pointerId)
    },
    [clearDrag],
  )

  const keyIds = cards
    .filter(
      (card) =>
        Boolean(interactive) &&
        !concealed &&
        !lockedIds?.has(card.id) &&
        isPlayable(card),
    )
    .map((card) => card.id)
  const tabId = keyIds.includes(focusId ?? '') ? focusId : (keyIds[0] ?? null)

  useLayoutEffect(() => {
    const id = pendingFocusId.current
    if (!id) return
    pendingFocusId.current = null
    const btn = cardEls.current.get(id)?.querySelector('.hand__hit')
    if (btn instanceof HTMLButtonElement) btn.focus()
  }, [focusId])

  function onHandKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') {
      return
    }
    if (!interactive || concealed || keyIds.length === 0) return
    e.preventDefault()
    const active =
      document.activeElement?.closest('[data-hand-card-id]')?.getAttribute('data-hand-card-id') ??
      null
    const next = nextHandCardId(keyIds, active, e.key as HandMoveKey)
    if (!next) return
    pendingFocusId.current = next
    setFocusId(next)
  }

  return (
    <div
      ref={handRef}
      onKeyDown={onHandKeyDown}
      className={[
        'hand',
        interactive && !concealed ? 'hand--interactive' : '',
        passMode ? 'hand--pass' : '',
        yourTurn && !concealed ? 'hand--your-turn' : '',
        concealed ? 'hand--concealed' : '',
        leftHandLayout ? 'hand--left' : '',
        drag ? 'hand--dragging' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      role="list"
      aria-label={handAria}
    >
      <div className="hand__rail" ref={railRef}>
        {fitted && (
        <div
          className="hand__fan"
          style={{ width: fanWidth || '100%', height: fanHeight }}
        >
          {cards.map((card, i) => {
            const flying = flyingIds?.has(card.id) ?? false
            const isLegal = !legalIds || legalIds.has(card.id)
            const highlighted = highlightIds?.has(card.id) ?? false
            const locked = lockedIds?.has(card.id) ?? false
            const dimmed =
              locked ||
              (interactive &&
                !passMode &&
                legalIds != null &&
                legalIds.size > 0 &&
                !isLegal)
            const t =
              n <= 1 ? 0 : (i - (n - 1) / 2) / Math.max((n - 1) / 2, 1)
            const rotate = t * maxRotate
            const lift = t * t * archPx
            const left = i * layout.step

            const isTop = i === n - 1
            // Wide hit face: almost full peek + a bit of body for easy grabs
            const hitW = isTop
              ? layout.cardW
              : Math.max(layout.step + 10, Math.min(layout.cardW * 0.55, 48))
            const hitH = isTop
              ? layout.cardH
              : Math.max(layout.cardH * 0.62, 64)

            const pressed = pressedId === card.id
            const dragging = drag?.cardId === card.id
            const dragTx = dragging && drag ? drag.x - drag.startX : 0
            const dragTy = dragging && drag ? drag.y - drag.startY : 0
            const commitHint =
              dragging && drag
                ? shouldCommitPlay({
                    startX: drag.startX,
                    startY: drag.startY,
                    releaseX: drag.x,
                    releaseY: drag.y,
                    playLineY: playLineY(),
                    leftHandLayout,
                  })
                : false

            return (
              <div
                key={card.id}
                className={[
                  'hand__slot',
                  dimmed ? 'hand__slot--dimmed' : '',
                  highlighted ? 'hand__slot--picked-up' : '',
                  locked ? 'hand__slot--kitty-locked' : '',
                  pressed ? 'hand__slot--pressed' : '',
                  !dimmed && interactive ? 'hand__slot--live' : '',
                  dragging ? 'hand__slot--drag' : '',
                  commitHint ? 'hand__slot--commit' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                role="listitem"
                data-hand-card-id={card.id}
                ref={(node) => {
                  if (node) cardEls.current.set(card.id, node)
                  else cardEls.current.delete(card.id)
                }}
                style={{
                  left,
                  bottom: archPx,
                  width: layout.cardW,
                  height: layout.cardH,
                  zIndex: dragging ? 50 : i + 1,
                  transform: dragging
                    ? `translate3d(${dragTx}px, ${dragTy}px, 0) translateY(${lift}px) rotate(${rotate * 0.2}deg) scale(1.08)`
                    : highlighted
                      ? `translateY(${lift - 10}px) rotate(${rotate}deg)`
                      : `translateY(${lift}px) rotate(${rotate}deg)`,
                  visibility: flying ? 'hidden' : 'visible',
                  pointerEvents: flying || dimmed ? 'none' : 'auto',
                  transition: dragging ? 'none' : undefined,
                }}
                onPointerDown={
                  interactive && !dimmed && !flying
                    ? (e) => onSlotPointerDown(card, e)
                    : undefined
                }
                onPointerMove={
                  interactive && !passMode ? onSlotPointerMove : undefined
                }
                onPointerUp={
                  interactive && !passMode ? onSlotPointerUp : undefined
                }
                onPointerCancel={
                  interactive && !passMode ? onSlotPointerCancel : undefined
                }
              >
                <CardView
                  card={card}
                  size="hand"
                  decorative
                  faceDown={concealed}
                  selected={false}
                  dimmed={dimmed}
                  style={
                    {
                      width: layout.cardW,
                      height: layout.cardH,
                      ['--card-w']: `${layout.cardW}px`,
                      ['--card-h']: `${layout.cardH}px`,
                      ['--rank-size']: `${
                        isTop
                          ? Math.max(22, layout.cardW * 0.4)
                          : Math.min(
                              Math.max(18, layout.cardW * 0.36),
                              Math.max(16, layout.step * 0.9),
                            )
                      }px`,
                      ['--suit-size']: `${
                        isTop
                          ? Math.max(18, layout.cardW * 0.32)
                          : Math.min(
                              Math.max(14, layout.cardW * 0.3),
                              Math.max(13, layout.step * 0.72),
                            )
                      }px`,
                      ['--pip-size']: `${Math.max(20, layout.cardW * 0.34)}px`,
                      ['--corner-pad']: `${Math.max(3, layout.cardW * 0.045)}px`,
                      pointerEvents: 'none',
                    } as CSSProperties
                  }
                />
                {/* Full-card grab surface for touch (sits under finger) */}
                <button
                  type="button"
                  className="hand__hit"
                  tabIndex={card.id === tabId ? 0 : -1}
                  disabled={!interactive || dimmed || flying}
                  aria-label={`${card.rank} of ${card.suit}${
                    dimmed ? ' (not legal)' : ''
                  }. ${cardActionAria}.`}
                  style={{ width: hitW, height: hitH }}
                  onClick={(e) => {
                    // Keyboard activation only. touch uses pointer handlers on slot
                    if (e.detail === 0) {
                      e.stopPropagation()
                      if (!interactive || dimmed || flying) return
                      fireCard(card)
                    } else {
                      e.preventDefault()
                      e.stopPropagation()
                    }
                  }}
                />
              </div>
            )
          })}
        </div>
        )}
      </div>
      {drag && !passMode && (
        <div
          className={`hand__flick-hint ${
            shouldCommitPlay({
              startX: drag.startX,
              startY: drag.startY,
              releaseX: drag.x,
              releaseY: drag.y,
              playLineY: playLineY(),
              leftHandLayout,
            })
              ? 'hand__flick-hint--go'
              : ''
          }`}
          aria-hidden
        >
          {shouldCommitPlay({
            startX: drag.startX,
            startY: drag.startY,
            releaseX: drag.x,
            releaseY: drag.y,
            playLineY: playLineY(),
            leftHandLayout,
          })
            ? 'Release to play'
            : playGestureDistance(drag.startX, drag.startY, drag.x, drag.y) <=
                HAND_TAP_SLOP_PX
              ? 'Release to play'
              : 'Drag past your stats · pull back to cancel'}
        </div>
      )}
    </div>
  )
}
