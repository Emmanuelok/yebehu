import { notFound } from 'next/navigation';
import { event, events } from '@/server/reads';
import { Tv } from './Tv';
export const dynamic = 'force-dynamic'; export const metadata = { title: 'Big screen', robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ slug: string }> }) { const { slug } = await params, l = slug === 'now' ? (await events({ sort: 'hot', limit: 10 })) : [await event(slug)].filter(Boolean); if (!l.length) notFound(); return <Tv first={JSON.parse(JSON.stringify(l))} base={process.env.PUBLIC_URL ?? ''} />; }
