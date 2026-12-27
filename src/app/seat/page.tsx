import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { groupsOf, ledgerOf, myDuels, portfolio, track } from '@/server/reads';
import { whoIs } from '@/server/api';
import { Seat } from './Seat';
import { Gate } from './Gate';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'My seat' };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { const h = new Headers(await headers()), w = h.get('cookie') ? await whoIs(h).catch(() => null) : null; if (!w) return <Gate />; const id = w.user.user_id, [p, t, l, d, g] = await Promise.all([portfolio(id), track(id), ledgerOf(id, 60), myDuels(id), groupsOf(id)]); return <Seat first={JSON.parse(JSON.stringify({ p, t, l, d, g }))} tab={(await searchParams).tab ?? 'shares'} />; }
