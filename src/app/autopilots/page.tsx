import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { whoIs } from '@/server/api';
import { Autopilots } from './Autopilots';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'Autopilots', description: 'Write a rule. It trades for you while you get on with your day.' };
export default async function Page() { const h = new Headers(await headers()), w = h.get('cookie') ? await whoIs(h).catch(() => null) : null; return <Autopilots signed={!!w} />; }
