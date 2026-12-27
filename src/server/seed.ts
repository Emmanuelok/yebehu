import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { one, run, type Row } from './db.ts';
import { createEvent } from './desk.ts';
// The researched questions, put up once. A question whose closing time has passed is left out.
export async function seed(): Promise<{ made: number; skipped: string[] }> {
  const all = JSON.parse(await readFile(path.join(process.cwd(), 'data/questions.json'), 'utf8')) as Row[], skipped: string[] = []; let made = 0;
  for (const q of all) { if (await one('select 1 from events where slug=$1', [q.slug])) continue; if (+new Date(q.closes_at) < Date.now() + 36e5) { skipped.push(q.slug); continue; } try { await createEvent(q as any, 'opening list'); made++; } catch (e: any) { skipped.push(`${q.slug}: ${e.message}`); } }
  if (made) await run(`insert into settings(key, value) values ('seeded', to_jsonb(now())) on conflict (key) do update set value=excluded.value`); return { made, skipped };
}
