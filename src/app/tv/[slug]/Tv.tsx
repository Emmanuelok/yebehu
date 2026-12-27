'use client';
import { useEffect, useMemo, useState } from 'react';
import { left, lead, n, pct } from '@/lib/say';
import { Flip } from '@/ui/parts';
import { QStand, type View4 } from '@/ui/QStand';
import { Qr } from '@/app/settings/Settings';
import { cheer } from '@/ui/noise';
import { useEvents } from '../../Home';
// For a bar, a class or a watch party: the stand fills the screen and changes by itself.
export function Tv({ first, base }: { first: any[]; base: string }) {
  const [list] = useEvents(first), [k, setK] = useState(0), views: View4[] = useMemo(() => ['odds', 'card', 'price'], []), one = list.length === 1, e: any = list[(one ? 0 : Math.floor(k / 2)) % list.length], view: View4 = one ? views[k % 3] : k % 2 ? (e.kind === 'binary' ? 'card' : 'race') : 'odds', m = lead(e) as any, rest = [...e.answers].sort((a: any, b: any) => b.chance - a.chance).slice(0, 4), [snd, setSnd] = useState(false);
  useEffect(() => { const t = setInterval(() => setK((x) => x + 1), 9000); return () => clearInterval(t); }, []); useEffect(() => { if (snd && !(k % 2)) cheer(); }, [k, snd]); useEffect(() => { let w: any; const go = () => (navigator as any).wakeLock?.request('screen').then((x: any) => { w = x; }).catch(() => {}); void go(); const v = () => { if (!document.hidden) void go(); }; document.addEventListener('visibilitychange', v); return () => { document.removeEventListener('visibilitychange', v); void w?.release?.(); }; }, []);
  return <section className="bare tv"><QStand e={e} view={view} className="fill" wave={7000} fit={() => ({ anchor: 0.35 })} /><button className="tvfull" onClick={() => { if (document.fullscreenElement) void document.exitFullscreen(); else void document.documentElement.requestFullscreen(); if (!snd) { setSnd(true); cheer(true); } }}>Full screen and sound</button>
    <div className="tvband"><div className="grow"><p className="d">{e.short}</p><p className="b">{left(e.closes_at)}{e.volume > 0 && `, ${n(e.volume)} cowries traded`}</p></div>{e.kind === 'binary' ? <div className="tvodds"><span className="y">Yes<b className="d"><Flip v={Math.round(m.chance)} /></b></span><span className="n">No<b className="d"><Flip v={100 - Math.round(m.chance)} /></b></span></div> : <div className="tvrace">{rest.map((a: any) => <span key={a.id}><b>{a.label}</b><b className="d"><Flip v={pct(a.chance) + '%'} /></b></span>)}</div>}<div className="tvjoin"><Qr text={`${base}/q/${e.slug}`} size={150} /><b>Join in</b></div></div></section>;
}
