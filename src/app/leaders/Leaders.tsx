'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { n, signed } from '@/lib/say';
import { useMe } from '@/ui/me';
import { Empty, Face } from '@/ui/parts';
import { Fans } from '@/ui/Fans';
export function Leaders({ first }: { first: any }) {
  const { me } = useMe(), [by, setBy] = useState<'profit' | 'calls' | 'stands'>('profit'), [days, setDays] = useState(30), [l, set] = useState<any[]>(first.profit); useEffect(() => { if (by === 'stands') set(first.stands); else if (by === 'calls') set(first.calls); else if (days === 30) set(first.profit); else void api('GET', '/leaders/profit?days=' + days).then(set).catch(() => {}); }, [by, days, first]);
  const people = by !== 'stands', front = people ? l.slice(0, 5) : [], order = [3, 1, 0, 2, 4], val = (p: any) => (by === 'calls' ? `${Math.round(p.edge * 1000)}` : signed(p.profit).replace('−', '-'));
  return <><section className="yellow lead5"><div className="wrap"><h1 className="d h2">{people ? 'Leaders' : 'Top stands'}</h1></div><Fans label="The front row, seen from behind" fans={order.map((k) => (front[k] ? { name: front[k].handle, no: k + 1, colour: front[k].colour, card: k === 0 ? '#ffd60a' : '#faf9f4', big: val(front[k]) } : { name: people ? 'You?' : ['Accra', 'Kumasi', 'Tamale', 'Ho', 'Tarkwa'][k], no: k + 1, colour: [0, 7, 1, 4, 5][k], card: '#faf9f4', big: k === 0 ? 'ROW 1' : '?' }))} style={{ maxWidth: 1500, margin: '-2% auto 0' }} crop={0.97} /></section>
    <section className="sec ink" style={{ paddingTop: 26 }}><div className="wrap"><div className="wraprow" style={{ justifyContent: 'space-between', marginBottom: 24 }}><div className="tabs">{([['profit', 'Most won'], ['calls', 'Best forecasts'], ['stands', 'Stands']] as const).map(([k, t]) => <button key={k} aria-pressed={by === k} onClick={() => setBy(k)}>{t}</button>)}</div>{by === 'profit' && <div className="tabs">{[[7, 'Week'], [30, 'Month'], [365, 'Year']].map(([k, t]) => <button key={k} aria-pressed={days === k} onClick={() => setDays(k as number)}>{t}</button>)}</div>}</div>
      <p className="lead" style={{ marginBottom: 20 }}>{by === 'profit' ? 'Cowries won or lost by trading. Welcome gifts and refills don’t count.' : by === 'calls' ? 'People whose forecasts were better than the price, on at least three decided questions.' : 'The average member’s cowries won since they joined, so small and large stands compare fairly.'}</p>
      {l.length ? <ol className="board1">{l.map((p, i) => <li key={p.handle ?? p.slug}><Link href={people ? '/u/' + p.handle : '/stands/' + p.slug} data-me={people && p.handle === me?.handle || undefined}><span className="d rank">{i + 1}</span>{people ? <Face p={p} size={44} /> : <span style={{ width: 44 }} className="d h3">{p.people}</span>}<span className="grow"><b>{p.handle ?? p.name}</b><small>{people ? [p.town, p.school].filter(Boolean).join(', ') || `Row ${p.seat_row}` : `${p.people} ${p.people === 1 ? 'person' : 'people'}`}</small></span><span className="d h3 num">{people ? val(p) : signed(p.average)}</span></Link></li>)}</ol> : <Empty go={by === 'stands' ? 'Start a stand' : 'Find a question'} href={by === 'stands' ? '/stands' : '/questions'}>{by === 'calls' ? 'Nobody has three decided forecasts yet.' : 'Nobody is on this list yet.'}</Empty>}</div></section></>;
}
void n;
