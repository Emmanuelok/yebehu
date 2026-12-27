import { picture } from '@/server/og';
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) { const b = await picture((await params).key.slice(0, 140)); return b ? new Response(new Uint8Array(b), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=300, stale-while-revalidate=3600' } }) : new Response('Not here', { status: 404 }); }
