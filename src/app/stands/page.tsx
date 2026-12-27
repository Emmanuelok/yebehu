import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { groupBoard, groupsOf } from '@/server/reads';
import { whoIs } from '@/server/api';
import { Stands } from './Stands';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'Stands', description: 'Join a stand with your friends, school or town.' };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { const h = new Headers(await headers()), w = h.get('cookie') ? await whoIs(h).catch(() => null) : null, [board, mine] = await Promise.all([groupBoard(), w ? groupsOf(w.user.user_id) : []]); return <Stands board={JSON.parse(JSON.stringify(board))} mine={JSON.parse(JSON.stringify(mine))} code={(await searchParams).code ?? ''} />; }
