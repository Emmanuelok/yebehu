import type { Metadata } from 'next';
import { inside } from '@/lib/next';
import { mailReady } from '@/server/mail';
import { socials } from '@/server/auth';
import { In } from './In';
export const dynamic = 'force-dynamic'; export const metadata: Metadata = { title: 'Your seat', description: 'Open an account or sign in.' };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { const s = await searchParams; return <In fresh={s.new === '1'} to={inside(s.to)} mail={mailReady()} socials={socials} />; }
