'use client';
import Link from 'next/link';
import { useEffect } from 'react';
import { api, useGet, useLive } from '@/lib/api';
import { ago } from '@/lib/say';
import { useMe } from '@/ui/me';
import { Empty } from '@/ui/parts';
const COL: Record<string, string> = { fill: 'sky', result: 'yellow', proposed: 'orange', dispute: 'orange', alert: 'pink', duel: 'blue', combo: 'green', robot: 'sky', group: 'green', post: 'blue', desk: 'ink', gift: 'yellow', closing: 'pink' };
export function Notes() {
  const { me, set } = useMe(), { data, again } = useGet<{ notes: any[]; unread: number }>(me ? '/notes' : null); useLive((m) => { if (m.t === 'note') again(); }, !!me); useEffect(() => { if (data?.unread) void api('POST', '/notes/read').then(() => set({ unread: 0 })).catch(() => {}); }, [data?.unread]); // eslint-disable-line
  return <section className="sec paper" style={{ minHeight: '80svh' }}><div className="wrap narrow"><div className="row" style={{ marginBottom: 22 }}><h1 className="d h2 grow">Notices</h1><Link className="btn small line" href="/settings?tab=notes">Choose which</Link></div>{data?.notes.length ? <ul className="gap" style={{ gap: 6 }}>{data.notes.map((x) => <li key={x.id}><Link href={x.href || '/seat'} className="note1"><i className={COL[x.kind] ?? 'ink'} /><span className="grow"><b>{x.title}</b>{x.body && <span className="s" style={{ display: 'block' }}>{x.body}</span>}</span><span className="s dim">{ago(x.at)}</span>{!x.read_at && <span className="b xs y" style={{ padding: '2px 7px' }}>New</span>}</Link></li>)}</ul> : data || !me ? <Empty go="Find a question" href="/questions">You have no notices. Watch a question to get its news here.</Empty> : null}</div></section>;
}
