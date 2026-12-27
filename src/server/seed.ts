import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { one, run, tx, type Row } from './db.ts';
import { audit } from './audit.ts';
import { createEvent } from './desk.ts';
// The researched questions, put up once. A question whose closing time has passed is left out.
export async function seed(): Promise<{ made: number; skipped: string[] }> {
  const all = JSON.parse(await readFile(path.join(process.cwd(), 'data/questions.json'), 'utf8')) as Row[], skipped: string[] = []; let made = 0;
  for (const q of all) { if (await one('select 1 from events where slug=$1', [q.slug])) continue; if (+new Date(q.closes_at) < Date.now() + 36e5) { skipped.push(q.slug); continue; } try { await createEvent(q as any, 'opening list'); made++; } catch (e: any) { skipped.push(`${q.slug}: ${e.message}`); } }
  if (made) await run(`insert into settings(key, value) values ('seeded', to_jsonb(now())) on conflict (key) do update set value=excluded.value`); return { made, skipped };
}

// Plainer names for questions already up. Each is changed once, only while it still reads the old way, and goes in the public log. Rules are never touched here.
export async function plain(): Promise<number> {
  const all = JSON.parse(await readFile(path.join(process.cwd(), 'data/plain.json'), 'utf8')) as { slug: string; short?: [string, string]; title?: [string, string] }[]; let n = 0;
  for (const p of all) await tx(async (q) => { const e = await one<Row>('select id, short, title from events where slug=$1 for update', [p.slug], q); if (!e) return; const before: Row = {}, set: Row = {};
    for (const k of ['short', 'title'] as const) if (p[k] && e[k] === p[k]![0]) { before[k] = e[k]; set[k] = p[k]![1]; } if (!Object.keys(set).length) return;
    await q.query('update events set short=coalesce($2, short), title=coalesce($3, title) where id=$1', [e.id, set.short ?? null, set.title ?? null]); await audit(q, 'the desk', 'edit question', e.id, { changed: Object.keys(set), before, reason: 'Plainer wording. The rules are the same.' }); n++; });
  return n;
}
