import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { pool } from './db.ts';
import { migrateAuth } from './auth.ts';
export async function migrate(dir = path.join(process.cwd(), 'migrations')): Promise<string[]> {
  const c = await pool.connect(), done: string[] = [];
  try {
    await c.query('select pg_advisory_lock(778800)'); await migrateAuth();
    await c.query('create table if not exists migrations(name text primary key, at timestamptz not null default now())');
    const have = new Set((await c.query('select name from migrations')).rows.map((r) => r.name));
    for (const f of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) { if (have.has(f)) continue; await c.query('begin'); try { await c.query(await readFile(path.join(/*turbopackIgnore: true*/ dir, f), 'utf8')); await c.query('insert into migrations(name) values ($1)', [f]); await c.query('commit'); done.push(f); } catch (e) { await c.query('rollback'); throw e; } }
  } finally { await c.query('select pg_advisory_unlock(778800)').catch(() => {}); c.release(); }
  return done;
}
