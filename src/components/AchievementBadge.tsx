import type { AchievementTier } from '../achievements'

const METAL: Record<AchievementTier, [string, string]> = {
  bronze: ['#f3d2b0', '#9a5b24'],
  silver: ['#f8fafc', '#64748b'],
  gold: ['#fde68a', '#b45309'],
  platinum: ['#e0e7ff', '#4338ca'],
}

interface Props {
  tier: AchievementTier
  seed: string
}

/** Flat medal. The mark changes with the id so each badge is distinct. */
export function AchievementBadge({ tier, seed }: Props) {
  const [light, deep] = METAL[tier]
  const n = [...seed].reduce((sum, ch) => sum + ch.charCodeAt(0), 0)
  const mark = n % 4
  return (
    <svg className="ach-badge" viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="15" fill={deep} />
      <circle cx="16" cy="16" r="12" fill={light} />
      <circle cx="16" cy="16" r="10.5" fill="none" stroke={deep} strokeWidth="1" />
      {mark === 0 && (
        <path d="M16 7.5 18.2 13h5.8l-4.7 3.4 1.8 5.6L16 18.6 10.9 22l1.8-5.6L8 13h5.8Z" fill={deep} />
      )}
      {mark === 1 && <circle cx="16" cy="16" r="4.2" fill={deep} />}
      {mark === 2 && <path d="M16 8 22 16 16 24 10 16Z" fill={deep} />}
      {mark === 3 && <path d="M10 18.5 16 8l6 10.5-6 3.2Z" fill={deep} />}
    </svg>
  )
}
