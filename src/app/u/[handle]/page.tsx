import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { person } from '@/server/reads';
import { Person } from './Person';
export const dynamic = 'force-dynamic'; type P = { params: Promise<{ handle: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const p = await person((await params).handle.toLowerCase()); return p && !p.hidden ? { title: p.handle, description: `${p.handle} sits in row ${p.seat_row}.` } : { title: 'Someone', robots: { index: false } }; }
export default async function Page({ params }: P) { const p = await person((await params).handle.toLowerCase()); if (!p) notFound(); return <Person p={JSON.parse(JSON.stringify(p))} />; }
