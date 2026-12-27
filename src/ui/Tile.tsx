'use client';
import Link from 'next/link';
import { memo, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { left, lead, n, pct } from '@/lib/say';
import { useMe } from './me';
import { Flip, Icon, Mv } from './parts';
import { picOf, picture, PH, PW } from './pics';
import { C, letters, Stand } from './stand';
// a block of 48 by 22 people holding up one picture; it turns to the odds when you point at it
export const Block = memo(function Block({ pic, chance, label, big }: { pic: string; chance?: number; label?: string; big?: boolean }) {
  const cv = useRef<HTMLCanvasElement>(null), st = useRef<Stand | null>(null), [odds, turn] = useState(false), cur = useRef(odds); cur.current = odds;
  const paint = (o?: { now?: boolean }) => { const s = st.current; if (!s?.p) return; const P = picture(pic), v = s.view;
    if (cur.current && chance != null) { const L = letters(Math.round(chance) + '%', v.W, v.H, { size: 0.74, x: 0.5, y: 0.48 }); s.show((x, _y, c, r) => (L[r * v.W + c] ? C.ink : x < chance / 100 ? C.yes : C.no), { speed: 16, jitter: 60 }); }
    else s.show((_x, _y, c, r) => { const C0 = c + v.c0, R0 = PH - 1 - (v.r1 - r); return R0 < 0 ? P[C0] : P[R0 * PW + C0]; }, { speed: 14, jitter: 90, now: o?.now }); };
  useEffect(() => { const c = cv.current!; let on = true; const io = new IntersectionObserver((e) => { if (!e[0].isIntersecting || st.current) return; const s = (st.current = new Stand(c)); void s.fit('block', { anchor: 0.8, zoom: 1.03 }).then(() => on && paint()).catch(() => {}); }, { rootMargin: '240px' }); io.observe(c); const ro = new ResizeObserver(() => { const s = st.current; if (s?.p) void s.fit('block', { anchor: 0.8, zoom: 1.03 }).then((d) => d && paint({ now: true })); }); ro.observe(c); return () => { on = false; io.disconnect(); ro.disconnect(); st.current?.stop(); st.current = null; }; }, []); // eslint-disable-line
  useEffect(() => { paint(); }, [pic, odds, odds ? chance : 0]); // eslint-disable-line
  const can = chance != null; return <canvas ref={cv} role="img" aria-label={label ?? ''} onPointerEnter={can ? (e) => e.pointerType === 'mouse' && turn(true) : undefined} onPointerLeave={can ? () => turn(false) : undefined} data-big={big} />;
});
export type Ev = { id: number; slug: string; title: string; short: string; word: string | null; kind: string; category: string; tags: string[]; status: string; closes_at: string; resolve_by: string; volume: number; traders: number; comments: number; featured: number; answers: { id: number; label: string; chance: number; was: number; volume: number; result: string | null }[] };
export function Star({ e, on: first }: { e: { id: number; short: string }; on?: boolean }) { const { enter, say, oops } = useMe(), [on, set] = useState(!!first); useEffect(() => set(!!first), [first]); return <button className="star" aria-pressed={on} aria-label={on ? `Stop watching ${e.short}` : `Watch ${e.short}`} onClick={async (x) => { x.preventDefault(); if (!(await enter())) return; set(!on); api('POST', '/watch', { event: e.id, on: !on }).then(() => !on && say('Watching.', 'We’ll tell you before it closes and when it’s decided.')).catch((r) => { set(on); oops(r); }); }}><span style={{ width: 20 }}><Icon n="star" /></span></button>; }
export function Tile({ e, watching }: { e: Ev; watching?: boolean }) {
  const top = lead(e), bin = e.kind === 'binary', ranked = bin ? [] : [...e.answers].sort((a, b) => b.chance - a.chance).filter((a, i) => i === 0 || !/^any(one)?\b/i.test(a.label)).slice(0, 2), over = !['open', 'paused'].includes(e.status), href = '/q/' + e.slug, y = Math.round(top.chance), win = e.answers.find((a) => a.result === 'yes');
  return <article className="tile"><Star e={e} on={watching} /><Link href={href} className="pic" tabIndex={-1} aria-hidden="true"><Block pic={picOf(e)} chance={over ? undefined : top.chance} /></Link>
    <div className="in1"><div className="meta dim"><span>{e.category}</span><span>{over ? (e.status === 'settled' ? 'Decided' : e.status === 'void' ? 'Cancelled' : 'Waiting for the result') : left(e.closes_at)}</span>{!over && <Mv now={top.chance} was={top.was} />}</div><h3 className="d"><Link href={href}>{e.short}</Link></h3>
      <div style={{ marginTop: 'auto' }}>{over ? <p className="b">{win ? (bin ? 'It was Yes' : win.label) : e.status === 'settled' ? 'It was No' : e.status === 'void' ? 'Everyone got their cowries back' : ''}</p> : bin ? <div className="two"><Link className="y" href={href + '?buy=yes'}>Yes <span className="d"><Flip v={y} /></span></Link><Link className="n" href={href + '?buy=no'}>No <span className="d"><Flip v={100 - y} /></span></Link></div> : <Link href={href} className="ans">{ranked.map((a) => <div key={a.id}><i style={{ width: a.chance + '%' }} /><span>{a.label}</span><span>{pct(a.chance)}%</span></div>)}</Link>}</div>
      {e.volume > 0 && <p className="xs dim">{n(e.volume)} cowries traded</p>}</div></article>;
}
