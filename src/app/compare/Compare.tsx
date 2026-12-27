'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, useGet } from '@/lib/api';
import { lead, left, n, pct } from '@/lib/say';
import { Chart, LINES } from '@/ui/Chart';
import { Block, type Ev } from '@/ui/Tile';
import { picOf } from '@/ui/pics';
import { useEvents } from '../Home';
export function Compare({ first }: { first: Ev[] }) {
  const [list, set] = useEvents(first), [q, setQ] = useState(''), [late, wait] = useState(''), [span, setSpan] = useState('all'), { data } = useGet<Ev[]>(late.length > 1 ? '/questions?limit=6&q=' + encodeURIComponent(late) : list.length < 4 ? '/questions?limit=6' : null); useEffect(() => { const t = setTimeout(() => wait(q.trim()), 200); return () => clearTimeout(t); }, [q]); useEffect(() => { history.replaceState(null, '', '/compare' + (list.length ? '?q=' + list.map((e) => e.slug).join(',') : '')); }, [list]);
  const add = (e: Ev) => { if (list.length < 4 && !list.some((x) => x.id === e.id)) void api<Ev>('GET', '/questions/' + e.slug).then((x) => set([...list, x])); setQ(''); };
  return <><section className="sky"><div className="wrap" style={{ padding: '40px var(--pad) 34px' }}><h1 className="d h2">Compare questions</h1><p className="lead" style={{ marginTop: 10 }}>You can put up to four questions on one chart.</p></div></section><section className="sec paper" style={{ paddingTop: 30 }}><div className="wrap gap" style={{ gap: 26 }}>
    {list.length > 0 && <div><div className="tabs" style={{ marginBottom: 14 }}>{[['1d', 'Day'], ['1w', 'Week'], ['1m', 'Month'], ['all', 'All']].map(([k, t]) => <button key={k} aria-pressed={span === k} onClick={() => setSpan(k)}>{t}</button>)}</div><Chart height={420} span={span} lines={list.map((e) => { const t = lead(e); return { id: t.id, slug: e.slug, label: e.kind === 'binary' ? e.short : `${t.label}, ${e.short}`, chance: t.chance }; })} /></div>}
    <div className="grid">{list.map((e, i) => { const t = lead(e); return <div key={e.id} className="tile" style={{ boxShadow: `inset 0 -8px 0 ${LINES[i]}` }}><button className="star" aria-label="Remove it" onClick={() => set(list.filter((x) => x.id !== e.id))} style={{ fontSize: 26 }}>×</button><Link href={'/q/' + e.slug} className="pic"><Block pic={picOf(e)} chance={t.chance} /></Link><div className="in1" style={{ background: '#fff', paddingBottom: 22 }}><h3 className="d">{e.short}</h3><p className="d" style={{ fontSize: 54 }}>{pct(t.chance)}%</p><p className="s">{e.kind === 'binary' ? '' : t.label + '. '}{n(e.volume)} traded, {left(e.closes_at)}</p></div></div>; })}</div>
    {list.length < 4 && <div style={{ maxWidth: 620 }}><label className="field"><span className="d h3">Add a question</span><input value={q} onChange={(e) => setQ(e.target.value)} type="search" placeholder="Search" /></label><div className="list">{data?.filter((e) => !list.some((x) => x.id === e.id)).map((e) => <button key={e.id} className="row" style={{ width: '100%' }} onClick={() => add(e)}><span className="grow b">{e.short}</span><span className="btn small">Add</span></button>)}</div></div>}</div></section></>;
}
