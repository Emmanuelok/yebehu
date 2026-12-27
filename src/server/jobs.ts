import pg from 'pg';
import { many, one, pool, run, tx, type Row } from './db.ts';
import { live } from './live.ts';
import { cancelOrder } from './trade.ts';
import { closeEvent, finalise, settleCombos } from './settle.ts';
import { runFor } from './robots.ts';
import { runSeries } from './series.ts';
import { notify, push, pushReady } from './notify.ts';
import { worthSql } from './people.ts';
import { drop, filesReady, get, put } from './files.ts';

type Job = { name: string; every: number; run: () => Promise<unknown> };
export const JOBS: Job[] = [
  { name: 'close questions', every: 10, run: async () => { const l = await many<Row>(`select id from events where status in ('open','paused') and closes_at <= now() order by closes_at limit 40`); for (const e of l) await closeEvent(e.id, 'clock'); return l.length; } },
  { name: 'end timed orders', every: 10, run: async () => { const l = await many<Row>(`select id, user_id from orders where status='open' and expires_at <= now() limit 200`); for (const o of l) await cancelOrder(o.user_id, o.id, 'its time ran out', 'expired').catch(() => {}); return l.length; } },
  { name: 'pay out', every: 20, run: async () => { let n = 0; for (const e of await many<Row>(`select e.id from events e join resolutions r on r.event_id=e.id and r.status='open' where e.status='proposed' and r.challenge_until <= now() limit 20`)) if (await finalise(e.id)) n++; if (n) await settleCombos(); return n; } },
  { name: 'combos', every: 120, run: settleCombos },
  { name: 'autopilots', every: 45, run: async () => { const l = await many<Row>(`select distinct event_id from robots where status='on'`); for (const e of l) await runFor(e.event_id); return l.length; } },
  { name: 'daily questions', every: 600, run: runSeries },
  { name: 'day change', every: 300, run: () => run(`update markets m set day_ago = coalesce((select p.chance from prices p where p.market_id=m.id and p.at <= now() - interval '1 day' order by p.at desc limit 1), (select p.chance from prices p where p.market_id=m.id order by p.at limit 1)) from events e where e.id=m.event_id and e.status in ('open','paused')`) },
  { name: 'closing soon', every: 300, run: async () => { const l = await many<Row>(`select e.id, e.slug, e.short, array(select user_id from watches w where w.event_id=e.id union select user_id from positions p where p.event_id=e.id and p.n<>0) who from events e where e.status='open' and e.closes_at between now() and now() + interval '3 hours' and not exists (select 1 from settings s where s.key='soon:'||e.id)`); for (const e of l) await tx(async (q) => { await q.query(`insert into settings(key, value) values ($1,'1') on conflict do nothing`, ['soon:' + e.id]); for (const u of e.who) await notify(q, u, 'closing', `Closing soon: ${e.short}`, 'Trading ends within three hours.', '/q/' + e.slug); }); return l.length; } },
  { name: 'worth and seats', every: 1800, run: async () => { await run(`insert into worth_days(user_id, day, worth, granted) select w.user_id, current_date, round(w.worth), coalesce((select sum(x.amount) from ledger_entries x join ledger_tx t on t.id=x.tx join ledger_accounts a on a.id=x.account where a.kind='person' and a.ref=w.user_id and t.kind in ('welcome','refill','carry over')),0) from (${worthSql}) w join profiles p on p.user_id=w.user_id on conflict (user_id, day) do update set worth=excluded.worth, granted=excluded.granted`);
      // call it right and you move closer to the pitch
      return run(`with r as (select p.user_id, percent_rank() over (order by w.worth - w.granted) k from profiles p join worth_days w on w.user_id=p.user_id and w.day=current_date where p.trades > 0 and not p.guest) update profiles p set seat_row = greatest(1, least(47, round(46 - 45 * r.k)))::int from r where r.user_id=p.user_id`); } },
  { name: 'fair play', every: 900, run: fairPlay },
  { name: 'limits', every: 600, run: () => run(`update profiles set settings = (settings - 'next_limit') || jsonb_build_object('daily_limit', settings->'next_limit'->'value') where settings ? 'next_limit' and (settings->'next_limit'->>'at')::timestamptz <= now()`) },
  { name: 'storage check', every: 21600, run: async () => { if (!filesReady()) return 'off'; const b = Buffer.from('yebehu ' + new Date().toISOString()), f = await put('check', b, 'text/plain', { open: true, ext: 'txt' }), back = await get(f.key); await drop(f.key); if (!back || Buffer.from(back.body).toString() !== b.toString()) throw new Error('a stored file did not come back the same'); return 'ok'; } },
  { name: 'tidy', every: 3600, run: async () => { await run('delete from hits where slot < $1', [Math.floor(Date.now() / 1000) - 86400 * 2]); await run(`update duels set status='expired' where status='open' and expires_at < now()`); return run(`delete from notes where at < now() - interval '120 days'`); } },
];
// Patterns a person should look at. Nothing here punishes anyone by itself.
async function fairPlay(): Promise<number> {
  const flag = (kind: string, key: string, user: string | null, event: number | null, detail: Row) => run('insert into flags(kind, key, user_id, event_id, detail) values ($1,$2,$3,$4,$5) on conflict (key) do nothing', [kind, key, user, event, JSON.stringify(detail)]); let n = 0;
  for (const r of await many<Row>(`select least(buyer,seller) a, greatest(buyer,seller) b, event_id, count(*)::int n, sum(qty)::bigint q, count(distinct buyer)::int ways, array_agg(distinct kind) kinds from trades where buyer is not null and seller is not null and at > now() - interval '1 day' group by 1,2,3 having count(*) >= 4 and count(distinct buyer) = 2`)) n += await flag('back and forth', `bf:${r.a}:${r.b}:${r.event_id}:${new Date().toISOString().slice(0, 10)}`, r.a, r.event_id, r);
  for (const r of await many<Row>(`select t.buyer u, t.seller v, count(*)::int n, sum(t.qty)::bigint q from trades t where t.kind='duel' and t.at > now() - interval '7 days' group by 1,2 having count(*) >= 5`)) n += await flag('many duels, one pair', `dl:${r.u}:${r.v}:${new Date().toISOString().slice(0, 10)}`, r.u, null, r);
  for (const r of await many<Row>(`select x.u, x.event_id, x.v, y.v total from (select coalesce(case when taker=1 then buyer else seller end) u, event_id, sum(qty)::bigint v from trades where at > now() - interval '1 day' group by 1,2) x join (select event_id, sum(qty)::bigint v, count(*)::int n from trades where at > now() - interval '1 day' group by 1) y using (event_id) where x.u is not null and y.n >= 20 and x.v > 0.6 * y.v`)) n += await flag('one person is most of the trading', `mv:${r.u}:${r.event_id}:${new Date().toISOString().slice(0, 10)}`, r.u, r.event_id, r);
  for (const r of await many<Row>(`select s."ipAddress" ip, p.event_id, p.market_id, count(distinct p.user_id)::int n, array_agg(distinct f.handle) who from positions p join session s on s."userId"=p.user_id join profiles f on f.user_id=p.user_id where p.n > 50 and coalesce(s."ipAddress",'') <> '' group by 1,2,3 having count(distinct p.user_id) >= 4`)) n += await flag('several accounts, one connection, same side', `ip:${r.market_id}:${r.who.join(',')}`, null, r.event_id, { market: r.market_id, who: r.who, n: r.n });
  return n;
}
const g = globalThis as unknown as { __jobs?: boolean };
export async function step(j: Job): Promise<void> { const t = Date.now(); try { const r = await j.run(); await run(`insert into job_runs(name, last_at, last_ok, runs, info) values ($1, now(), now(), 1, $2) on conflict (name) do update set last_at=now(), last_ok=now(), last_error=null, runs=job_runs.runs+1, info=$2`, [j.name, JSON.stringify({ did: r ?? null, ms: Date.now() - t })]); } catch (e: any) { console.error('job', j.name, e.message); await run(`insert into job_runs(name, last_at, last_error, runs) values ($1, now(), $2, 1) on conflict (name) do update set last_at=now(), last_error=$2, runs=job_runs.runs+1`, [j.name, String(e.message).slice(0, 300)]).catch(() => {}); } }
// Only one copy of the site does the clock work, whichever holds the lock.
export function startJobs(): void {
  if (g.__jobs) return; g.__jobs = true; const last = new Map<string, number>(), changed = new Set<number>(); let busy = false, holder: pg.Client | null = null, lead = false;
  const claim = async () => { if (holder) return; const c = new pg.Client({ connectionString: process.env.DATABASE_URL, keepAlive: true }); const lose = () => { if (holder === c) { holder = null; lead = false; } }; c.on('error', lose); c.on('end', lose); try { await c.connect(); holder = c; lead = (await c.query('select pg_try_advisory_lock(778802) ok')).rows[0].ok; if (!lead) { holder = null; await c.end(); } } catch { holder = null; await c.end().catch(() => {}); } };
  live.on('m', (m) => { if (m.t === 'price' && m.e) changed.add(m.e); if (m.t === 'note' && m.u && lead && pushReady()) void push(m.u, m.d).catch(() => {}); });
  setInterval(async () => { if (busy) return; busy = true; try { if (!lead) await claim(); if (!lead) return; const now = Date.now(); if (changed.size) { const ids = [...changed]; changed.clear(); for (const id of ids) await runFor(id).catch((e) => console.error('autopilot', e.message)); } for (const j of JOBS) if (now - (last.get(j.name) ?? 0) >= j.every * 1000) { last.set(j.name, now); await step(j); } } finally { busy = false; } }, 2000).unref();
}
export const health = async () => ({ db: !!(await one('select 1')), jobs: await many(`select name, last_ok, last_error from job_runs order by name`) }); void pool;
