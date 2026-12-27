'use client';
import { useState } from 'react';
import { useLive } from '@/lib/api';
import { left, pct } from '@/lib/say';
import { Flip } from '@/ui/parts';
import { Block, type Ev } from '@/ui/Tile';
import { picOf } from '@/ui/pics';
export function Embed({ first }: { first: Ev }) { const [e, set] = useState(first); useLive((m) => { if (m.t === 'price' && m.d?.s === e.slug) set((x) => ({ ...x, answers: x.answers.map((a) => { const c = m.d.c.find((k: any) => k[0] === a.id); return c ? { ...a, chance: c[1] } : a; }) })); }); const l = [...e.answers].sort((a, b) => b.chance - a.chance), bin = e.kind === 'binary', y = Math.round(e.answers[0].chance), won = e.answers.find((a) => a.result === 'yes'), over = ['settled', 'void'].includes(e.status);
  return <a className="bare embed" href={'/q/' + e.slug} target="_blank" rel="noopener"><Block pic={picOf(e)} chance={over ? undefined : l[0].chance} /><span className="in1"><b className="d h3">{e.short}</b>{over ? <b>{won ? (bin ? 'It was Yes' : won.label) : 'It was No'}</b> : bin ? <span className="tw"><span className="y">Yes <span className="d h3"><Flip v={y} /></span></span><span className="n">No <span className="d h3"><Flip v={100 - y} /></span></span></span> : <span className="ans">{l.slice(0, 3).map((a) => <span key={a.id} className="row b s"><span className="grow">{a.label}</span>{pct(a.chance)}%</span>)}</span>}<span className="row xs b"><span className="grow">{over ? '' : left(e.closes_at)}</span><span className="d" style={{ fontSize: 22 }}>yɛbɛhu</span></span></span></a>; }
