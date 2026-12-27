import { notFound } from 'next/navigation';
import { event } from '@/server/reads';
import { Embed } from './Embed';
export const dynamic = 'force-dynamic'; export const metadata = { robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) { const e = await event((await params).slug); if (!e) notFound(); return <Embed first={JSON.parse(JSON.stringify(e))} />; }
