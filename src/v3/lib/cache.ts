interface CacheEntry<T> {
  value: T
  expiresAt: number
}

const entries = new Map<string, CacheEntry<unknown>>()
const inflight = new Map<string, Promise<unknown>>()

export async function withCache<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>,
  forceUpdate = false,
): Promise<T> {
  const entry = entries.get(key) as CacheEntry<T> | undefined

  if (!forceUpdate && entry && entry.expiresAt > Date.now()) {
    return entry.value
  }

  if (!forceUpdate) {
    const pending = inflight.get(key) as Promise<T> | undefined
    if (pending) return pending
  }

  const loading = (async () => {
    try {
      const value = await loader()
      entries.set(key, { value, expiresAt: Date.now() + ttlMs })
      return value
    } catch (error) {
      if (entry) return entry.value
      throw error
    }
  })()

  if (!forceUpdate) {
    inflight.set(key, loading)
    void loading.then(
      () => {
        if (inflight.get(key) === loading) inflight.delete(key)
      },
      () => {
        if (inflight.get(key) === loading) inflight.delete(key)
      },
    )
  }

  return loading
}
