'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { n } from '@/lib/say';
import { Crowd, type Make } from './Crowd';
import { C, letters, pixels } from './stand';
// The view from your own seat: heads in front of you, the pitch, and the far stand spelling something out.
export const spell = (text: string, on: number = C.yes, off: number = C.blue): Make => (v) => { const t = v.H > v.W * 0.6, L = (v.W < 70 && pixels(text, v.W, v.H, { y: 0.5, rise: 1.7 })) || letters(text, v.W, v.H, { size: t ? 0.6 : 0.8, y: 0.5, max: 0.9 }); return (_x, _y, c, r) => (L[r * v.W + c] ? on : off); };
export function SeatView({ worth, words, row = 20, children, make, deps = [], className = '' }: { worth?: number; words?: string; row?: number; col?: number | null; children?: ReactNode; make?: Make; deps?: unknown[]; className?: string }) {
  const r = useRef<HTMLDivElement>(null), t = words ?? n(worth ?? 0); // the further forward your seat is, the closer the far side looks
  const near = 1 + (1 - Math.min(47, Math.max(1, row)) / 47) * 0.28;
  useEffect(() => { const el = r.current!; let raf = 0; const f = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { const b = el.getBoundingClientRect(), k = Math.max(-1, Math.min(1, (b.top + b.height / 2 - innerHeight / 2) / innerHeight)); el.style.setProperty('--lift', (k * 46).toFixed(1) + 'px'); }); }; f(); addEventListener('scroll', f, { passive: true }); return () => { removeEventListener('scroll', f); cancelAnimationFrame(raf); }; }, []);
  return <section ref={r} className={'seatview ' + className}><Crowd wide="view-wide" tall="view-tall" fit={(b, tall) => ({ anchor: tall ? 0.1 : 0.12, zoom: near })} make={make ?? spell(t)} deps={[t, ...deps]} wave={11000} className="fill" label={`The far stand spells ${t}`} /><picture className="heads" aria-hidden="true"><source media="(max-width:760px)" srcSet="/stand/heads-tall.webp" /><img src="/stand/heads-wide.webp" alt="" loading="lazy" /></picture>{children}</section>;
}
