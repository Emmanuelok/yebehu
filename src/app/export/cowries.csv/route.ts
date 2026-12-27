import { whoIs } from '@/server/api';
import { ledgerOf } from '@/server/reads';
export const dynamic = 'force-dynamic';
const cell = (v: unknown) => { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = "'" + s; return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; };
export async function GET(req: Request) { const w = await whoIs(req.headers).catch(() => null); if (!w) return Response.redirect(new URL('/in', process.env.PUBLIC_URL ?? req.url)); const l = await ledgerOf(w.user.user_id, 100000), rows = [['when', 'what', 'note', 'cowries'], ...l.map((x: any) => [new Date(x.at).toISOString(), x.kind, x.note, Number(x.amount)])]; return new Response('\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n'), { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="yebehu-cowries.csv"', 'cache-control': 'private, no-store' } }); }
