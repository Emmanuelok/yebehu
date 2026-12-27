'use client';
import { useEffect, useImperativeHandle, useRef, type CSSProperties, type ReactNode, type Ref } from 'react';
import { C, letters, pixels, Stand, type Fit, type Pic, type View } from './stand';
export type Make = (v: View, s: Stand) => Pic;
export type CrowdRef = { stand: () => Stand | null; redraw: (o?: { from?: [number, number] | null; speed?: number }) => void };
type P = { wide: string; tall?: string; make: Make; deps: unknown[]; fit?: Fit | ((b: DOMRect, tall: boolean) => Fit); intro?: boolean; wave?: number; seat?: [number, number] | null; onSeat?: (c: number, r: number, i: number) => void; onOver?: (c: number, r: number, x: number, y: number) => void; onOut?: () => void; after?: (s: Stand) => void; className?: string; style?: CSSProperties; label: string; children?: ReactNode; ref?: Ref<CrowdRef>; poke?: boolean };
// one picture made by a crowd; it redraws when `deps` change and re-fits when its box does
export function Crowd({ wide, tall, make, deps, fit, intro, wave, seat, onSeat, onOver, onOut, after, className = '', style, label, children, ref, poke = true }: P) {
  const cv = useRef<HTMLCanvasElement>(null), st = useRef<Stand | null>(null), mk = useRef(make), aft = useRef(after), ready = useRef(false), lead = useRef(!!intro); mk.current = make; aft.current = after;
  const draw = (o?: Parameters<Stand['show']>[1]) => { const s = st.current; if (!s?.p || lead.current) return; s.show(mk.current(s.view, s), o); aft.current?.(s); };
  useImperativeHandle(ref, () => ({ stand: () => st.current, redraw: (o) => draw(o) }));
  useEffect(() => { const c = cv.current!, s = (st.current = new Stand(c)); let on = true, first = true, seen = true, iv: ReturnType<typeof setInterval> | undefined, t: ReturnType<typeof setTimeout> | undefined;
    const size = async () => { const b = c.getBoundingClientRect(); if (!b.width || !b.height) return; const t0 = !!tall && b.width < b.height * 0.95; const did = await s.fit(t0 ? tall! : wide, typeof fit === 'function' ? fit(b, t0) : fit); if (!on || !did) return; ready.current = true;
      if (first && lead.current) { first = false; const v = s.view, T = v.H > v.W, L = (T && pixels('YƐBƐHU', v.W, v.H, { y: 0.3 })) || letters('YƐBƐHU', v.W, v.H, { size: T ? 0.4 : 0.62, y: T ? 0.3 : 0.42 }); s.show((_x, _y, q, r) => (L[r * v.W + q] ? C.yes : C.blue), { speed: 30 }); t = setTimeout(() => { lead.current = false; draw(); }, 2500); } else draw(); };
    void document.fonts.load('900 40px "Yebehu Stand"').then(size).catch(size); const ro = new ResizeObserver(() => void size().catch(() => {})); ro.observe(c); const io = new IntersectionObserver((e) => { seen = e[0].isIntersecting; }); io.observe(c); if (wave) iv = setInterval(() => { if (seen && !document.hidden) s.wave(); }, wave);
    return () => { on = false; clearTimeout(t); clearInterval(iv); ro.disconnect(); io.disconnect(); s.stop(); }; }, [wide, tall]); // eslint-disable-line
  useEffect(() => { if (ready.current) { lead.current = false; draw(); } }, deps); // eslint-disable-line
  useEffect(() => { if (seat) st.current?.mark(...seat); }, [seat?.[0], seat?.[1]]); // eslint-disable-line
  const lp = useRef(0);
  return <div className={'crowd ' + className} style={style}><canvas ref={cv} role="img" aria-label={label} onClick={(e) => { const s = st.current; if (!s) return; if (poke) { const q = s.poke(e.clientX, e.clientY); if (q) onSeat?.(q.c, q.r, q.i); } else { const i = s.near(e.clientX, e.clientY); if (i >= 0) onSeat?.(s.p!.c[i], s.p!.r[i], i); } }} onPointerMove={(e) => { const s = st.current; if (!s) return; if (onOver) { const i = s.near(e.clientX, e.clientY); if (i >= 0) { const b = cv.current!.getBoundingClientRect(); onOver(s.p!.c[i], s.p!.r[i], e.clientX - b.left, e.clientY - b.top); } } else if (poke && e.pointerType === 'mouse') { const n = performance.now(); if (n - lp.current > 260) { lp.current = n; s.poke(e.clientX, e.clientY); } } }} onPointerLeave={onOut} />{children}</div>;
}
