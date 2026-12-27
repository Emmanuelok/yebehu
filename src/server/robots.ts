import { many, one, run, type Row } from './db.ts';
import { balance } from './ledger.ts';
import { depth } from './reads.ts';
import { cancelOrder, placeOrder, Refuse } from './trade.ts';
import { notify } from './notify.ts';
import { pool } from './db.ts';

// Autopilots follow a written rule, never a guess: each one says what it did and why, and stops at its budget.
export type Kind = 'stop' | 'target' | 'trail' | 'ladder' | 'weekly' | 'believe' | 'quote';
const whole = (v: unknown, lo: number, hi: number, what: string) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) throw new Refuse('rule', `${what} runs from ${lo} to ${hi.toLocaleString('en')}.`); return n; };
export function rule(kind: Kind, c: Row): { conf: Row; budget: number } {
  const side = c.side === 'no' ? 'no' : 'yes';
  if (kind === 'stop' || kind === 'target') return { conf: { side, at: whole(c.at, 1, 99, 'The price') }, budget: 0 };
  if (kind === 'trail') return { conf: { side, gap: whole(c.gap, 2, 50, 'The gap') }, budget: 0 };
  if (kind === 'ladder') { const o = { side, first: whole(c.first, 1, 99, 'The first price'), step: whole(c.step, 1, 30, 'The step'), cowries: whole(c.cowries, 10, 5000, 'Each buy'), times: whole(c.times, 1, 10, 'The number of buys') }; return { conf: o, budget: o.cowries * o.times }; }
  if (kind === 'weekly') { const o = { side, cowries: whole(c.cowries, 10, 5000, 'Each buy'), times: whole(c.times, 1, 52, 'The number of buys'), days: whole(c.days ?? 7, 1, 30, 'The days between') }; return { conf: o, budget: o.cowries * o.times }; }
  if (kind === 'believe') return { conf: { chance: whole(c.chance, 1, 99, 'Your number'), edge: whole(c.edge ?? 5, 2, 40, 'The gap') }, budget: whole(c.budget, 50, 10000, 'The budget') };
  if (kind === 'quote') return { conf: { width: whole(c.width ?? 6, 2, 30, 'The width'), shares: whole(c.shares, 1, 200, 'The size') }, budget: whole(c.budget, 50, 10000, 'The budget') };
  throw new Refuse('kind', 'That kind of autopilot isn’t here.');
}
const YES = (s: string, c: number) => (s === 'yes' ? c : 100 - c);
type Act = { do: 'buy' | 'sell'; side: 'yes' | 'no'; cowries?: number; shares?: number; why: string; done?: boolean };
// One step of a rule: what it sees in, what it does out. The live runner and the replay both use exactly this.
export function step(kind: Kind, conf: Row, state: Row, see: { chance: number; ask: number; bid: number; n: number; t: number; budget: number; spent: number; free: number }): Act | null {
  const s = conf.side as 'yes' | 'no', mine = s ? YES(s, see.chance) : 0, held = s === 'yes' ? Math.max(0, see.n) : Math.max(0, -see.n), left = see.budget - see.spent;
  if (kind === 'stop') return held && mine <= conf.at ? { do: 'sell', side: s, shares: held, why: `${s === 'yes' ? 'Yes' : 'No'} fell to ${Math.round(mine)}, your floor is ${conf.at}`, done: true } : null;
  if (kind === 'target') return held && mine >= conf.at ? { do: 'sell', side: s, shares: held, why: `${s === 'yes' ? 'Yes' : 'No'} reached ${Math.round(mine)}, your target is ${conf.at}`, done: true } : null;
  if (kind === 'trail') { if (!held) return null; state.top = Math.max(state.top ?? mine, mine); return mine <= state.top - conf.gap ? { do: 'sell', side: s, shares: held, why: `it came down ${conf.gap} from its best (${Math.round(state.top)})`, done: true } : null; }
  if (kind === 'ladder') { const k = state.k ?? 0; if (k >= conf.times) return null; const want = conf.first - k * conf.step, price = s === 'yes' ? see.ask : 100 - see.bid; if (want < 1 || price > want) return null; state.k = k + 1; return { do: 'buy', side: s, cowries: Math.min(conf.cowries, left), why: `step ${k + 1} of ${conf.times}: price at ${price}`, done: k + 1 >= conf.times }; }
  if (kind === 'weekly') { const k = state.k ?? 0; if (k >= conf.times || (state.at && see.t - state.at < conf.days * 864e5 - 6e4)) return null; state.at = see.t; state.k = k + 1; return { do: 'buy', side: s, cowries: Math.min(conf.cowries, left), why: `buy ${k + 1} of ${conf.times}`, done: k + 1 >= conf.times }; }
  if (kind === 'believe') { const p = conf.chance; if (state.at && see.t - state.at < 6e4) return null; const no = 100 - see.bid;
    if (see.n > 0 && see.chance >= p) { state.at = see.t; return { do: 'sell', side: 'yes', shares: see.n, why: `the market reached your ${p}%` }; } if (see.n < 0 && see.chance <= p) { state.at = see.t; return { do: 'sell', side: 'no', shares: -see.n, why: `the market reached your ${p}%` }; }
    const size = (q: number, price: number) => Math.min(left, Math.floor(Math.min(see.free, see.budget) * Math.max(0, (q - price) / (100 - price)) * 0.25)); if (p - see.ask >= conf.edge) { const c = size(p, see.ask); if (c < see.ask) return null; state.at = see.t; return { do: 'buy', side: 'yes', cowries: c, why: `Yes costs ${see.ask}, you say ${p}` }; } if (100 - p - no >= conf.edge) { const c = size(100 - p, no); if (c < no) return null; state.at = see.t; return { do: 'buy', side: 'no', cowries: c, why: `No costs ${no}, you say ${100 - p}` }; } }
  return null;
}
export async function addRobot(userId: string, b: Row): Promise<Row> {
  const m = await one<Row>('select m.id, m.event_id, e.status from markets m join events e on e.id=m.event_id where m.id=$1', [b.market]); if (!m || m.status !== 'open') throw new Refuse('closed', 'This question has closed.'); const r = rule(b.kind, b); if ((await one<Row>(`select count(*)::int n from robots where user_id=$1 and status='on'`, [userId]))!.n >= 25) throw new Refuse('many', 'You can run 25 autopilots at once.');
  const x = (await one<Row>('insert into robots(user_id, market_id, event_id, kind, conf, budget) values ($1,$2,$3,$4,$5,$6) returning *', [userId, m.id, m.event_id, b.kind, JSON.stringify(r.conf), r.budget]))!; await run('insert into robot_log(robot_id, text) values ($1,$2)', [x.id, 'Switched on.']); await runRobot(x); return (await one<Row>('select * from robots where id=$1', [x.id]))!;
}
export async function setRobot(userId: string, id: number, status: 'on' | 'paused' | 'done'): Promise<void> { const r = await one<Row>('select * from robots where id=$1 and user_id=$2', [id, userId]); if (!r || r.status === 'done') throw new Refuse('not_found', 'That autopilot isn’t running.'); await run('update robots set status=$2 where id=$1', [id, status]); await run('insert into robot_log(robot_id, text) values ($1,$2)', [id, status === 'on' ? 'Back on.' : status === 'paused' ? 'Paused.' : 'Switched off.']); if (status !== 'on') await pull(r); }
const pull = async (r: Row) => { for (const o of await many<Row>(`select id from orders where user_id=$1 and market_id=$2 and status='open' and via=$3`, [r.user_id, r.market_id, 'robot:' + r.id])) await cancelOrder(r.user_id, o.id, 'your autopilot moved it').catch(() => {}); };

export async function runRobot(r: Row): Promise<boolean> {
  const e = (await one<Row>('select e.status, e.closes_at, e.halt_until, e.slug, e.short, m.chance from events e join markets m on m.event_id=e.id where m.id=$1', [r.market_id]))!; if (e.status !== 'open' || +new Date(e.closes_at) < Date.now() || (e.halt_until && +new Date(e.halt_until) > Date.now())) return false;
  const d = await depth(r.event_id, r.market_id, 2); if (d.ask === null || d.bid === null) return false; const n = (await one<Row>('select n from positions where user_id=$1 and market_id=$2', [r.user_id, r.market_id]))?.n ?? 0, free = (await balance(r.user_id)).free, state = { ...r.state };
  const log = (t: string, o?: number) => run('insert into robot_log(robot_id, text, order_id) values ($1,$2,$3)', [r.id, t.slice(0, 240), o ?? null]);
  if (r.kind === 'quote') { const mid = Math.round(e.chance * 100), h = Math.ceil(r.conf.width / 2), up = Math.min(99, Math.max(d.bid + 1, mid + h)), dn = Math.max(1, Math.min(d.ask - 1, mid - h)); const open = await many<Row>(`select side, price from orders where user_id=$1 and market_id=$2 and status='open' and via=$3`, [r.user_id, r.market_id, 'robot:' + r.id]);
    if (open.length === 2 && open.some((o) => o.side === 1 && o.price === dn) && open.some((o) => o.side === -1 && o.price === up)) return false; if (state.at && Date.now() - state.at < 15000) return false; await pull(r); state.at = Date.now(); const err: string[] = [];
    for (const o of [{ side: 'yes' as const, price: dn }, { side: 'no' as const, price: 100 - up }]) { if (o.price * r.conf.shares > r.budget) continue; try { await placeOrder(r.user_id, { market: r.market_id, side: o.side, price: o.price, shares: r.conf.shares, post_only: true, via: 'robot:' + r.id }); } catch (x: any) { err.push(x.message); } }
    await run('update robots set state=$2, last_run=now() where id=$1', [r.id, JSON.stringify(state)]); await log(err.length === 2 ? err[0] : `Quoting ${dn} and ${up}.`); return true; }
  const a = step(r.kind, r.conf, state, { chance: e.chance * 100, ask: d.ask, bid: d.bid, n, t: Date.now(), budget: r.budget, spent: r.spent, free });
  if (!a) { if (JSON.stringify(state) !== JSON.stringify(r.state)) await run('update robots set state=$2 where id=$1', [r.id, JSON.stringify(state)]); return false; }
  try { const o = await placeOrder(r.user_id, { market: r.market_id, side: a.side, action: a.do, ...(a.do === 'sell' ? { shares: a.shares } : { cowries: a.cowries }), via: 'robot:' + r.id });
    await run(`update robots set state=$2, spent=spent+$3, last_run=now(), status=case when $4 then 'done' else status end where id=$1`, [r.id, JSON.stringify(state), a.do === 'buy' ? o.spent : 0, !!a.done]); await log(`${a.do === 'buy' ? 'Bought' : 'Sold'} ${o.filled} ${a.side === 'yes' ? 'Yes' : 'No'} at ${Math.round(o.average ?? 0)}: ${a.why}.`, o.order.id); await notify(pool, r.user_id, 'robot', `Your autopilot ${a.do === 'buy' ? 'bought' : 'sold'} ${o.filled} ${a.side === 'yes' ? 'Yes' : 'No'}`, `${e.short}: ${a.why}.`, '/q/' + e.slug); return true; }
  catch (x: any) { if (!(x instanceof Refuse)) throw x; await run('update robots set last_run=now() where id=$1', [r.id]); const last = await one<Row>('select text from robot_log where robot_id=$1 order by id desc limit 1', [r.id]); if (last?.text !== 'Could not trade: ' + x.message) await log('Could not trade: ' + x.message); return false; }
}
export async function runFor(eventId: number): Promise<void> { for (const r of await many<Row>(`select * from robots where event_id=$1 and status='on' order by id`, [eventId])) await runRobot(r).catch((e) => console.error('robot', r.id, e.message)); }

// Play a rule back over a question's own past prices. The replay assumes the shown price was available and moved nothing.
export async function replay(b: Row): Promise<Row> {
  const { conf, budget } = rule(b.kind, b); if (b.kind === 'quote') throw new Refuse('kind', 'Quoting can’t be replayed: it depends on who else was there.'); const px = await many<Row>('select at, chance from prices where market_id=$1 order by at', [b.market]); if (px.length < 3) throw new Refuse('short', 'There isn’t enough price history here yet.');
  let n = Number(b.shares) ? Number(b.shares) * (conf.side === 'no' ? -1 : 1) : 0, cash = 0, spent = 0; const state: Row = {}, acts: Row[] = [], held0 = n;
  for (const p of px) { const c = p.chance * 100, a = step(b.kind, conf, state, { chance: c, ask: Math.min(99, Math.ceil(c + 0.5)), bid: Math.max(1, Math.floor(c - 0.5)), n, t: +new Date(p.at), budget, spent, free: 1e9 }); if (!a) continue; const price = a.side === 'yes' ? (a.do === 'buy' ? Math.ceil(c + 0.5) : Math.floor(c - 0.5)) : a.do === 'buy' ? 100 - Math.floor(c - 0.5) : 100 - Math.ceil(c + 0.5), q = a.do === 'buy' ? Math.floor((a.cowries ?? 0) / Math.max(1, price)) : a.shares!; if (!q) continue; const dir = (a.side === 'yes' ? 1 : -1) * (a.do === 'buy' ? 1 : -1); n += dir * q; cash += (a.do === 'buy' ? -1 : 1) * q * price; if (a.do === 'buy') spent += q * price; acts.push({ at: p.at, do: a.do, side: a.side, shares: q, price, why: a.why }); if (a.done) break; }
  const v = (c: number, k: number) => (k > 0 ? k * c : -k * (100 - c)), end = px.at(-1)!.chance * 100; return { acts, value: Math.round(cash + v(end, n) - v(px[0].chance * 100, held0)), without: Math.round(v(end, held0) - v(px[0].chance * 100, held0)), from: px[0].at, points: px.length };
}
