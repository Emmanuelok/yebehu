import { Book, HOUSE, Refuse, type Fill, type Order, type Side } from '../engine/book.ts';
import { chances } from '../engine/house.ts';
import { many, one, tx, type Q, type Row } from './db.ts';
import { post, type Leg } from './ledger.ts';
import { tell } from './live.ts';
import { notify } from './notify.ts';

export { Refuse };
export type Loaded = { q: Q; event: Row; markets: Row[]; book: Book; before: { orders: Map<string, number>; house: number[]; escrow: number[] }; users: Set<string>; kind: 'book' | 'duel' };

// Everyone who trades one question goes through this door one at a time.
export const lockEvent = (q: Q, id: number) => q.query('select pg_advisory_xact_lock(7001, $1)', [id]);

export async function load(q: Q, eventId: number, users: string[]): Promise<Loaded> {
  await lockEvent(q, eventId);
  const event = await one<Row>('select * from events where id=$1', [eventId], q); if (!event) throw new Refuse('not_found', 'That question isn’t here.');
  const markets = await many<Row>('select * from markets where event_id=$1 order by idx', [eventId], q), at = new Map(markets.map((m, i) => [m.id as number, i]));
  const rows = await many<Row>(`select id, user_id, market_id, side, price, remaining from orders where event_id=$1 and status='open' order by id`, [eventId], q);
  const esc = await many<Row>(`select ref, cash from ledger_accounts where kind='escrow' and ref = any($1)`, [markets.map((m) => String(m.id))], q), cash = new Map(esc.map((e) => [e.ref, e.cash as number]));
  const orders: Order[] = rows.map((o) => ({ id: String(o.id), user: o.user_id, market: at.get(o.market_id)!, side: o.side as Side, price: o.price, left: o.remaining, seq: o.id }));
  const book = new Book({ house: { b: event.b, rest: event.rest, start: markets.map((m) => m.start), sold: markets.map((m) => m.sold) }, orders, escrow: markets.map((m) => cash.get(String(m.id)) ?? 0), maxPos: event.max_position });
  const all = [...new Set([...users, ...orders.map((o) => o.user)])].sort();
  for (const a of await many<Row>(`select ref, cash, reserved from ledger_accounts where kind='person' and ref = any($1) order by ref for update`, [all], q)) { book.cash.set(a.ref, a.cash); book.reservedElsewhere.set(a.ref, a.reserved); }
  for (const p of await many<Row>('select * from positions where event_id=$1 and user_id = any($2)', [eventId, all], q)) { book.pos.set(book.key(p.user_id, at.get(p.market_id)!), { n: p.n, cost: p.cost, realized: p.realized }); book.reservedElsewhere.set(p.user_id, (book.reservedElsewhere.get(p.user_id) ?? 0) - p.reserved); }
  book.cash.set(HOUSE, 0); markets.forEach((m, i) => book.pos.set(book.key(HOUSE, i), { n: -m.sold, cost: 0, realized: 0 }));
  return { q, event, markets, book, before: { orders: new Map(orders.map((o) => [o.id, o.left])), house: [...book.house.sold], escrow: [...book.escrow] }, users: new Set(users), kind: 'book' };
}

// Write back whatever the engine changed. The sums are checked again by the database itself.
export async function save(s: Loaded, fills: Fill[], ref: string): Promise<number[]> {
  const { q, event, markets, book, before } = s, ids: number[] = [], touched = new Set<string>([...s.users]);
  for (const o of book.orders) if (before.orders.get(o.id) !== o.left) touched.add(o.user);
  for (const f of fills) for (const u of [f.buyer, f.seller]) if (u !== HOUSE) touched.add(u);
  const people = [...touched].sort(), legs: Leg[] = [];
  const was = new Map((await many<Row>(`select ref, cash from ledger_accounts where kind='person' and ref=any($1)`, [people], q)).map((r) => [r.ref, r.cash as number]));
  for (const u of people) { const d = (book.cash.get(u) ?? 0) - (was.get(u) ?? 0); if (d) legs.push(['person', u, d]); }
  if (book.cash.get(HOUSE)) legs.push(['house', event.id, book.cash.get(HOUSE)!]);
  book.escrow.forEach((e, i) => { if (e !== before.escrow[i]) legs.push(['escrow', markets[i].id, e - before.escrow[i]]); });
  // money out first would trip the never-below-zero rule on the way; reservations are cut before cash moves and set after
  await q.query(`update ledger_accounts set reserved=0 where kind='person' and ref=any($1)`, [people]);
  await post(q, 'trade', ref, legs);
  for (const [id, left] of before.orders) { const o = book.orders.find((x) => x.id === id)!; if (o.left !== left) await q.query(`update orders set remaining=$2::bigint, filled=filled+$3::bigint, status=case when $2::bigint=0 then 'filled' else 'open' end, done_at=case when $2::bigint=0 then now() end where id=$1 and status='open'`, [id, o.left, left - o.left]); }
  for (const f of fills) {
    const t = await one<Row>('insert into trades(event_id, market_id, price, qty, buyer, seller, taker, taker_order, maker_order, kind) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning id', [event.id, markets[f.market].id, f.price, f.qty, f.buyer === HOUSE ? null : f.buyer, f.seller === HOUSE ? null : f.seller, f.taker, f.takerOrder, f.maker, s.kind], q); ids.push(t!.id);
    const m = markets[f.market]; m.last = f.price; m.volume += f.price * f.qty; m.dv = (m.dv ?? 0) + f.price * f.qty; m.dq = (m.dq ?? 0) + f.qty;
  }
  for (const u of people) {
    let total = book.reservedElsewhere.get(u) ?? 0, profit = 0, vol = 0, n = 0;
    for (const f of fills) { if (f.buyer === u) { vol += f.price * f.qty; n++; } if (f.seller === u) { vol += (100 - f.price) * f.qty; n++; } }
    for (let i = 0; i < markets.length; i++) {
      const p = book.pos.get(book.key(u, i)), r = book.reserve(u, i); total += r;
      if (p && (p.n || p.cost || p.realized || r)) { const old = await one<Row>('select realized from positions where user_id=$1 and market_id=$2', [u, markets[i].id], q); profit += p.realized - (old?.realized ?? 0);
        await q.query(`insert into positions(user_id, market_id, event_id, n, cost, realized, reserved) values ($1,$2,$3,$4,$5,$6,$7) on conflict (user_id, market_id) do update set n=$4, cost=$5, realized=$6, reserved=$7, updated_at=now()`, [u, markets[i].id, event.id, p.n, p.cost, p.realized, r]); }
      else await q.query('update positions set reserved=$3 where user_id=$1 and market_id=$2 and reserved<>$3', [u, markets[i].id, r]);
    }
    await q.query(`update ledger_accounts set reserved=$2 where kind='person' and ref=$1`, [u, total]);
    if (n || profit) await q.query('update profiles set realized=realized+$2, volume=volume+$3, trades=trades+$4 where user_id=$1', [u, profit, vol, n]);
  }
  if (fills.length) {
    const c = chances(book.house); let dv = 0;
    for (let i = 0; i < markets.length; i++) { const m = markets[i]; dv += m.dv ?? 0;
      await q.query('update markets set sold=$2, chance=$3, last=$4, volume=volume+$5, open_interest=$6 where id=$1', [m.id, book.house.sold[i], c[i], m.last, m.dv ?? 0, Math.round(book.escrow[i] / 100)]);
      if (Math.abs(c[i] - m.chance) > 1e-6 || m.dv) await q.query('insert into prices(market_id, chance, vol) values ($1,$2,$3)', [m.id, c[i], m.dv ?? 0]);
      m.chance = c[i]; m.sold = book.house.sold[i]; }
    await q.query('update events set volume=volume+$2, traders=(select count(distinct user_id) from positions where event_id=$1) where id=$1', [event.id, dv]);
    await tell(q, { t: 'price', e: event.id, d: { s: event.slug, c: markets.map((m) => [m.id, Math.round(m.chance * 1000) / 10]), f: fills.slice(0, 8).map((f) => [markets[f.market].id, f.price, f.qty, f.taker]), v: event.volume + dv } });
  }
  return ids;
}

export type Ask = { market: number; side: 'yes' | 'no'; action?: 'buy' | 'sell'; shares?: number; cowries?: number; price?: number; tif?: 'gtc' | 'gtd' | 'ioc' | 'fok'; expires?: string; post_only?: boolean; close_only?: boolean; key?: string; via?: string };
export type Placed = { order: Row; fills: { price: number; shares: number }[]; filled: number; spent: number; average: number | null; resting: number; cancelled: number; chance: number; position: number; free: number };

async function mayTrade(q: Q, userId: string, event: Row, spend: number): Promise<void> {
  const now = Date.now();
  if (event.status !== 'open' || now < +new Date(event.opens_at)) throw new Refuse('closed', event.status === 'paused' ? 'Trading is paused on this question.' : 'Trading has ended on this question.');
  if (now >= +new Date(event.closes_at)) throw new Refuse('closed', 'Trading has ended on this question.');
  if (event.halt_until && now < +new Date(event.halt_until)) throw new Refuse('halted', 'The price moved very fast, so trading is resting for a moment.');
  const p = await one<Row>('select settings, frozen_reason, max_position from profiles where user_id=$1', [userId], q);
  if (!p) throw new Refuse('profile', 'Sign in first.');
  if (p.frozen_reason) throw new Refuse('frozen', 'Trading is off on your account while we look into something. You can write to the desk.');
  if (p.settings.break_until && now < +new Date(p.settings.break_until)) throw new Refuse('break', `You asked for a break until ${new Date(p.settings.break_until).toISOString().slice(0, 10)}.`);
  if (await one('select 1 from conflicts where user_id=$1 and event_id=$2', [userId, event.id], q)) throw new Refuse('conflict', 'You told us you’re too close to this one to trade it.');
  if (p.settings.daily_limit && spend > 0) {
    const used = (await one<Row>(`select coalesce(sum(case when buyer=$1 then price*qty else (100-price)*qty end),0)::bigint n from trades where (buyer=$1 or seller=$1) and at >= date_trunc('day', now())`, [userId], q))!.n;
    if (used + spend > p.settings.daily_limit) throw new Refuse('daily_limit', `That would pass the daily limit you set (${Number(p.settings.daily_limit).toLocaleString('en')} cowries).`);
  }
}

export async function placeOrder(userId: string, a: Ask): Promise<Placed> {
  if (a.key) { const o = await one<Row>('select * from orders where user_id=$1 and client_id=$2', [userId, a.key]); if (o) return { order: o, fills: [], filled: o.filled, spent: 0, average: null, resting: o.remaining, cancelled: 0, chance: 0, position: 0, free: 0 }; }
  const m0 = await one<Row>('select event_id from markets where id=$1', [a.market]); if (!m0) throw new Refuse('not_found', 'That answer isn’t here.');
  return tx(async (q) => {
    const s = await load(q, m0.event_id, [userId]), { book, event, markets } = s, i = markets.findIndex((m) => m.id === a.market);
    if (!book.cash.has(userId)) throw new Refuse('profile', 'Sign in first.');
    // buying No is selling Yes, and selling your No is buying Yes back
    const closing = a.action === 'sell' || !!a.close_only, side = ((a.side === 'yes' ? 1 : -1) * (a.action === 'sell' ? -1 : 1)) as Side;
    const price = a.price === undefined ? undefined : a.side === 'yes' ? a.price : 100 - a.price;
    const mine = await one<Row>('select max_position from profiles where user_id=$1', [userId], q); if (mine?.max_position) book.maxPos = mine.max_position;
    const tif = price === undefined ? 'ioc' : a.tif ?? 'gtc', type = price === undefined ? 'market' : 'limit';
    const expires = tif === 'gtd' ? new Date(a.expires ?? '') : null; if (tif === 'gtd' && (!expires || isNaN(+expires) || +expires <= Date.now())) throw new Refuse('expires', 'Pick a time in the future for this order to end.');
    // an order without a price can't chase the market more than 15 points
    const c = chances(book.house)[i] * 100, guard = price ?? (side === 1 ? Math.min(99, Math.ceil(c) + 15) : Math.max(1, Math.floor(c) - 15));
    const o = await one<Row>(`insert into orders(user_id, event_id, market_id, side, price, qty, budget, type, tif, post_only, reduce_only, expires_at, client_id, via, status) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'open') returning *`,
      [userId, event.id, a.market, side, price ?? null, a.shares ?? null, a.cowries ?? null, type, tif, !!a.post_only, closing, expires, a.key ?? null, a.via ?? 'web'], q);
    const r = book.place({ id: String(o!.id), user: userId, market: i, side, qty: a.shares, budget: a.cowries, limit: guard, tif: price === undefined ? 'ioc' : tif === 'gtd' ? 'gtc' : tif, postOnly: a.post_only, reduceOnly: closing, seq: o!.id });
    await mayTrade(q, userId, event, closing ? 0 : r.spent);
    for (const id of r.cancelled) { await q.query(`update orders set status='cancelled', reason='your newer order crossed it', done_at=now() where id=$1`, [id]); s.before.orders.delete(id); }
    book.orders = book.orders.filter((x) => !r.cancelled.includes(x.id));
    await q.query(`update orders set filled=$2, remaining=$3, status=$4, done_at=case when $4='open' then null else now() end where id=$1`, [o!.id, r.filled, r.resting, r.resting ? 'open' : r.filled ? 'filled' : 'cancelled']);
    s.before.orders.delete(String(o!.id));
    const moved = markets.map((m) => m.chance);
    await save(s, r.fills, String(o!.id));
    await wake(q, s, r.fills, moved, userId);
    const own = r.fills.filter((f) => f.takerOrder === String(o!.id)), per = (p: number) => (side === 1 ? p : 100 - p);
    return { order: { ...o, filled: r.filled, remaining: r.resting }, fills: own.map((f) => ({ price: per(f.price), shares: f.qty })), filled: r.filled, spent: r.spent, average: r.filled ? r.spent / r.filled : null, resting: r.resting, cancelled: r.cancelled.length, chance: markets[i].chance, position: book.p(userId, i).n, free: book.available(userId) };
  });
}

// Everything a price change sets off: makers told, alerts fired, the circuit breaker.
async function wake(q: Q, s: Loaded, fills: Fill[], moved: number[], by: string): Promise<void> {
  const { event, markets } = s, made = new Map<string, { qty: number; sum: number; m: number; side: Side }>();
  for (const f of fills) for (const [u, side] of [[f.buyer, 1], [f.seller, -1]] as [string, Side][]) if (u !== HOUSE && u !== by) { const k = u + f.market, v = made.get(k) ?? { qty: 0, sum: 0, m: f.market, side }; v.qty += f.qty; v.sum += (side === 1 ? f.price : 100 - f.price) * f.qty; made.set(k, v); }
  for (const [k, v] of made) { const u = k.slice(0, -String(v.m).length); await notify(q, u, 'fill', `Your order traded: ${v.qty} ${v.side === 1 ? 'Yes' : 'No'} at ${(v.sum / v.qty).toFixed(0)}`, event.kind === 'binary' ? event.short : `${event.short} ${markets[v.m].label}`, '/q/' + event.slug); }
  if (!fills.length) return;
  for (let i = 0; i < markets.length; i++) { const c = markets[i].chance * 100, was = moved[i] * 100; if (Math.abs(c - was) < 0.05) continue;
    for (const a of await many<Row>('update alerts set fired_at=now() where market_id=$1 and fired_at is null and ((above and chance <= $2::float8) or (not above and chance >= $2::float8)) returning *', [markets[i].id, c], q)) await notify(q, a.user_id, 'alert', `${event.kind === 'binary' ? event.short : markets[i].label + ': ' + event.short} is now ${Math.round(c)}%`, `You asked to hear when it went ${a.above ? 'above' : 'below'} ${a.chance}%.`, '/q/' + event.slug);
    const five = await one<Row>(`select chance from prices where market_id=$1 and at <= now() - interval '5 minutes' order by at desc limit 1`, [markets[i].id], q);
    if (five && Math.abs(c - five.chance * 100) >= 35) { await q.query(`update events set halt_until = now() + interval '3 minutes' where id=$1 and (halt_until is null or halt_until < now())`, [event.id]); await tell(q, { t: 'event', e: event.id, d: { halt: true } }); } }
}

export async function cancelOrder(userId: string, orderId: number, reason = 'you cancelled it', status: 'cancelled' | 'expired' = 'cancelled'): Promise<Row> {
  const o0 = await one<Row>('select event_id, status from orders where id=$1 and user_id=$2', [orderId, userId]); if (!o0) throw new Refuse('not_found', 'That order isn’t here.');
  return tx(async (q) => { const s = await load(q, o0.event_id, [userId]), o = s.book.orders.find((x) => x.id === String(orderId)); if (!o) throw new Refuse('done', 'That order is already finished.');
    s.book.orders = s.book.orders.filter((x) => x !== o); s.before.orders.delete(o.id); const r = await one<Row>('update orders set status=$2, reason=$3, remaining=0, done_at=now() where id=$1 returning *', [orderId, status, reason], q); await save(s, [], 'cancel:' + orderId); return r!; });
}
export async function cancelAll(q: Q, eventId: number, reason: string): Promise<number> {
  const s = await load(q, eventId, []), users = [...new Set(s.book.orders.map((o) => o.user))], n = s.book.orders.length; if (!n) return 0;
  s.book.orders = []; s.before.orders.clear(); users.forEach((u) => s.users.add(u)); await q.query(`update orders set status='cancelled', reason=$2, remaining=0, done_at=now() where event_id=$1 and status='open'`, [eventId, reason]); await save(s, [], 'close:' + eventId); return n;
}
export { mayTrade, wake };
