import { database } from '@/lib/server';
export const dynamic = 'force-dynamic';
export async function GET() {
  try {
    await Promise.all([
      database().prepare('SELECT id FROM workspace_notifications LIMIT 1').first(),
      database().prepare('SELECT version FROM custom_markets LIMIT 1').first(),
      database().prepare('SELECT id FROM action_receipts LIMIT 1').first(),
    ]);
    return Response.json({ status: 'ok' }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ status: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
