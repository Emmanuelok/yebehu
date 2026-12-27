'use client';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
export class ApiError extends Error { code: string; constructor(code: string, m: string) { super(m); this.code = code; } }
export async function api<T = any>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData; let r: Response;
  try { r = await fetch('/api/v1' + path, { method, headers: form || body === undefined ? undefined : { 'content-type': 'application/json' }, body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body) }); } catch { throw new ApiError('offline', 'You seem to be offline. Nothing was sent.'); }
  const j = await r.json().catch(() => null); if (!r.ok) throw new ApiError(j?.error?.code ?? 'oops', j?.error?.message ?? 'Something went wrong. Try again.'); return j as T;
}
// one open line to the server, shared by everything on the page
type Fn = (m: any) => void; const subs = new Set<Fn>(); let es: EventSource | null = null, idle: ReturnType<typeof setTimeout> | undefined, up = false; const flips = new Set<() => void>();
function open() { if (es || typeof EventSource === 'undefined') return; es = new EventSource('/api/live'); es.onopen = () => { up = true; flips.forEach((f) => f()); }; es.onerror = () => { up = false; flips.forEach((f) => f()); }; es.onmessage = (e) => { const m = JSON.parse(e.data); subs.forEach((f) => f(m)); }; }
export function onLive(f: Fn): () => void { clearTimeout(idle); subs.add(f); open(); return () => { subs.delete(f); if (!subs.size) idle = setTimeout(() => { es?.close(); es = null; up = false; }, 5000); }; }
export function useLive(f: Fn, on = true) { const r = useRef(f); r.current = f; useEffect(() => (on ? onLive((m) => r.current(m)) : undefined), [on]); }
export const useOnline = () => useSyncExternalStore((f) => { flips.add(f); return () => { flips.delete(f); }; }, () => up, () => false);
// read something, and read it again when told to
export function useGet<T = any>(path: string | null, first?: T): { data: T | undefined; error: ApiError | null; again: () => void } {
  const [data, set] = useState<T | undefined>(first), [error, fail] = useState<ApiError | null>(null), [n, bump] = useState(0), skip = useRef(first !== undefined);
  useEffect(() => { if (!path) return; if (skip.current) { skip.current = false; return; } let on = true; api<T>('GET', path).then((d) => { if (on) { set(d); fail(null); } }, (e) => on && fail(e)); return () => { on = false; }; }, [path, n]); return { data, error, again: () => bump((x) => x + 1) };
}
