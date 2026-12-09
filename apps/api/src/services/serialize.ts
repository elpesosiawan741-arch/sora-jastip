import { Timestamp, type DocumentSnapshot } from 'firebase-admin/firestore';

/** Converts Firestore Timestamps to ISO strings recursively. */
export function toJson<T = Record<string, unknown>>(value: unknown): T {
  if (value instanceof Timestamp) return value.toDate().toISOString() as T;
  if (Array.isArray(value)) return value.map((v) => toJson(v)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = toJson(v);
    return out as T;
  }
  return value as T;
}

export function docJson<T = Record<string, unknown>>(snap: DocumentSnapshot): T {
  return { id: snap.id, ...toJson<Record<string, unknown>>(snap.data() ?? {}) } as T;
}
