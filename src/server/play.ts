import { createHash, randomBytes } from 'node:crypto';
import { many, one, run, tx, type Q, type Row } from './db.ts';
import { balance, post } from './ledger.ts';
import { depth } from './reads.ts';
import { load, mayTrade, placeOrder, Refuse, save, wake, type Placed } from './trade.ts';
import { notify } from './notify.ts';
import { tell } from './live.ts';
import { worthSql } from './people.ts';

const code = (n = 8) => randomBytes(12).toString('base64url').replace(/[-_]/g, '').slice(0, n).toLowerCase();
const text = (v: unknown, max: number, min = 1, what = 'That') => { const s = String(v ?? '').trim(); if (s.length < min) throw new Refuse('short', `${what} is too short.`); return s.slice(0, max); };
const https = (v: unknown, need = false): string | null => { const s = String(v ?? '').trim(); if (!s && !need) return null; let u: URL; try { u = new URL(s); } catch { throw new Refuse('source', 'That address doesn’t look right.'); } if (u.protocol !== 'https:' || u.username) throw new Refuse('source', 'Use an address that starts with https://.'); return u.toString().slice(0, 500); };
const openEvent = async (id: number) => { const e = await one<Row>('select * from events where id=$1', [id]); if (!e || e.status === 'draft') throw new Refuse('not_found', 'That question isn’t here.'); return e; };
const marketOf = async (id: number) => { const m = await one<Row>('select m.*, e.slug, e.short, e.kind, e.status, e.closes_at from markets m join events e on e.id=m.event_id where m.id=$1', [id]); if (!m) throw new Refuse('not_found', 'That answer isn’t here.'); return m; };

// ---- your own number
export async function forecast(userId: string, marketId: number, chance: number, words?: string): Promise<Row> {
  if (!Number.isInteger(chance) || chance < 1 || chance > 99) throw new Refuse('chance', 'Pick a number from 1 to 99.'); const m = await marketOf(marketId); if (m.status !== 'open' || +new Date(m.closes_at) < Date.now()) throw new Refuse('closed', 'This question has closed.');
  const last = await one<Row>('select id, at from forecasts where user_id=$1 and market_id=$2 order by at desc limit 1', [userId, marketId]);
  if (last && Date.now() - +new Date(last.at) < 60000) await run('update forecasts set chance=$2, market_chance=$3, note=coalesce($4,note) where id=$1', [last.id, chance, m.chance, words?.slice(0, 280) ?? null]);
  else await run('insert into forecasts(user_id, market_id, event_id, chance, market_chance, note) values ($1,$2,$3,$4,$5,$6)', [userId, marketId, m.event_id, chance, m.chance, words?.slice(0, 280) ?? null]);
  return { chance, market: Math.round(m.chance * 1000) / 10, ...(await stake(userId, marketId, chance)) };
}
// How much would fit that number? A quarter of the full Kelly stake: small enough to be wrong many times.
export async function stake(userId: string, marketId: number, chance: number): Promise<{ side: 'yes' | 'no' | null; price: number | null; shares: number; cowries: number; gain: number }> {
  const m = await marketOf(marketId), d = await depth(m.event_id, marketId, 3), free = (await balance(userId)).free, p = chance / 100, y = d.ask, n = d.bid === null ? null : 100 - d.bid;
  const go = (side: 'yes' | 'no', price: number, q: number) => { const f = Math.max(0, (q - price / 100) / (1 - price / 100)) * 0.25, shares = Math.min(500, Math.floor((free * f) / price)); return { side, price, shares, cowries: shares * price, gain: shares * (100 - price) }; };
  if (y !== null && p * 100 > y) return go('yes', y, p); if (n !== null && (1 - p) * 100 > n) return go('no', n, 1 - p); return { side: null, price: null, shares: 0, cowries: 0, gain: 0 };
}

// ---- talk, with sources
export async function say(userId: string, b: Row): Promise<Row> {
  const e = await openEvent(Number(b.event)), body = text(b.body, 1200, 2, 'Your message'), url = https(b.source_url), stance = Math.sign(Number(b.stance) || 0);
  const bad = await one<Row>('select frozen_reason from profiles where user_id=$1', [userId]); if (bad?.frozen_reason) throw new Refuse('frozen', 'Posting is off on your account for now.');
  let parent: Row | null = null; if (b.parent) { parent = await one<Row>('select * from posts where id=$1 and event_id=$2', [b.parent, e.id]); if (!parent) throw new Refuse('not_found', 'That message isn’t here.'); }
  return tx(async (q) => { const p = (await one<Row>('insert into posts(event_id, user_id, parent_id, stance, body, source_url) values ($1,$2,$3,$4,$5,$6) returning id, at', [e.id, userId, parent ? parent.parent_id ?? parent.id : null, stance, body, url], q))!;
    await q.query('update events set comments=comments+1 where id=$1', [e.id]); await tell(q, { t: 'post', e: e.id, d: { id: p.id } }); if (parent && parent.user_id !== userId) await notify(q, parent.user_id, 'post', `A reply on ${e.short}`, body.slice(0, 140), `/q/${e.slug}#talk`); return p; });
}
export const like = (userId: string, postId: number) => tx(async (q) => { const n = await run('insert into post_votes(post_id, user_id) select id, $2 from posts where id=$1 and user_id<>$2 on conflict do nothing', [postId, userId], q); if (!n) await q.query('delete from post_votes where post_id=$1 and user_id=$2', [postId, userId]); return (await one<Row>('update posts set score=(select count(*) from post_votes where post_id=$1) where id=$1 returning score', [postId], q)) ?? { score: 0 }; });
export async function unsay(userId: string, postId: number): Promise<void> { const n = await run(`update posts set hidden='removed by its writer' where id=$1 and user_id=$2 and hidden is null`, [postId, userId]); if (!n) throw new Refuse('not_found', 'That message isn’t yours.'); }
export async function report(userId: string, b: Row): Promise<void> { await run('insert into reports(post_id, event_id, user_id, reason) values ($1,$2,$3,$4)', [b.post ?? null, b.event ?? null, userId, text(b.reason, 400, 4, 'The reason')]); if (b.post && (await one<Row>(`select count(distinct user_id)::int n from reports where post_id=$1 and status='open'`, [b.post]))!.n >= 3) await run(`update posts set hidden='waiting for the desk' where id=$1 and hidden is null`, [b.post]); }

// ---- watching
export async function watch(userId: string, eventId: number, on: boolean): Promise<void> { await openEvent(eventId); await run(on ? 'insert into watches(user_id, event_id) values ($1,$2) on conflict do nothing' : 'delete from watches where user_id=$1 and event_id=$2', [userId, eventId]); }
export async function alert(userId: string, b: Row): Promise<Row> { const m = await marketOf(Number(b.market)), c = Number(b.chance); if (!Number.isInteger(c) || c < 1 || c > 99) throw new Refuse('chance', 'Pick a number from 1 to 99.'); if ((await one<Row>('select count(*)::int n from alerts where user_id=$1 and fired_at is null', [userId]))!.n >= 60) throw new Refuse('many', 'You can have 60 alerts at once.'); const now = m.chance * 100; if (Math.round(now) === c) throw new Refuse('same', 'It’s at that number now.'); return (await one<Row>('insert into alerts(user_id, market_id, above, chance) values ($1,$2,$3,$4) returning id, market_id, above, chance', [userId, m.id, c > now, c]))!; }
export const unalert = (userId: string, id: number) => run('delete from alerts where id=$1 and user_id=$2', [id, userId]);
export async function tooClose(userId: string, eventId: number, reason?: string): Promise<void> { if (await one('select 1 from positions where user_id=$1 and event_id=$2 and n<>0', [userId, eventId])) throw new Refuse('holding', 'Sell your shares first, then step aside.'); await run('insert into conflicts(user_id, event_id, reason) values ($1,$2,$3) on conflict do nothing', [userId, eventId, reason?.slice(0, 200) ?? null]); }

// ---- stands: friends, schools, towns
export async function makeGroup(userId: string, b: Row): Promise<Row> {
  const kind = String(b.kind); if (!['friends', 'school', 'town', 'work'].includes(kind)) throw new Refuse('kind', 'Pick friends, school, town or work.'); const name = text(b.name, 40, 3, 'The name');
  if ((await one<Row>('select count(*)::int n from groups where owner=$1', [userId]))!.n >= 10) throw new Refuse('many', 'You can start ten stands.');
  const slug = name.toLowerCase().normalize('NFKD').replace(/ɛ/g, 'e').replace(/ɔ/g, 'o').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) + '-' + code(4);
  return tx(async (q) => { const g = (await one<Row>('insert into groups(slug, name, kind, code, owner, about, colour, open) values ($1,$2,$3,$4,$5,$6,$7,$8) returning *', [slug, name, kind, code(8), userId, b.about ? String(b.about).slice(0, 160) : null, Math.max(0, Math.min(8, Number(b.colour) | 0)), !!b.open], q))!; await enter(q, g.id, userId); return g; });
}
async function enter(q: Q, groupId: number, userId: string): Promise<void> { // everyone starts level on the day they join
  const p = await one<Row>(`select round(w.worth - coalesce((select sum(x.amount) from ledger_entries x join ledger_tx t on t.id=x.tx join ledger_accounts a on a.id=x.account where a.kind='person' and a.ref=$1 and t.kind in ('welcome','refill','carry over')),0))::bigint n from (${worthSql}) w where w.user_id=$1`, [userId], q); await q.query('insert into group_members(group_id, user_id, base) values ($1,$2,$3) on conflict do nothing', [groupId, userId, p?.n ?? 0]);
}
export async function joinGroup(userId: string, key: string): Promise<Row> { const g = await one<Row>('select * from groups where code=$1 or (slug=$1 and open)', [key.trim().toLowerCase()]); if (!g) throw new Refuse('not_found', 'No stand has that code.'); if ((await one<Row>('select count(*)::int n from group_members where group_id=$1', [g.id]))!.n >= 5000) throw new Refuse('full', 'That stand is full.'); await tx((q) => enter(q, g.id, userId)); if (g.owner && g.owner !== userId) await tx(async (q) => { const p = await one<Row>('select handle from profiles where user_id=$1', [userId], q); await notify(q, g.owner, 'group', `${p?.handle} took a seat in ${g.name}`, '', '/stands/' + g.slug); }); return g; }
export async function leaveGroup(userId: string, id: number): Promise<void> { await run('delete from group_members where group_id=$1 and user_id=$2', [id, userId]); if (!(await one('select 1 from group_members where group_id=$1', [id]))) await run('delete from groups where id=$1 and not open', [id]); }

// ---- duels: two people, one agreed price, no house
const NEAR = 12;
export async function duel(userId: string, b: Row): Promise<Row> {
  const m = await marketOf(Number(b.market)), side = b.side === 'no' ? -1 : 1, own = Number(b.price), qty = Number(b.shares); if (!Number.isInteger(own) || own < 1 || own > 99 || !Number.isInteger(qty) || qty < 1 || qty > 1000) throw new Refuse('quantity', 'Pick a price from 1 to 99 and up to 1,000 shares.');
  const price = side === 1 ? own : 100 - own; if (Math.abs(price - m.chance * 100) > NEAR) throw new Refuse('far', `A duel has to be within ${NEAR} points of today’s chance.`); if ((await balance(userId)).free < own * qty) throw new Refuse('cowries', 'You don’t have enough free cowries for that.');
  let to: string | null = null; if (b.to) { const p = await one<Row>('select user_id from profiles where handle=$1 and not guest', [String(b.to).replace(/^@/, '').toLowerCase()]); if (!p) throw new Refuse('not_found', 'Nobody has that name.'); if (p.user_id === userId) throw new Refuse('self', 'You can’t duel yourself.'); to = p.user_id; }
  return tx(async (q) => { const d = (await one<Row>(`insert into duels(code, event_id, market_id, from_user, to_user, side, price, qty, words, expires_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9, least(now() + interval '3 days', $10)) returning *`, [code(9), m.event_id, m.id, userId, to, side, price, qty, b.words ? String(b.words).slice(0, 140) : null, m.closes_at], q))!; if (to) { const me = await one<Row>('select handle from profiles where user_id=$1', [userId], q); await notify(q, to, 'duel', `${me!.handle} wants a duel`, `${m.short}: you’d hold ${side === 1 ? 'No' : 'Yes'} at ${side === 1 ? 100 - price : price}.`, '/duel/' + d.code); } return d; });
}
export const readDuel = (c: string) => one<Row>(`select d.id, d.code, d.side, d.price, d.qty, d.words, d.status, d.expires_at, d.at, d.market_id, m.label, m.chance, m.result, e.id event_id, e.slug, e.short, e.title, e.kind, e.closes_at, e.status event_status, f.handle from_handle, f.name from_name, f.colour from_colour, t.handle to_handle, t.name to_name, t.colour to_colour from duels d join markets m on m.id=d.market_id join events e on e.id=d.event_id join profiles f on f.user_id=d.from_user left join profiles t on t.user_id=d.to_user where d.code=$1`, [c]);
export async function answerDuel(userId: string, c: string, yes: boolean): Promise<Row> {
  const d0 = await one<Row>('select * from duels where code=$1', [c]); if (!d0) throw new Refuse('not_found', 'That duel isn’t here.');
  return tx(async (q) => { const s = await load(q, d0.event_id, [userId, d0.from_user]), d = (await one<Row>('select * from duels where id=$1 for update', [d0.id], q))!; if (d.status !== 'open' || +new Date(d.expires_at) < Date.now()) throw new Refuse('over', 'That duel is no longer open.');
    if (d.from_user === userId) { if (yes) throw new Refuse('self', 'You can’t take your own duel.'); await q.query(`update duels set status='cancelled' where id=$1`, [d.id]); return { status: 'cancelled' }; } if (d.to_user && d.to_user !== userId) throw new Refuse('not_yours', 'That duel is for someone else.');
    if (!yes) { if (!d.to_user) throw new Refuse('not_yours', 'You can simply leave it.'); await q.query(`update duels set status='declined' where id=$1`, [d.id]); await notify(q, d.from_user, 'duel', 'Your duel was turned down', s.event.short, '/q/' + s.event.slug); return { status: 'declined' }; }
    const i = s.markets.findIndex((m) => m.id === d.market_id); if (Math.abs(d.price - s.markets[i].chance * 100) > NEAR + 3) throw new Refuse('far', 'The chance has moved too far since this duel was offered.'); const buyer = d.side === 1 ? d.from_user : userId, seller = d.side === 1 ? userId : d.from_user;
    await mayTrade(q, userId, s.event, d.qty * (d.side === 1 ? 100 - d.price : d.price)); await mayTrade(q, d.from_user, s.event, d.qty * (d.side === 1 ? d.price : 100 - d.price)); s.kind = 'duel'; s.users.add(userId).add(d.from_user);
    const f = s.book.direct(buyer, seller, i, d.price, d.qty), before = s.markets.map((m) => m.chance), ids = await save(s, [f], 'duel:' + d.id); await q.query(`update duels set status='on', to_user=$2, trade_id=$3 where id=$1`, [d.id, userId, ids[0]]); void before; const me = await one<Row>('select handle from profiles where user_id=$1', [userId], q); await notify(q, d.from_user, 'duel', `${me!.handle} took your duel`, s.event.short, '/duel/' + d.code); return { status: 'on' }; });
}
void wake;

// ---- combos: several picks, all must come in
export type Pick = { market: number; side: 'yes' | 'no' };
export async function priceCombo(picks: Pick[]): Promise<Row> {
  if (!Array.isArray(picks) || picks.length < 2 || picks.length > 8) throw new Refuse('picks', 'A combo takes 2 to 8 picks.'); const legs: Row[] = []; let odds = 1, fair = 1;
  for (const p of picks) { const m = await marketOf(Number(p.market)), e = await openEvent(m.event_id); if (e.status !== 'open' || +new Date(e.closes_at) < Date.now()) throw new Refuse('closed', `${e.short} has closed.`);
    for (const l of legs) { if (l.event === e.id) throw new Refuse('same', 'Two picks can’t come from the same question.'); const both = (e.tags as string[]).filter((t) => l.tags.includes(t)); if (both.length >= 2) throw new Refuse('linked', `${l.short} and ${e.short} move together, so they can’t share a combo.`); }
    const d = await depth(e.id, m.id, 2), price = p.side === 'yes' ? d.ask : d.bid === null ? null : 100 - d.bid; if (price === null) throw new Refuse('price', `There’s no price on ${e.short} right now.`); legs.push({ market: m.id, side: p.side, price, label: m.label, short: e.short, slug: e.slug, kind: e.kind, event: e.id, tags: e.tags }); odds *= price / 100; fair *= p.side === 'yes' ? m.chance : 1 - m.chance; }
  const times = Math.min(100, 1 / (odds * Math.pow(1.02, picks.length))); return { legs: legs.map(({ tags, ...l }) => l), chance: fair, times: Math.floor(times * 100) / 100, max: Math.min(2000, Math.floor(50000 / times)) };
}
export async function combo(userId: string, picks: Pick[], cowries: number, least?: number): Promise<Row> {
  const c = await priceCombo(picks); if (!Number.isInteger(cowries) || cowries < 10 || cowries > c.max) throw new Refuse('cowries', `Put in from 10 to ${c.max.toLocaleString('en')} cowries.`); if (least && c.times < least) throw new Refuse('moved', 'The prices moved. Look at the new payout first.');
  return tx(async (q) => { for (const l of c.legs) { const e = (await one<Row>('select * from events where id=$1', [l.event], q))!; await mayTrade(q, userId, e, 0); } if ((await balance(userId, q)).free < cowries) throw new Refuse('cowries', 'You don’t have enough free cowries for that.'); const payout = Math.floor(cowries * c.times);
    const x = (await one<Row>('insert into combos(user_id, legs, stake, payout, chance) values ($1,$2,$3,$4,$5) returning *', [userId, JSON.stringify(c.legs), cowries, payout, c.chance], q))!; await post(q, 'combo', String(x.id), [['person', userId, -cowries], ['mint', 'play', -(payout - cowries)], ['combo', x.id, payout]]); return x; });
}

// ---- ideas for questions
export async function idea(userId: string, b: Row): Promise<Row> { const n = (await one<Row>(`select count(*)::int n from ideas where user_id=$1 and at > now() - interval '1 day'`, [userId]))!.n; if (n >= 5) throw new Refuse('many', 'Five ideas a day is the limit.'); const r = (await one<Row>('insert into ideas(user_id, title, category, source_url, closes_at, detail) values ($1,$2,$3,$4,$5,$6) returning *', [userId, text(b.title, 160, 12, 'The question'), text(b.category, 20), https(b.source_url, true), b.closes_at && !isNaN(+new Date(b.closes_at)) ? new Date(b.closes_at) : null, b.detail ? String(b.detail).slice(0, 600) : null]))!; await run('insert into idea_votes(idea_id, user_id) values ($1,$2)', [r.id, userId]); return r; }
export const backIdea = (userId: string, id: number) => tx(async (q) => { if (!(await run('insert into idea_votes(idea_id, user_id) select id,$2 from ideas where id=$1 on conflict do nothing', [id, userId], q))) await q.query('delete from idea_votes where idea_id=$1 and user_id=$2', [id, userId]); return (await one<Row>('update ideas set votes=(select count(*) from idea_votes where idea_id=$1) where id=$1 returning votes', [id], q))!; });

// ---- keys for people who write their own programs
export const hashKey = (k: string) => createHash('sha256').update(k).digest('hex');
export async function makeKey(userId: string, name: string, scope: string): Promise<Row> { if (!['read', 'trade'].includes(scope)) throw new Refuse('scope', 'Pick read or trade.'); if ((await one<Row>('select count(*)::int n from api_keys where user_id=$1 and revoked_at is null', [userId]))!.n >= 5) throw new Refuse('many', 'Five keys is the limit.'); const k = 'yb_' + randomBytes(24).toString('base64url'); await run('insert into api_keys(user_id, name, hash, tail, scope) values ($1,$2,$3,$4,$5)', [userId, text(name, 40), hashKey(k), k.slice(-4), scope]); return { key: k }; }
export type { Placed }; export { placeOrder };
