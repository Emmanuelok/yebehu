import pg from 'pg';
import { EventEmitter } from 'node:events';
import type { Q } from './db.ts';
// Postgres tells every server when something moved; each server tells the pages that are open on it.
export type Msg = { t: 'price' | 'trade' | 'event' | 'post' | 'note' | 'seat'; e?: number; u?: string; d?: unknown };
const g = globalThis as unknown as { __live?: EventEmitter; __liveOn?: boolean };
export const live = (g.__live ??= new EventEmitter().setMaxListeners(0));
export const tell = (q: Q, m: Msg) => q.query(`select pg_notify('yb', $1)`, [JSON.stringify(m).slice(0, 7900)]);
export function listen(): void {
  if (g.__liveOn) return; g.__liveOn = true;
  const open = async () => {
    const c = new pg.Client({ connectionString: process.env.DATABASE_URL, keepAlive: true });
    let dead = false; const again = () => { if (!dead) { dead = true; c.end().catch(() => {}); setTimeout(open, 1500); } };
    c.on('error', again); c.on('end', again);
    c.on('notification', (n) => { try { live.emit('m', JSON.parse(n.payload ?? '{}')); } catch {} });
    try { await c.connect(); await c.query('listen yb'); } catch { again(); }
  };
  void open();
}
