import { health } from '@/server/jobs';
export const dynamic = 'force-dynamic';
export async function GET() { try { const h = await health(); return Response.json({ ok: true, jobs: h.jobs.map((j) => ({ name: j.name, ok: !j.last_error, at: j.last_ok })) }); } catch { return Response.json({ ok: false }, { status: 503 }); } }
