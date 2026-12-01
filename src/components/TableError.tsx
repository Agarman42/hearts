import type { TableErrorModel } from '../tableError'
import './FriendsLobby.css'

interface Props {
  title: string
  model: TableErrorModel
  onPrimary?: () => void
  onHome: () => void
}

/** One sentence and a way home. No seats and no share buttons. */
export function TableError({ title, model, onPrimary, onHome }: Props) {
  const goldHome = !model.primaryLabel
  return (
    <div className="friends-lobby" data-table-error>
      <main className="friends-lobby__stage friends-lobby__dead">
        <p className="friends-lobby__kicker">Friends table</p>
        <h1 className="friends-lobby__title">{title}</h1>
        <p className="friends-lobby__error" role="alert">
          {model.message}
        </p>
        {model.primaryLabel && onPrimary && (
          <button type="button" className="btn btn--primary btn--lg" onClick={onPrimary}>
            {model.primaryLabel}
          </button>
        )}
        <button
          type="button"
          className={goldHome ? 'btn btn--primary btn--lg' : 'btn btn--ghost friends-lobby__dead-btn'}
          onClick={onHome}
        >
          Back home
        </button>
      </main>
    </div>
  )
}
