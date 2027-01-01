interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const store = new Map<string, CacheEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();

export async function cached<T>(
  key: string,
  ttlMs: number,
  loader: () => Promise<T>
): Promise<T> {
  const now = Date.now();
  const hit = store.get(key) as CacheEntry<T> | undefined;
  if (hit && hit.expiresAt > now) {
    return hit.value;
  }
  const running = inflight.get(key) as Promise<T> | undefined;
  if (running) return running;

  const p = loader()
    .then((val) => {
      store.set(key, { value: val, expiresAt: Date.now() + ttlMs });
      if (store.size > 500) {
        const t = Date.now();
        for (const [k, v] of store) {
          if (v.expiresAt <= t) store.delete(k);
        }
      }
      return val;
    })
    .finally(() => {
      inflight.delete(key);
    });

  inflight.set(key, p);
  return p;
}
