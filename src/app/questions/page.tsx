import type { Metadata } from 'next';
import { events, stats } from '@/server/reads';
import { List } from './List';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'Questions', description: 'Everything open to call right now, by subject, closing date or movement.' };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { const s = await searchParams, f = { cat: s.category, q: s.q, sort: s.sort ?? 'hot', status: s.status ?? 'open', tag: s.tag }; const [l, st] = await Promise.all([events({ ...f, limit: 60 }), stats()]); return <List first={JSON.parse(JSON.stringify(l))} counts={(st as any).cats} total={(st as any).questions} start={{ cat: s.category ?? null, q: s.q ?? '', sort: f.sort, status: f.status, tag: s.tag ?? null, view: s.view ?? 'pictures' }} />; }
