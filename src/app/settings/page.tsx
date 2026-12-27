import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { whoIs } from '@/server/api';
import { Settings } from './Settings';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'Settings' };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { const w = await whoIs(new Headers(await headers())).catch(() => null); if (!w || w.guest) redirect('/in?new=1&to=/settings'); return <Settings p={JSON.parse(JSON.stringify(w.user))} tab={(await searchParams).tab ?? 'you'} />; }
