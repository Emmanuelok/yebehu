import type { Metadata } from 'next';
import { marketEvent, openDuels } from '@/server/reads';
import { Duels } from './Duels';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'Duels', description: 'Challenge a friend to take the other side of a question.' };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { const s = await searchParams, id = Number(s.m), e = Number.isInteger(id) && id > 0 ? await marketEvent(id) : null; return <Duels e={e ? JSON.parse(JSON.stringify(e)) : null} market={id} to={s.to ?? ''} open={JSON.parse(JSON.stringify(await openDuels()))} />; }
