import { createHash } from 'node:crypto';
import { many, one, pool, tx, type Q } from './db.ts';
// Each line carries the fingerprint of the line before it, so a changed or missing line shows.
const sorted = (v: any): any => (Array.isArray(v) ? v.map(sorted) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])])) : v);
const print = (prev: string, at: string, actor: string, action: string, ref: string, data: unknown) => createHash('sha256').update([prev, at, actor, action, ref, JSON.stringify(sorted(data))].join('\n')).digest('hex');
export async function audit(q: Q, actor: string, action: string, ref: string | number | null, data: Record<string, unknown> = {}): Promise<void> {
  await q.query(`select pg_advisory_xact_lock(778801)`);
  const last = await one<{ hash: string }>('select hash from audit order by seq desc limit 1', [], q), prev = last?.hash ?? 'yebehu', at = new Date().toISOString(), clean = JSON.parse(JSON.stringify(data));
  await q.query('insert into audit(at, actor, action, ref, data, prev, hash) values ($1,$2,$3,$4,$5,$6,$7)', [at, actor, action, ref === null ? null : String(ref), JSON.stringify(clean), prev, print(prev, at, actor, action, ref === null ? '' : String(ref), clean)]);
}
export const note = (actor: string, action: string, ref: string | number | null, data = {}) => tx((q) => audit(q, actor, action, ref, data));
export async function verify(): Promise<{ lines: number; ok: boolean; broken?: number }> {
  let prev = 'yebehu', n = 0;
  for (const r of await many<any>('select * from audit order by seq', [], pool)) { n++; const h = print(prev, new Date(r.at).toISOString(), r.actor, r.action, r.ref ?? '', r.data); if (r.prev !== prev || r.hash !== h) return { lines: n, ok: false, broken: r.seq }; prev = r.hash; }
  return { lines: n, ok: true };
}
