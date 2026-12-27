import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { crowd, depth, event, events, mine, settling, talk, tape } from '@/server/reads';
import { whoIs } from '@/server/api';
import { lead, pct } from '@/lib/say';
import { Question } from './Question';
export const dynamic = 'force-dynamic';
type P = { params: Promise<{ slug: string }>; searchParams: Promise<Record<string, string | undefined>> };
export async function generateMetadata({ params }: P): Promise<Metadata> { const e = await event((await params).slug); if (!e) return {}; const t = lead(e as any); return { title: e.short, description: `${e.title} The chance now: ${e.kind === 'binary' ? '' : t.label + ', '}${pct(t.chance)}%.`, openGraph: { images: [`/og/${e.slug}`] }, twitter: { card: 'summary_large_image', images: [`/og/${e.slug}`] }, alternates: { canonical: '/q/' + e.slug } }; }
export default async function Page({ params, searchParams }: P) {
  const e = await event((await params).slug); if (!e) notFound(); const s = await searchParams, h = new Headers(await headers()), me = h.get('cookie') ? await whoIs(h).catch(() => null) : null, top = lead(e as any) as any, id = e.answers.some((a: any) => a.id === Number(s.a)) ? Number(s.a) : top.id;
  const [d, c, t, r, m, tp, more] = await Promise.all([depth(e.id, id, 40), crowd(e.id), talk(e.id, me?.user.user_id ?? null), settling(e.id), me ? mine(me.user.user_id, e.id) : null, tape(e.id, 14), events({ cat: e.category, limit: 7 })]);
  return <Question first={JSON.parse(JSON.stringify({ e, d, crowd: c, talk: t, settle: r, mine: m, tape: tp, more: more.filter((x) => x.id !== e.id).slice(0, 6) }))} market={id} side={s.buy === 'no' ? 'no' : 'yes'} open={!!s.buy} />;
}
