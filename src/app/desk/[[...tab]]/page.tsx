import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { whoIs } from '@/server/api';
import { overview } from '@/server/desk';
import { Desk } from './Desk';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'The desk', robots: { index: false } };
export default async function Page({ params }: { params: Promise<{ tab?: string[] }> }) { const h = new Headers(await headers()), w = h.get('cookie') ? await whoIs(h).catch(() => null) : null; if (w?.role !== 'admin') notFound(); return <Desk first={JSON.parse(JSON.stringify(await overview()))} tab={(await params).tab?.[0] ?? 'results'} />; }
