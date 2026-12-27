import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { groupPage } from '@/server/reads';
import { whoIs } from '@/server/api';
import { One } from './One';
export const dynamic = 'force-dynamic'; type P = { params: Promise<{ slug: string }> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const g = await groupPage((await params).slug, null); return { title: g?.name ?? 'Stand', robots: g?.closed ? { index: false } : undefined }; }
export default async function Page({ params }: P) { const h = new Headers(await headers()), w = h.get('cookie') ? await whoIs(h).catch(() => null) : null, g = await groupPage((await params).slug, w?.user.user_id ?? null); if (!g) notFound(); return <One g={JSON.parse(JSON.stringify(g))} />; }
