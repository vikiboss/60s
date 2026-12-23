interface CacheEntry<T> {
  value: T
  expiresAt: number
}

const entries = new Map<string, CacheEntry<unknown>>()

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

  try {
    const value = await loader()
    entries.set(key, { value, expiresAt: Date.now() + ttlMs })
    return value
  } catch (error) {
    if (entry) return entry.value
    throw error
  }
}
