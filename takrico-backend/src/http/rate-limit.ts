interface Options {
  limit: number
  windowMs: number
  maxEntries?: number
  now?: () => number
}

export function createRateLimiter({ limit, windowMs, maxEntries = 10_000, now = Date.now }: Options) {
  const entries = new Map<string, { count: number; expiresAt: number }>()
  let sweepAt = 0

  return {
    take(key: string): boolean {
      const time = now()
      if (time >= sweepAt) {
        for (const [key, entry] of entries) {
          if (entry.expiresAt <= time) entries.delete(key)
        }
        sweepAt = time + Math.min(windowMs, 60_000)
      }

      const entry = entries.get(key)
      if (entry && entry.expiresAt > time) {
        if (entry.count >= limit) return false
        entry.count++
        return true
      }
      if (!entry && entries.size >= maxEntries) return false
      entries.set(key, { count: 1, expiresAt: time + windowMs })
      return true
    },
    reset(key: string) { entries.delete(key) },
  }
}
