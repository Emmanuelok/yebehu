import type { Metadata } from 'next';
import { Reset } from './Reset';
export const metadata: Metadata = { title: 'A new password', robots: { index: false }, referrer: 'no-referrer' };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) { return <Reset token={(await searchParams).token ?? ''} />; }
