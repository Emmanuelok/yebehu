import type { Metadata } from 'next';
import { event } from '@/server/reads';
import { Compare } from './Compare';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'Compare questions' };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { const q = ((await searchParams).q ?? '').split(',').filter(Boolean).slice(0, 4); return <Compare first={JSON.parse(JSON.stringify((await Promise.all(q.map(event))).filter(Boolean)))} />; }
