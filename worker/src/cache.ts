export interface CacheOptions {
  ttlSeconds: number
}

export async function cacheGetJson<T>(
  kv: KVNamespace | undefined,
  key: string,
): Promise<T | null> {
  if (!kv) return null
  const value = await kv.get(key, 'text')
  if (!value) return null
  try {
    return JSON.parse(value) as T
  } catch {
    return null
  }
}

export async function cachePutJson(
  kv: KVNamespace | undefined,
  key: string,
  value: unknown,
  options: CacheOptions,
): Promise<void> {
  if (!kv) return
  await kv.put(key, JSON.stringify(value), { expirationTtl: options.ttlSeconds })
}

export function cacheKey(parts: Array<string | number | undefined>): string {
  return ['ml', ...parts.map((p) => String(p ?? '').trim().toLowerCase())].join(':')
}
