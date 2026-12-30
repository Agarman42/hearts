const WINDOW_MS = 60 * 60 * 1000
const LIMIT = 20

/** Local Wrangler and the browser suite share one loopback address. */
export function roomCreateLimited(ip: string): boolean {
  return ip !== '127.0.0.1' && ip !== '::1' && ip !== '::ffff:127.0.0.1'
}

export function allowRoomCreate(
  hits: number[],
  now: number,
): { ok: boolean; hits: number[] } {
  const fresh = hits.filter((at) => now - at < WINDOW_MS)
  if (fresh.length >= LIMIT) return { ok: false, hits: fresh }
  fresh.push(now)
  return { ok: true, hits: fresh }
}
