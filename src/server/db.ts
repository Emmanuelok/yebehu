import pg from 'pg';
pg.types.setTypeParser(20, (v) => Number(v)); // bigint: all our amounts stay far below 2^53
const g = globalThis as unknown as { __pool?: pg.Pool };
export const pool = (g.__pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.PG_POOL ?? 12), idleTimeoutMillis: 30000 }));
pool.on('error', (e) => console.error('pg', e.message));
export type Row = Record<string, any>;
export type Q = { query: (text: string, params?: unknown[]) => Promise<{ rows: Row[]; rowCount: number | null }> };
export async function many<T = Row>(text: string, params: unknown[] = [], q: Q = pool): Promise<T[]> { return (await q.query(text, params)).rows as T[]; }
export async function one<T = Row>(text: string, params: unknown[] = [], q: Q = pool): Promise<T | null> { return ((await q.query(text, params)).rows[0] as T) ?? null; }
export async function run(text: string, params: unknown[] = [], q: Q = pool): Promise<number> { return (await q.query(text, params)).rowCount ?? 0; }
// one transaction; tries again when Postgres says two of them got in each other's way
export async function tx<T>(fn: (q: pg.PoolClient) => Promise<T>, tries = 4): Promise<T> {
  for (let n = 1; ; n++) {
    const c = await pool.connect();
    try { await c.query('begin'); const r = await fn(c); await c.query('commit'); return r; }
    catch (e: any) { await c.query('rollback').catch(() => {}); if ((e?.code === '40P01' || e?.code === '40001') && n < tries) { await new Promise((r) => setTimeout(r, 20 * n + Math.random() * 40)); continue; } throw e; }
    finally { c.release(); }
  }
}
