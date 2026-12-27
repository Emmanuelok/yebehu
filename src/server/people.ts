import { randomInt } from 'node:crypto';
import { many, one, run, tx, type Q, type Row } from './db.ts';
import { account, balance, post } from './ledger.ts';
import { Refuse } from './trade.ts';
import { notify } from './notify.ts';
import { audit } from './audit.ts';

export const START = 10000, GUEST = 2000, GIFT = 1000;
export const cleanHandle = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[ɛ]/g, 'e').replace(/[ɔ]/g, 'o').replace(/[^a-z0-9_]/g, '').slice(0, 20);
const taken = new Set(['admin', 'desk', 'yebehu', 'house', 'staff', 'support', 'help', 'official', 'ghana', 'gov', 'me', 'you']);

export async function ensureProfile(u: { id: string; name?: string | null; username?: string | null; isAnonymous?: boolean | null }): Promise<Row> {
  const have = await one<Row>('select * from profiles where user_id=$1', [u.id]); if (have) return have;
  return tx(async (q) => {
    await q.query('select pg_advisory_xact_lock(7002, hashtext($1))', [u.id]); const again = await one<Row>('select * from profiles where user_id=$1', [u.id], q); if (again) return again;
    const guest = !!u.isAnonymous; let base = guest ? 'guest' + randomInt(1000, 9999) : cleanHandle(u.username || u.name || '') || 'seat' + randomInt(1000, 9999); if (base.length < 3 || taken.has(base)) base += randomInt(100, 999);
    let handle = base; for (let i = 0; i < 20 && (await one('select 1 from profiles where handle=$1', [handle], q)); i++) handle = base.slice(0, 15) + randomInt(10, 99999);
    // a free seat in the stand, near the back; good calls move it forward
    const p = (await one<Row>('insert into profiles(user_id, handle, name, guest, seat_row, seat_col, colour) values ($1,$2,$3,$4,$5,$6,$7) returning *', [u.id, handle, guest ? 'Guest' : (u.name || handle).slice(0, 40), guest, 34 + randomInt(0, 12), randomInt(4, 116), randomInt(0, 8)], q))!;
    await account(q, 'person', u.id); await post(q, 'welcome', u.id, [['person', u.id, guest ? GUEST : START], ['mint', 'play', -(guest ? GUEST : START)]]); return p;
  });
}
// A guest who opens an account keeps everything: cowries, shares, orders, forecasts.
export async function carryOver(guestId: string, u: { id: string; name?: string | null; username?: string | null }): Promise<void> {
  const g = await one<Row>('select * from profiles where user_id=$1 and guest', [guestId]); if (!g) return; await ensureProfile(u);
  await tx(async (q) => {
    if (await one('select 1 from positions where user_id=$1 union select 1 from orders where user_id=$1', [u.id], q)) return; // only into a fresh account
    for (const e of await many<Row>('select distinct event_id from orders where user_id=$1 union select event_id from positions where user_id=$1 order by 1', [guestId], q)) await q.query('select pg_advisory_xact_lock(7001, $1)', [e.event_id]);
    const old = await balance(guestId, q), now = await balance(u.id, q); await q.query(`update ledger_accounts set reserved=0 where kind='person' and ref=$1`, [guestId]);
    // the guest's cowries come along and the welcome amount is topped up to the full one, not doubled
    await post(q, 'carry over', guestId, [['person', guestId, -old.cash], ['person', u.id, old.cash - Math.min(GUEST, now.cash)], ['mint', 'play', Math.min(GUEST, now.cash)]]); await q.query(`update ledger_accounts set reserved=$2 where kind='person' and ref=$1`, [u.id, old.reserved]);
    for (const t of ['orders', 'positions', 'forecasts', 'forecast_scores', 'watches', 'alerts', 'robots', 'combos', 'notes', 'group_members', 'conflicts']) await q.query(`update ${t} set user_id=$2 where user_id=$1`, [guestId, u.id]);
    await q.query('update trades set buyer=$2 where buyer=$1', [guestId, u.id]); await q.query('update trades set seller=$2 where seller=$1', [guestId, u.id]);
    await q.query('update profiles set realized=$2, volume=$3, trades=$4, seat_row=$5, seat_col=$6 where user_id=$1', [u.id, g.realized, g.volume, g.trades, g.seat_row, g.seat_col]); await q.query('update profiles set realized=0, volume=0, trades=0 where user_id=$1', [guestId]);
  });
}
// what someone is worth: free cowries + what their shares would fetch at today's chance
export const worthSql = `select a.ref user_id, a.cash + coalesce((select sum(case when p.n>0 then p.n*m.chance*100 else -p.n*(1-m.chance)*100 end) from positions p join markets m on m.id=p.market_id where p.user_id=a.ref and p.n<>0),0) + coalesce((select sum(stake) from combos c where c.user_id=a.ref and c.status='open'),0) worth from ledger_accounts a where a.kind='person'`;
export async function worth(userId: string, q?: Q): Promise<number> { return Math.round(Number((await one<Row>(`select worth from (${worthSql}) w where user_id=$1`, [userId], q))?.worth ?? 0)); }

// Out of cowries? One refill a week, so nobody is locked out.
export async function gift(userId: string): Promise<{ given: number }> {
  if ((await worth(userId)) >= GIFT) throw new Refuse('enough', `The weekly refill is for anyone with less than ${GIFT.toLocaleString('en')} cowries in all.`);
  return tx(async (q) => { await q.query('select pg_advisory_xact_lock(7002, hashtext($1))', [userId]); if (await one(`select 1 from ledger_tx where kind='refill' and ref=$1 and at > now() - interval '7 days'`, [userId], q)) throw new Refuse('soon', 'You had this week’s refill already.');
    await post(q, 'refill', userId, [['person', userId, GIFT], ['mint', 'play', -GIFT]]); await notify(q, userId, 'gift', `${GIFT.toLocaleString('en')} cowries refilled`, 'Next one in a week if you need it.', '/seat'); return { given: GIFT }; });
}
export async function editProfile(userId: string, b: Row): Promise<Row> {
  const p = (await one<Row>('select * from profiles where user_id=$1', [userId]))!, set: Row = {};
  if (b.handle !== undefined) { const h = cleanHandle(String(b.handle)); if (h.length < 3 || taken.has(h)) throw new Refuse('handle', 'Pick a name of 3 to 20 letters or numbers.'); if (h !== p.handle && (await one('select 1 from profiles where handle=$1', [h]))) throw new Refuse('handle', 'Someone has that name already.'); set.handle = h; }
  for (const [k, n] of [['name', 40], ['town', 40], ['school', 60], ['about', 200]] as const) if (b[k] !== undefined) set[k] = String(b[k]).trim().slice(0, n) || (k === 'name' ? p.name : null);
  if (b.public !== undefined) set.public = !!b.public; if (b.colour !== undefined) set.colour = Math.max(0, Math.min(8, Number(b.colour) | 0));
  if (b.settings) { const s = { ...p.settings }; const x = b.settings; for (const k of ['low_data', 'sound', 'still'] as const) if (x[k] !== undefined) s[k] = !!x[k]; if (x.notify) s.notify = { ...(s.notify ?? {}), ...Object.fromEntries(Object.entries(x.notify).map(([k, v]) => [k.slice(0, 20), !!v])) };
    // a lower limit or a break starts at once; a higher limit waits a day, a break can't be cut short
    if (x.daily_limit !== undefined) { const v = x.daily_limit ? Math.max(100, Number(x.daily_limit) | 0) : null; if (!s.daily_limit || (v && v <= s.daily_limit)) { s.daily_limit = v; delete s.next_limit; } else s.next_limit = { value: v, at: new Date(Date.now() + 864e5).toISOString() }; }
    if (x.break_days) { const until = Date.now() + Math.min(365, Math.max(1, Number(x.break_days) | 0)) * 864e5; if (!s.break_until || until > +new Date(s.break_until)) s.break_until = new Date(until).toISOString(); } set.settings = JSON.stringify(s); }
  const ks = Object.keys(set); if (ks.length) await run(`update profiles set ${ks.map((k, i) => `${k}=$${i + 2}`).join(',')} where user_id=$1`, [userId, ...ks.map((k) => set[k])]); return (await one<Row>('select * from profiles where user_id=$1', [userId]))!;
}
export async function removeAccount(userId: string): Promise<void> { // trades stay for the other side, without the name
  await tx(async (q) => { for (const e of await many<Row>(`select distinct event_id from orders where user_id=$1 and status='open' union select event_id from positions where user_id=$1 and n<>0 order by 1`, [userId], q)) await q.query('select pg_advisory_xact_lock(7001, $1)', [e.event_id]);
    const open = await one('select 1 from positions where user_id=$1 and n<>0', [userId], q); if (open || (await one(`select 1 from orders where user_id=$1 and status='open'`, [userId], q))) throw new Refuse('open', 'Sell your shares and cancel your orders first, so the other side of each trade stays whole.');
    const b = await balance(userId, q); if (b.cash) await post(q, 'closed', userId, [['person', userId, -b.cash], ['mint', 'play', b.cash]]); await audit(q, 'person', 'account closed', null, {}); await q.query('delete from orders where user_id=$1', [userId]); await q.query('update posts set body=\'(removed)\', hidden=\'account closed\', source_url=null where user_id=$1', [userId]); });
}
