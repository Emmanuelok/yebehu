import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { readDuel } from '@/server/play';
import { DuelPage } from './Duel';
export const dynamic = 'force-dynamic'; type P = { params: Promise<{ code: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const d = await readDuel((await params).code); return d ? { title: `${d.from_handle} v ${d.to_handle ?? 'you'}`, description: d.short, openGraph: { images: ['/og/duel-' + d.code] }, twitter: { card: 'summary_large_image' }, robots: { index: false } } : {}; }
export default async function Page({ params }: P) { const d = await readDuel((await params).code); if (!d) notFound(); return <DuelPage d={JSON.parse(JSON.stringify(d))} />; }
