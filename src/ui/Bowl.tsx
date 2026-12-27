'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CATS, catColour } from './pics';
import { low, Stand } from './stand';
// The whole ground from above: one block of people for each subject.
const WIDE = ['Money', 'Schools', 'Energy', 'Politics', 'Travel', 'Weather', 'Food & farming', 'Business', 'Tech', 'Culture', 'Football', 'Music & film', 'Sport', 'Africa', 'World'];
const TALL = ['Weather', 'Tech', 'Culture', 'Football', 'Music & film', 'Money', 'Schools', 'Energy', 'Politics', 'Travel', 'Food & farming', 'Sport', 'Business', 'Africa', 'World'];
export function Bowl({ counts, pick, onPick, hidden }: { counts: Record<string, number>; pick?: string | null; onPick?: (c: string | null) => void; hidden?: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null), st = useRef<Stand | null>(null), [spots, set] = useState<{ c: string; x: number; y: number }[]>([]), [over, setOver] = useState<string | null>(null), names = useRef(WIDE), router = useRouter(), [flat, setFlat] = useState(false), hot = over ?? pick ?? null;
  const go = (c: string) => (onPick ? onPick(pick === c ? null : c) : router.push('/questions?category=' + encodeURIComponent(c)));
  useEffect(() => { if (low()) { setFlat(true); return; } const c = cv.current!, s = (st.current = new Stand(c)); let on = true;
    const fit = async () => { const b = c.getBoundingClientRect(); if (!b.width) return; const tall = b.width < 640; names.current = tall ? TALL : WIDE; if (!(await s.fit(tall ? 'bowl-tall' : 'bowl-wide', { contain: true, zoom: tall ? 1.02 : 1.04 })) || !on) return; const p = s.p!; s.each((i, r, q) => { const k = catColour[names.current[r >> 4]]; return k; }, (i) => (p.r[i] >> 4) * 60 + Math.random() * 260);
      const sum = new Map<number, [number, number, number]>(); for (let i = 0; i < p.n; i++) { const [x, y] = s.spot(i), k = p.r[i] >> 4, a = sum.get(k) ?? [0, 0, 0]; a[0] += x; a[1] += y; a[2]++; sum.set(k, a); } set([...sum].map(([k, a]) => ({ c: names.current[k], x: a[0] / a[2], y: a[1] / a[2] }))); };
    void fit().catch(() => setFlat(true)); const ro = new ResizeObserver(() => void fit().catch(() => {})); ro.observe(c); return () => { on = false; ro.disconnect(); s.stop(); }; }, []);
  useEffect(() => { const s = st.current; if (!s?.p) return; const k = hot ? names.current.indexOf(hot) : -1; s.dim = k < 0 ? null : (i) => s.p!.r[i] >> 4 !== k; if (k >= 0 && !s.still) { const p = s.p; let c = 0; for (let i = 0; i < p.n; i++) if (p.r[i] >> 4 === k && Math.random() < 0.05 && c++ < 4) s.ripples.push([p.c[i], p.r[i], performance.now() + c * 70]); } s.wake(); }, [hot]);
  if (flat) return <div className="wraprow">{CATS.map((c) => <button key={c} className={'btn small ' + (pick === c ? '' : 'white')} aria-pressed={pick === c} onClick={() => go(c)}>{c} {counts[c] ?? 0}</button>)}</div>;
  return <div className="bowl" hidden={hidden}><canvas ref={cv} aria-hidden="true" style={{ cursor: hot ? 'pointer' : 'default' }} onPointerMove={(e) => { const s = st.current; if (e.pointerType !== 'mouse' || !s?.p) return; const i = s.near(e.clientX, e.clientY); setOver(i < 0 ? null : names.current[s.p.r[i] >> 4]); }} onPointerLeave={() => setOver(null)} onClick={(e) => { const s = st.current; const i = s ? s.near(e.clientX, e.clientY) : -1; if (i >= 0) go(names.current[s!.p!.r[i] >> 4]); }} />
    {spots.map((p) => <button key={p.c} className="spot" aria-pressed={pick === p.c} data-hot={hot === p.c || undefined} style={{ left: p.x, top: p.y }} onPointerEnter={(e) => e.pointerType === 'mouse' && setOver(p.c)} onClick={() => go(p.c)}>{p.c}<b>{counts[p.c] ?? 0}</b></button>)}</div>;
}
