import { useEffect, useRef } from 'react'
import type { Seat } from '../core/types'
import type { Achievement } from '../achievements'
import type { ProjectedState } from '../multiplayer/protocol'
import { observeOnlineCareer, type OnlineCareerNote } from '../onlineCareer'

export function useOnlineCareer(opts: {
  room: string | null
  view: ProjectedState | null
  mySeat: Seat | null
  onUnlocks?: (items: Achievement[]) => void
  onNote?: (note: OnlineCareerNote | null) => void
}): void {
  const unlocksRef = useRef(opts.onUnlocks)
  const noteRef = useRef(opts.onNote)
  unlocksRef.current = opts.onUnlocks
  noteRef.current = opts.onNote

  useEffect(() => {
    if (!opts.room || !opts.view || opts.mySeat == null) return
    const result = observeOnlineCareer({
      room: opts.room,
      view: opts.view,
      mySeat: opts.mySeat,
    })
    if (result.unlocks.length) unlocksRef.current?.(result.unlocks)
    noteRef.current?.(result.note)
  }, [opts.room, opts.view, opts.mySeat])
}
