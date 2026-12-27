import { HOUSE } from '../engine/book.ts';
import { many, one, tx, type Q, type Row } from './db.ts';
import { balance, post, type Leg } from './ledger.ts';
import { audit } from './audit.ts';
import { cancelAll, load, lockEvent, Refuse } from './trade.ts';
import { notify } from './notify.ts';
import { tell } from './live.ts';

export const BOND = 500;
export type Result = Record<string, 'yes' | 'no'> | { void: true };
const isVoid = (r: any): r is { void: true } => !!r?.void;

export async function closeEvent(eventId: number, by: string): Promise<void> {
  await tx(async (q) => { await lockEvent(q, eventId); const e = await one<Row>('select status, slug from events where id=$1', [eventId], q); if (!e || !['open', 'paused'].includes(e.status)) return;
    await cancelAll(q, eventId, 'trading ended'); await q.query(`update events set status='closed', closed_at=now(), halt_until=null where id=$1`, [eventId]); await audit(q, by, 'close', eventId); await tell(q, { t: 'event', e: eventId, d: { status: 'closed' } }); });
}

async function check(q: Q, eventId: number, r: Result): Promise<void> {
  if (isVoid(r)) return; const e = (await one<Row>('select kind from events where id=$1', [eventId], q))!, ms = await many<Row>('select id from markets where event_id=$1', [eventId], q), keys = Object.keys(r);
  if (keys.length !== ms.length || ms.some((m) => !['yes', 'no'].includes((r as any)[m.id]))) throw new Refuse('result', 'Every answer needs a result.');
  if (e.kind === 'exclusive' && Object.values(r).filter((x) => x === 'yes').length !== 1) throw new Refuse('result', 'Exactly one answer can be right.');
}

export type Proof = { note: string; source_url: string; quote?: string; snapshot_key?: string; snapshot_hash?: string };
// First the result is put up with its proof, then anyone holding a different view has time to challenge it.
export async function propose(eventId: number, r: Result, proof: Proof, by: { user?: string; auto?: boolean }, hours = 12): Promise<Row> {
  if (!/^https:\/\//.test(proof.source_url)) throw new Refuse('source', 'A result needs the address of its source.');
  if (proof.note.trim().length < 8) throw new Refuse('note', 'Say in a sentence what the source shows.');
  await closeEvent(eventId, by.user ?? 'clock');
  return tx(async (q) => { await lockEvent(q, eventId); const e = await one<Row>('select * from events where id=$1', [eventId], q); if (!e || !['closed', 'disputed', 'proposed'].includes(e.status)) throw new Refuse('status', 'This question can’t take a result now.');
    await check(q, eventId, r);
    if (by.user && (await one('select 1 from positions where event_id=$1 and user_id=$2 and (n<>0 or realized<>0)', [eventId, by.user], q))) throw new Refuse('interest', 'You traded this question, so someone else has to settle it.');
    await q.query(`update resolutions set status='overturned' where event_id=$1 and status='open'`, [eventId]);
    const x = (await one<Row>(`insert into resolutions(event_id, outcome, note, source_url, quote, snapshot_key, snapshot_hash, by_user, by_auto, challenge_until) values ($1,$2,$3,$4,$5,$6,$7,$8,$9, now() + make_interval(mins => $10)) returning *`, [eventId, JSON.stringify(r), proof.note, proof.source_url, proof.quote ?? null, proof.snapshot_key ?? null, proof.snapshot_hash ?? null, by.user ?? null, !!by.auto, Math.round(hours * 60)], q))!;
    await q.query(`update events set status='proposed' where id=$1`, [eventId]);
    await audit(q, by.user ?? 'clock', 'propose', eventId, { outcome: r, source: proof.source_url, hash: proof.snapshot_hash ?? null, until: x.challenge_until });
    for (const p of await many<Row>('select distinct user_id from positions where event_id=$1 and n<>0', [eventId], q)) await notify(q, p.user_id, 'proposed', `Result in: ${e.short}`, `You can challenge it for ${hours >= 1 ? Math.round(hours) + ' hours' : Math.round(hours * 60) + ' minutes'}.`, '/q/' + e.slug);
    await tell(q, { t: 'event', e: eventId, d: { status: 'proposed' } }); return x; });
}

export async function challenge(userId: string, eventId: number, wants: Result, reason: string, source_url: string): Promise<Row> {
  if (reason.trim().length < 20) throw new Refuse('reason', 'Say in a sentence or two what is wrong.'); if (!/^https:\/\//.test(source_url)) throw new Refuse('source', 'A challenge needs the address of its source.');
  return tx(async (q) => { await lockEvent(q, eventId); const e = await one<Row>('select * from events where id=$1', [eventId], q), r = await one<Row>(`select * from resolutions where event_id=$1 and status='open'`, [eventId], q);
    if (!e || !r || +new Date(r.challenge_until) < Date.now()) throw new Refuse('late', 'The time to challenge this result has passed.'); await check(q, eventId, wants);
    if (JSON.stringify(wants) === JSON.stringify(r.outcome)) throw new Refuse('same', 'That is the result already up.');
    if ((await balance(userId, q)).free < BOND) throw new Refuse('cowries', `A challenge needs a ${BOND}-cowry deposit, which comes back if you’re right.`);
    const d = await one<Row>(`insert into disputes(resolution_id, event_id, user_id, wants, reason, source_url, bond) values ($1,$2,$3,$4,$5,$6,$7) on conflict do nothing returning *`, [r.id, eventId, userId, JSON.stringify(wants), reason, source_url, BOND], q); if (!d) throw new Refuse('twice', 'You have already challenged this result.');
    await post(q, 'bond', 'dispute:' + d.id, [['person', userId, -BOND], ['bond', d.id, BOND]]); await q.query(`update events set status='disputed' where id=$1`, [eventId]); await audit(q, userId, 'challenge', eventId, { dispute: d.id, wants });
    for (const a of await many<Row>(`select id from "user" where role='admin'`, [], q)) await notify(q, a.id, 'desk', `Result challenged: ${e.short}`, reason.slice(0, 200), '/desk/results'); await tell(q, { t: 'event', e: eventId, d: { status: 'disputed' } }); return d; });
}

// A challenge is decided by someone who did not put the result up. If the platform has only one member of staff, the log says so.
export async function decide(admin: string, disputeId: number, uphold: boolean, reply: string): Promise<void> {
  if (reply.trim().length < 20) throw new Refuse('reply', 'Give the reason in a sentence or two; everyone can read it.');
  const d0 = await one<Row>('select event_id from disputes where id=$1', [disputeId]); if (!d0) throw new Refuse('not_found', 'That challenge isn’t here.');
  await tx(async (q) => { await lockEvent(q, d0.event_id); const d = (await one<Row>(`select * from disputes where id=$1 for update`, [disputeId], q))!; if (d.status !== 'open') throw new Refuse('done', 'That challenge is already decided.');
    const r = (await one<Row>('select * from resolutions where id=$1', [d.resolution_id], q))!, staff = (await one<Row>(`select count(*)::int n from "user" where role='admin'`, [], q))!.n; if (r.by_user === admin && staff > 1) throw new Refuse('independent', 'You put this result up, so another member of staff has to decide.');
    if (await one('select 1 from positions where event_id=$1 and user_id=$2 and (n<>0 or realized<>0)', [d.event_id, admin], q)) throw new Refuse('interest', 'You traded this question, so someone else has to decide.');
    await q.query('update disputes set status=$2, reply=$3, decided_by=$4, decided_at=now() where id=$1', [disputeId, uphold ? 'upheld' : 'rejected', reply, admin]);
    await post(q, 'bond', 'dispute:' + d.id, uphold ? [['bond', d.id, -d.bond], ['person', d.user_id, d.bond * 2], ['mint', 'play', -d.bond]] : [['bond', d.id, -d.bond], ['mint', 'play', d.bond]]);
    if (uphold) { await q.query(`update resolutions set status='overturned' where id=$1`, [r.id]); await q.query(`insert into resolutions(event_id, outcome, note, source_url, by_user, challenge_until) values ($1,$2,$3,$4,$5, now() + interval '12 hours')`, [d.event_id, JSON.stringify(d.wants), reply, d.source_url, admin]); }
    const open = (await one<Row>(`select count(*)::int n from disputes where event_id=$1 and status='open' and resolution_id=$2`, [d.event_id, r.id], q))!.n; if (uphold || !open) await q.query(`update events set status='proposed' where id=$1`, [d.event_id]);
    await audit(q, admin, uphold ? 'challenge upheld' : 'challenge rejected', d.event_id, { dispute: d.id, independent: r.by_user !== admin, reply });
    const e = (await one<Row>('select slug, short from events where id=$1', [d.event_id], q))!; await notify(q, d.user_id, 'dispute', uphold ? 'Your challenge was right' : 'Your challenge was turned down', reply.slice(0, 300), '/q/' + e.slug); });
}

export async function finalise(eventId: number, by = 'clock'): Promise<boolean> {
  return tx(async (q) => {
    const s = await load(q, eventId, []), { event, markets, book } = s, r = await one<Row>(`select * from resolutions where event_id=$1 and status='open' order by id desc limit 1`, [eventId], q);
    if (event.status !== 'proposed' || !r || +new Date(r.challenge_until) > Date.now()) return false;
    const out = r.outcome as Result, legs: Leg[] = [], v = isVoid(out), paid = new Map<string, { pay: number; cost: number; right: boolean | null }>();
    for (const p of await many<Row>('select * from positions where event_id=$1 and n<>0 order by user_id, market_id for update', [eventId], q)) {
      const res = v ? null : (out as any)[p.market_id], win = !v && (p.n > 0 ? res === 'yes' : res === 'no'), pay = v ? p.cost : win ? 100 * Math.abs(p.n) : 0, profit = pay - p.cost;
      if (pay) legs.push(['person', p.user_id, pay]);
      await q.query('update positions set settled=true, payout=$3, realized=realized+$4, n=0, cost=0, updated_at=now() where user_id=$1 and market_id=$2', [p.user_id, p.market_id, pay, profit]); await q.query('update profiles set realized=realized+$2 where user_id=$1', [p.user_id, profit]);
      const t = paid.get(p.user_id) ?? { pay: 0, cost: 0, right: null }; t.pay += pay; t.cost += p.cost; paid.set(p.user_id, t);
    }
    // whatever escrow is left belongs to the house; when a question is cancelled the house makes up any difference
    book.escrow.forEach((e, i) => { if (e) legs.push(['escrow', markets[i].id, -e]); }); const rest = -legs.reduce((a, l) => a + l[2], 0); if (rest) legs.push(['house', event.id, rest]);
    await post(q, v ? 'cancelled' : 'settle', String(eventId), legs);
    const h = (await one<Row>(`select cash from ledger_accounts where kind='house' and ref=$1`, [String(eventId)], q))?.cash ?? 0; if (h) await post(q, 'house', String(eventId), [['house', eventId, -h], ['mint', 'play', h]]);
    for (const m of markets) await q.query('update markets set result=$2, open_interest=0, chance=$3 where id=$1', [m.id, v ? 'void' : (out as any)[m.id], v ? m.chance : (out as any)[m.id] === 'yes' ? 1 : 0]);
    for (const m of markets) if (!v) await q.query('insert into prices(market_id, chance) values ($1,$2)', [m.id, (out as any)[m.id] === 'yes' ? 1 : 0]);
    await q.query(`update events set status=$2, settled_at=now() where id=$1`, [eventId, v ? 'void' : 'settled']); await q.query(`update resolutions set status='final' where id=$1`, [r.id]); await q.query(`update robots set status='done' where event_id=$1 and status<>'done'`, [eventId]); await q.query(`update duels set status='expired' where event_id=$1 and status='open'`, [eventId]);
    if (!v) await scoreForecasts(q, event, markets, out as Record<string, 'yes' | 'no'>);
    await audit(q, by, v ? 'cancelled' : 'settled', eventId, { outcome: out, people: paid.size, paid: [...paid.values()].reduce((a, p) => a + p.pay, 0) });
    for (const [u, t] of paid) await notify(q, u, 'result', v ? `${event.short} was cancelled` : t.pay > t.cost ? `You were right: ${event.short}` : `Settled: ${event.short}`, v ? `Your ${t.cost.toLocaleString('en')} cowries are back.` : t.pay ? `${t.pay.toLocaleString('en')} cowries paid in.` : 'Your shares paid nothing.', '/q/' + event.slug);
    await tell(q, { t: 'event', e: eventId, d: { status: v ? 'void' : 'settled' } }); return true;
  });
}
void HOUSE;

// A forecast is scored over its whole life: each number counts for as long as it stood. Lower is better.
async function scoreForecasts(q: Q, event: Row, markets: Row[], out: Record<string, 'yes' | 'no'>): Promise<void> {
  const end = Math.min(+new Date(event.closes_at), +new Date(event.closed_at ?? event.closes_at));
  for (const m of markets) { const y = out[m.id] === 'yes' ? 1 : 0, by = new Map<string, Row[]>(); for (const f of await many<Row>('select * from forecasts where market_id=$1 order by at', [m.id], q)) (by.get(f.user_id) ?? by.set(f.user_id, []).get(f.user_id)!).push(f);
    if (!by.size) continue; const px = await many<Row>('select at, chance from prices where market_id=$1 and at <= $2 order by at', [m.id, new Date(end)], q);
    for (const [u, fs] of by) { let w = 0, a = 0, b = 0; for (let i = 0; i < fs.length; i++) { const t0 = +new Date(fs[i].at), t1 = i + 1 < fs.length ? +new Date(fs[i + 1].at) : Math.max(end, t0 + 1000), d = Math.max(1, t1 - t0); w += d; a += d * (fs[i].chance / 100 - y) ** 2;
        // the market over the same stretch
        let c = fs[i].market_chance, k = t0, mb = 0; for (const p of px) { const t = +new Date(p.at); if (t <= t0) { c = p.chance; continue; } if (t >= t1) break; mb += (t - k) * (c - y) ** 2; k = t; c = p.chance; } b += mb + Math.max(0, t1 - k) * (c - y) ** 2; }
      const last = fs.at(-1)!.chance; await q.query('insert into forecast_scores(user_id, market_id, brier, market_brier, last_chance, hit) values ($1,$2,$3,$4,$5,$6) on conflict do nothing', [u, m.id, a / w, b / w, last, (last >= 50) === (y === 1)]); } }
}

// Combos: pay when every pick is right; a cancelled question drops out of the combo.
export async function settleCombos(): Promise<number> {
  let done = 0;
  for (const c of await many<Row>(`select id from combos where status='open'`)) await tx(async (q) => { const x = (await one<Row>('select * from combos where id=$1 for update', [c.id], q))!; if (x.status !== 'open') return;
    const legs = x.legs as { market: number; side: 'yes' | 'no'; price: number }[], ms = new Map((await many<Row>('select m.id, m.result, e.status from markets m join events e on e.id=m.event_id where m.id=any($1)', [legs.map((l) => l.market)], q)).map((m) => [m.id, m]));
    let lost = false, open = false, back = 1; for (const l of legs) { const m = ms.get(l.market)!; if (!m.result) open = true; else if (m.result === 'void') back *= l.price / 100; else if (m.result !== l.side) lost = true; }
    if (!lost && open) return; const voided = !lost && legs.every((l) => ms.get(l.market)!.result === 'void'), pay = lost ? 0 : voided ? x.stake : Math.max(x.stake, Math.floor(x.payout * back));
    const held = (await one<Row>(`select cash from ledger_accounts where kind='combo' and ref=$1`, [String(x.id)], q))!.cash;
    await post(q, 'combo', String(x.id), [['combo', x.id, -held], ['person', x.user_id, pay], ['mint', 'play', held - pay]]); await q.query('update profiles set realized=realized+$2 where user_id=$1', [x.user_id, pay - x.stake]);
    await q.query('update combos set status=$2, paid=$3, done_at=now() where id=$1', [x.id, lost ? 'lost' : voided ? 'void' : 'won', pay]); await notify(q, x.user_id, 'combo', lost ? 'Your combo lost' : voided ? 'Your combo was cancelled' : `Your combo won: ${pay.toLocaleString('en')} cowries`, `${legs.length} picks`, '/seat'); done++; });
  return done;
}
