import type { Metadata } from 'next';
import { leaders, groupBoard } from '@/server/reads';
import { Leaders } from './Leaders';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'Leaders', description: 'See who makes the best predictions.' };
export default async function Page() { const [profit, calls, stands] = await Promise.all([leaders('profit', 30), leaders('calls'), groupBoard()]); return <Leaders first={JSON.parse(JSON.stringify({ profit, calls, stands }))} />; }
