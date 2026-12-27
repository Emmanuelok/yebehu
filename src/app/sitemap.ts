import type { MetadataRoute } from 'next';
import { events } from '@/server/reads';
export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> { const u = process.env.PUBLIC_URL ?? '', l = await events({ status: 'all', sort: 'new', limit: 200 }); return [...['', '/questions', '/leaders', '/stands', '/duels', '/combo', '/autopilots', '/how', '/fair', '/rules', '/privacy', '/developers'].map((p) => ({ url: u + p })), ...l.map((e: any) => ({ url: `${u}/q/${e.slug}`, changeFrequency: 'hourly' as const }))]; }
