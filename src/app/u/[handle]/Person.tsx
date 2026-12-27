'use client';
import Link from 'next/link';
import { date, n } from '@/lib/say';
import { useMe } from '@/ui/me';
import { Face, share } from '@/ui/parts';
import { Fans } from '@/ui/Fans';
import { Record1 } from '@/ui/Record';
import { HEX, ON } from '@/ui/stand';
export function Person({ p }: { p: any }) {
  const { me, say } = useMe(), mine = me?.handle === p.handle, back = p.colour === 4 ? 0 : 4;
  return <><section className="duelhero" style={{ background: HEX[back] }}><div style={{ background: HEX[back] }}><Fans label={`${p.handle} from behind`} fans={[{ name: p.handle, no: p.hidden ? undefined : p.seat_col, colour: p.colour, card: '#faf9f4', big: p.hidden ? '' : 'ROW ' + p.seat_row }]} crop={0.96} style={{ maxWidth: 640, margin: 'auto' }} /></div><div style={{ background: HEX[p.colour], color: ON[p.colour] }}><div className="gap" style={{ width: '100%', maxWidth: 520 }}>{p.avatar && <Face p={p} size={96} />}<h1 className="d h2" style={{ overflowWrap: 'anywhere' }}>{p.handle}</h1>{p.hidden ? <p className="lead">Keeps their page to themselves.</p> : <><p className="lead">{[p.name !== p.handle && p.name, p.town, p.school].filter(Boolean).join(', ')}</p>{p.about && <p>{p.about}</p>}<div className="facts3 b"><span><small>Trades</small>{n(p.trades)}</span><span><small>Here since</small>{date(p.created_at, { month: 'short', year: 'numeric' })}</span></div></>}<div className="wraprow">{mine ? <><Link className="btn" href="/settings">Change it</Link><button className="btn line" onClick={() => share({ title: p.handle, url: '/u/' + p.handle }, (m) => say(m))}>Send the link</button></> : <Link className="btn big" href={'/duels?to=' + p.handle}>Call {p.handle} out</Link>}</div></div></div></section>{!p.hidden && <section className="sec paper"><div className="wrap"><Record1 t={p.track} who={p.handle} /></div></section>}</>;
}
