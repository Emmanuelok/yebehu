'use client';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError, useLive } from '@/lib/api';
import { auth } from '@/lib/auth';
import { cheer, drum, groan, hear } from './noise';

export type Me = { handle: string; name: string; colour: number; avatar: string | null; guest: boolean; seat_row: number; seat_col: number; settings: any; role: string | null; free: number; worth: number; unread: number } | null;
type Toast = { id: number; text: string; more?: string; href?: string; bad?: boolean };
type Ctx = { me: Me; ai: boolean; push: string; reload: () => Promise<void>; say: (text: string, more?: string, o?: { href?: string; bad?: boolean }) => void; oops: (e: unknown) => void; enter: () => Promise<boolean>; set: (m: Partial<NonNullable<Me>>) => void };
const X = createContext<Ctx>(null!); export const useMe = () => useContext(X);
export function Provider({ first, ai, push, children }: { first: Me; ai: boolean; push: string; children: ReactNode }) {
  const [me, setMe] = useState<Me>(first), [toasts, setT] = useState<Toast[]>([]), n = useRef(0), router = useRouter(), who = useRef(me); who.current = me; useEffect(() => setMe(first), [first]); useEffect(() => hear(!!me?.settings?.sound), [me?.settings?.sound]);
  const say = useCallback((text: string, more?: string, o: { href?: string; bad?: boolean } = {}) => { const id = ++n.current; setT((t) => [...t.slice(-2), { id, text, more, ...o }]); setTimeout(() => setT((t) => t.filter((x) => x.id !== id)), o.bad ? 6500 : 5200); }, []);
  const oops = useCallback((e: unknown) => say(e instanceof ApiError || e instanceof Error ? e.message : 'Something went wrong. Try again.', undefined, { bad: true }), [say]);
  const reload = useCallback(async () => { try { setMe(await api('GET', '/hello')); } catch { /* the page keeps what it has */ } }, []);
  // anyone can play straight away; an account keeps it
  const enter = useCallback(async () => { if (who.current) return true; const r = await auth.signIn.anonymous(); if (r.error) { say('Could not open a guest seat. Try again.', undefined, { bad: true }); return false; } await reload(); router.refresh(); say('You have a guest account with 2,000 cowries.', 'Open an account to keep them and get 10,000.', { href: '/in?new=1' }); return true; }, [reload, router, say]);
  useLive((m) => { if (m.t === 'note' && m.d) { setMe((x) => x && { ...x, unread: x.unread + 1 }); say(m.d.title, m.d.body, { href: m.d.href }); if (m.d.kind === 'alert' || m.d.kind === 'duel') drum(); else if (m.d.kind === 'result' || m.d.kind === 'combo') (/lost|missed|didn/i.test(m.d.title) ? groan : cheer)(); void reload(); } }, !!me);
  const v = useMemo<Ctx>(() => ({ me, ai, push, reload, say, oops, enter, set: (m) => setMe((x) => x && { ...x, ...m }) }), [me, ai, push, reload, say, oops, enter]);
  return <X.Provider value={v}>{children}<div className="toasts" role="status" aria-live="polite">{toasts.map((t) => (t.href ? <a key={t.id} className={'toast' + (t.bad ? ' bad' : '')} href={t.href}>{t.text}{t.more && <small>{t.more}</small>}</a> : <div key={t.id} className={'toast' + (t.bad ? ' bad' : '')}>{t.text}{t.more && <small>{t.more}</small>}</div>))}</div></X.Provider>;
}
