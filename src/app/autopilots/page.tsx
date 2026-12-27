import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { whoIs } from '@/server/api';
import { Autopilots } from './Autopilots';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'Autopilots', description: 'Set a rule, and an autopilot buys or sells for you when the price reaches it.' };
export default async function Page() { const h = new Headers(await headers()), w = h.get('cookie') ? await whoIs(h).catch(() => null) : null; return <Autopilots signed={!!w} />; }
