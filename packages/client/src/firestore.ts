import { useEffect, useState } from 'react';
import { onSnapshot, type DocumentReference, type Query, Timestamp } from 'firebase/firestore';
import { errorMessage } from './api';

/** Converts Firestore Timestamps to ISO strings, recursively, so components deal with plain data. */
export function plain<T>(value: unknown): T {
  if (value instanceof Timestamp) return value.toDate().toISOString() as T;
  if (Array.isArray(value)) return value.map((v) => plain(v)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = plain(v);
    return out as T;
  }
  return value as T;
}

export interface LiveResult<T> {
  data: T;
  loading: boolean;
  error: string | null;
}

/** Live document. Pass null to skip. */
export function useDocument<T>(ref: DocumentReference | null, deps: unknown[]): LiveResult<(T & { id: string }) | null> {
  const [state, setState] = useState<LiveResult<(T & { id: string }) | null>>({ data: null, loading: true, error: null });
  useEffect(() => {
    if (!ref) {
      setState({ data: null, loading: false, error: null });
      return;
    }
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      ref,
      (snap) => setState({ data: snap.exists() ? { id: snap.id, ...plain<T>(snap.data()) } : null, loading: false, error: null }),
      (e) => setState({ data: null, loading: false, error: errorMessage(e) }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}

/** Live query. Pass null to skip. */
export function useCollection<T>(q: Query | null, deps: unknown[]): LiveResult<(T & { id: string })[]> {
  const [state, setState] = useState<LiveResult<(T & { id: string })[]>>({ data: [], loading: true, error: null });
  useEffect(() => {
    if (!q) {
      setState({ data: [], loading: false, error: null });
      return;
    }
    setState((s) => ({ ...s, loading: true }));
    return onSnapshot(
      q,
      (snap) => setState({ data: snap.docs.map((d) => ({ id: d.id, ...plain<T>(d.data()) })), loading: false, error: null }),
      (e) => setState({ data: [], loading: false, error: errorMessage(e) }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return state;
}
