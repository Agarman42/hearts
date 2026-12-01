import { rematchWait } from '../matchEnd'

interface Props {
  canRematch: boolean
  hostName?: string
  hostAway?: boolean
  onRematch: () => void
  onLeave: () => void
  buttonClass?: string
}

/** Host starts the next match. Everyone else is told who they are waiting on. */
export function HostRematch({
  canRematch,
  hostName = 'the host',
  hostAway = false,
  onRematch,
  onLeave,
  buttonClass = 'btn btn--primary',
}: Props) {
  const leaveClass = hostAway && !canRematch ? 'btn btn--primary' : 'btn btn--ghost'
  return (
    <>
      {canRematch ? (
        <button type="button" className={buttonClass} onClick={onRematch}>
          Rematch
        </button>
      ) : (
        <p className="overlay__wait" role="status">
          {rematchWait(hostName, hostAway)}
        </p>
      )}
      <button type="button" className={leaveClass} onClick={onLeave}>
        Leave
      </button>
    </>
  )
}

export function DailyShareNote({ show }: { show: boolean }) {
  if (!show) return null
  return <p className="overlay__share-note">Score and streak only.</p>
}
