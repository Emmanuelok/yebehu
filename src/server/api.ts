import { auth } from './auth.ts';
import { many, one, run, type Row } from './db.ts';
import * as desk from './desk.ts';
import { avatar } from './files.ts';
import { closeEvent, challenge, decide, propose } from './settle.ts';
import { editProfile, ensureProfile, gift } from './people.ts';
import * as play from './play.ts';
import * as reads from './reads.ts';
import { addRobot, replay, setRobot } from './robots.ts';
import { cancelOrder, placeOrder, Refuse } from './trade.ts';
import { verify } from './audit.ts';
import * as ai from './ai.ts';

export type Ctx = { req: Request; params: Record<string, string>; query: URLSearchParams; body: Row; user: Row | null; me: string; via: string };
type Route = { m: string; p: string; who: 'any' | 'read' | 'trade' | 'web' | 'desk'; say: string; run: (c: Ctx) => Promise<unknown>; fields?: string };
const R: Route[] = [];
const on = (m: string, p: string, who: Route['who'], say: string, run: Route['run'], fields?: string) => R.push({ m, p, who, say, run, fields });
const id = (v: unknown) => { const n = Number(v); if (!Number.isInteger(n) || n < 1) throw new Refuse('id', 'That number isn’t right.'); return n; }, num = (v: unknown) => (v === undefined || v === null || v === '' ? undefined : Number(v));
const slugId = async (s: string) => { const e = await reads.event(s); if (!e) throw new Refuse('not_found', 'That question isn’t here.'); return e; };

// anyone
on('GET', '/questions', 'any', 'List questions.', (c) => reads.events({ cat: c.query.get('category') ?? undefined, tag: c.query.get('tag') ?? undefined, q: c.query.get('q') ?? undefined, sort: c.query.get('sort') ?? undefined, status: c.query.get('status') ?? undefined, series: c.query.get('series') ?? undefined, limit: num(c.query.get('limit')), offset: num(c.query.get('offset')) }), 'category, tag, q, sort (hot, closing, new, volume, movers, settled), status (open, waiting, settled, all), limit, offset');
on('GET', '/questions/:slug', 'any', 'One question with its rules, source and answers.', (c) => slugId(c.params.slug));
on('GET', '/questions/:slug/book/:market', 'any', 'Prices on offer. People and the house are counted apart.', async (c) => reads.depth((await slugId(c.params.slug)).id, id(c.params.market), Math.min(40, num(c.query.get('rows')) ?? 14)), 'rows');
on('GET', '/questions/:slug/chart', 'any', 'Chance over time for each answer: [time, chance, cowries traded].', async (c) => reads.chart((await slugId(c.params.slug)).answers.map((m: Row) => m.id), c.query.get('span') ?? 'all'), 'span (1h, 6h, 1d, 1w, 1m, all)');
on('GET', '/questions/:slug/trades', 'any', 'Latest trades.', async (c) => reads.tape((await slugId(c.params.slug)).id, Math.min(200, num(c.query.get('limit')) ?? 40)), 'limit');
on('GET', '/questions/:slug/crowd', 'any', 'What people say the chance is, apart from the price.', async (c) => reads.crowd((await slugId(c.params.slug)).id));
on('GET', '/questions/:slug/talk', 'any', 'Reasons and sources people have posted.', async (c) => reads.talk((await slugId(c.params.slug)).id, c.me || null));
on('GET', '/questions/:slug/result', 'any', 'The result, its proof and any challenge.', async (c) => reads.settling((await slugId(c.params.slug)).id));
on('GET', '/leaders/:kind', 'any', 'Leaderboard: profit or calls.', (c) => reads.leaders(c.params.kind === 'calls' ? 'calls' : 'profit', Math.min(365, num(c.query.get('days')) ?? 30)), 'days');
on('GET', '/stands', 'any', 'Open stands, ranked by average profit since each person joined.', (c) => reads.groupBoard(c.query.get('kind') ?? undefined), 'kind');
on('GET', '/people/:handle', 'any', 'A person’s public record.', async (c) => { const p = await reads.person(c.params.handle); if (!p) throw new Refuse('not_found', 'Nobody has that name.'); return p; });
on('GET', '/log/check', 'any', 'Checks that the public log of results has not been changed.', verify);
on('GET', '/duels/:code', 'any', 'A duel.', async (c) => { const d = await play.readDuel(c.params.code); if (!d) throw new Refuse('not_found', 'That duel isn’t here.'); return d; });
on('POST', '/combo/price', 'any', 'What a combo would pay.', (c) => play.priceCombo(c.body.picks), 'picks: [{market, side}]');
on('GET', '/hello', 'any', '', async (c) => (await import('./me.ts')).meOf(c.req.headers));
on('POST', '/oops', 'any', '', async (c) => { if (await limited('oops:' + ip(c.req.headers), 20, 3600)) return { ok: true }; const b = c.body; console.error('page', String(b.at ?? '').slice(0, 200), String(b.say ?? '').slice(0, 300), String(b.where ?? '').slice(0, 900).replace(/\n\s*/g, ' < ')); return { ok: true }; });
// your own
on('GET', '/me', 'read', 'Your cowries, shares and orders.', async (c) => ({ handle: c.user!.handle, ...(await reads.portfolio(c.me)) }));
on('GET', '/me/ledger', 'read', 'Every cowry in and out.', (c) => reads.ledgerOf(c.me, 1000));
on('GET', '/me/questions/:slug', 'read', 'Everything of yours on one question.', async (c) => reads.mine(c.me, (await slugId(c.params.slug)).id));
on('GET', '/me/record', 'read', 'How your forecasts have done.', (c) => reads.track(c.me));
on('POST', '/orders', 'trade', 'Buy or sell. Give shares or cowries; leave out price to trade at once.', (c) => { const b = c.body; if (!['yes', 'no'].includes(b.side)) throw new Refuse('side', 'Pick yes or no.'); return placeOrder(c.me, { market: id(b.market), side: b.side, action: b.action === 'sell' ? 'sell' : 'buy', shares: num(b.shares), cowries: num(b.cowries), price: num(b.price), tif: b.tif, expires: b.expires, post_only: !!b.post_only, close_only: !!b.close_only, key: b.key ? String(b.key).slice(0, 80) : undefined, via: c.via }); }, 'market, side (yes, no), action (buy, sell), shares or cowries, price (1 to 99), tif (gtc, gtd, ioc, fok), expires, post_only, close_only, key');
on('DELETE', '/orders/:id', 'trade', 'Take back an order.', (c) => cancelOrder(c.me, id(c.params.id)));
on('DELETE', '/orders', 'trade', 'Take back every open order.', async (c) => { let n = 0; for (const o of await many<Row>(`select id from orders where user_id=$1 and status='open'`, [c.me])) { await cancelOrder(c.me, o.id).then(() => n++).catch(() => {}); } return { cancelled: n }; });
on('POST', '/forecasts', 'trade', 'Give your own chance for an answer.', (c) => play.forecast(c.me, id(c.body.market), Number(c.body.chance), c.body.note), 'market, chance (1 to 99), note');
on('GET', '/stake', 'read', 'The stake that would fit your number.', (c) => play.stake(c.me, id(c.query.get('market')), Math.min(99, Math.max(1, Number(c.query.get('chance'))))), 'market, chance');
on('POST', '/robots/replay', 'read', 'Play a rule back over past prices.', (c) => replay(c.body), 'market, kind, and the rule’s own fields');
// the site itself
const web = (m: string, p: string, run: Route['run']) => on(m, p, 'web', '', run);
web('POST', '/talk', (c) => play.say(c.me, c.body)); web('POST', '/talk/:id/like', (c) => play.like(c.me, id(c.params.id))); web('DELETE', '/talk/:id', (c) => play.unsay(c.me, id(c.params.id))); web('POST', '/reports', (c) => play.report(c.me, c.body));
web('POST', '/watch', (c) => play.watch(c.me, id(c.body.event), !!c.body.on)); web('GET', '/watch', async (c) => reads.events({ ids: (await many<Row>('select event_id from watches where user_id=$1', [c.me])).map((r) => r.event_id), status: 'all', sort: 'closing' }));
web('POST', '/alerts', (c) => play.alert(c.me, c.body)); web('DELETE', '/alerts/:id', (c) => play.unalert(c.me, id(c.params.id))); web('POST', '/aside', (c) => play.tooClose(c.me, id(c.body.event), c.body.reason));
web('POST', '/stands', (c) => play.makeGroup(c.me, c.body)); web('POST', '/stands/join', (c) => play.joinGroup(c.me, String(c.body.code ?? ''))); web('DELETE', '/stands/:id', (c) => play.leaveGroup(c.me, id(c.params.id)));
web('GET', '/duels', (c) => reads.myDuels(c.me)); web('GET', '/stands/mine', (c) => reads.groupsOf(c.me)); web('POST', '/duels', (c) => play.duel(c.me, c.body)); web('POST', '/duels/:code', (c) => play.answerDuel(c.me, c.params.code, !!c.body.yes)); web('POST', '/combos', (c) => play.combo(c.me, c.body.picks, Number(c.body.cowries), num(c.body.least)));
web('POST', '/robots', (c) => addRobot(c.me, c.body)); web('POST', '/robots/:id', (c) => setRobot(c.me, id(c.params.id), c.body.status === 'on' ? 'on' : c.body.status === 'paused' ? 'paused' : 'done')); web('GET', '/robots', (c) => many(`select r.*, m.label, m.chance, e.slug, e.short, e.kind event_kind, (select json_agg(l) from (select text, at from robot_log where robot_id=r.id order by id desc limit 6) l) log from robots r join markets m on m.id=r.market_id join events e on e.id=r.event_id where r.user_id=$1 order by r.status='done', r.id desc limit 60`, [c.me]));
web('GET', '/ideas', (c) => many(`select i.id, i.title, i.category, i.source_url, i.closes_at, i.detail, i.status, i.reply, i.votes, i.at, p.handle, e.slug, exists (select 1 from idea_votes v where v.idea_id=i.id and v.user_id=$1) backed from ideas i join profiles p on p.user_id=i.user_id left join events e on e.id=i.event_id order by i.status='open' desc, i.votes desc, i.id desc limit 100`, [c.me])); web('POST', '/ideas', (c) => play.idea(c.me, c.body)); web('POST', '/ideas/:id/back', (c) => play.backIdea(c.me, id(c.params.id)));
web('GET', '/notes', async (c) => { const n = await many('select id, kind, title, body, href, at, read_at from notes where user_id=$1 order by id desc limit 60', [c.me]); return { notes: n, unread: n.filter((x) => !x.read_at).length }; }); web('POST', '/notes/read', (c) => run('update notes set read_at=now() where user_id=$1 and read_at is null', [c.me]));
web('GET', '/profile', async (c) => c.user!); web('POST', '/profile', (c) => editProfile(c.me, c.body)); web('POST', '/gift', (c) => gift(c.me)); web('POST', '/challenge', (c) => challenge(c.me, id(c.body.event), c.body.wants, String(c.body.reason ?? ''), String(c.body.source_url ?? '')));
web('POST', '/avatar', async (c) => { const f = c.body.picture; if (!f || typeof f === 'string') throw new Refuse('picture', 'Pick a picture first.'); return { avatar: await avatar(c.me, Buffer.from(await (f as File).arrayBuffer())) }; });
web('GET', '/keys', (c) => many('select id, name, tail, scope, used_at, at from api_keys where user_id=$1 and revoked_at is null order by id desc', [c.me])); web('POST', '/keys', (c) => play.makeKey(c.me, c.body.name, c.body.scope)); web('DELETE', '/keys/:id', (c) => run('update api_keys set revoked_at=now() where id=$1 and user_id=$2', [id(c.params.id), c.me]));
web('POST', '/push', (c) => { const s = c.body; if (!/^https:\/\//.test(String(s.endpoint)) || !s.keys?.p256dh || !s.keys?.auth) throw new Refuse('push', 'This browser didn’t give a usable address for notices.'); return run('insert into push_subs(endpoint, user_id, keys) values ($1,$2,$3) on conflict (endpoint) do update set user_id=$2, keys=$3', [String(s.endpoint).slice(0, 600), c.me, JSON.stringify({ p256dh: s.keys.p256dh, auth: s.keys.auth })]); }); web('DELETE', '/push', (c) => run('delete from push_subs where user_id=$1', [c.me]));
web('POST', '/desk/claim', async (c) => { if (await limited('desk:' + c.me, 6, 3600)) throw new Refuse('slow', 'Too many tries. Wait an hour.'); return desk.claimDesk(c.me, String(c.body.code ?? '')); });
web('POST', '/ai/look', (c) => ai.secondLook(c.me, String(c.body.slug))); web('POST', '/ai/argue', (c) => ai.argue(c.me, String(c.body.slug), id(c.body.market), Math.min(99, Math.max(1, Number(c.body.chance) || 50)), String(c.body.why ?? ''))); web('POST', '/ai/words', (c) => ai.inWords(c.me, String(c.body.words ?? ''), Number(c.body.now) || 50));
// the desk
const d = (m: string, p: string, run: Route['run']) => on(m, p, 'desk', '', run);
d('GET', '/desk', () => desk.overview()); d('POST', '/desk/questions', (c) => desk.createEvent(c.body as any, c.me)); d('POST', '/desk/questions/:id', (c) => desk.editEvent(id(c.params.id), c.body, c.me)); d('POST', '/desk/questions/:id/status', (c) => desk.setStatus(id(c.params.id), c.body.to, c.me)); d('POST', '/desk/questions/:id/close', (c) => closeEvent(id(c.params.id), c.me));
d('POST', '/desk/questions/:id/result', (c) => propose(id(c.params.id), c.body.outcome, { note: String(c.body.note ?? ''), source_url: String(c.body.source_url ?? ''), quote: c.body.quote ? String(c.body.quote).slice(0, 600) : undefined }, { user: c.me }, Math.min(72, Math.max(1, Number(c.body.hours) || 12)))); d('POST', '/desk/disputes/:id', (c) => decide(c.me, id(c.params.id), !!c.body.uphold, String(c.body.reply ?? '')));
d('POST', '/desk/ideas/:id', (c) => desk.answerIdea(id(c.params.id), c.body, c.me)); d('POST', '/desk/posts/:id', (c) => desk.moderate(id(c.params.id), c.body.hide ? String(c.body.hide).slice(0, 120) : null, c.me)); d('POST', '/desk/people/:handle', (c) => desk.freeze(c.params.handle, c.body.reason ? String(c.body.reason).slice(0, 200) : null, c.me)); d('POST', '/desk/flags/:id', (c) => run('update flags set status=$2 where id=$1', [id(c.params.id), c.body.status === 'acted' ? 'acted' : 'cleared'])); d('GET', '/desk/ai', () => ai.aiSpent()); d('POST', '/desk/ai/draft', (c) => ai.draft(c.me, String(c.body.idea ?? ''))); d('POST', '/desk/ai/result', (c) => ai.readResult(c.me, String(c.body.slug))); d('GET', '/desk/log', () => many('select a.seq, a.at, coalesce(p.handle, a.actor) actor, a.action, a.ref, a.data, a.hash from audit a left join profiles p on p.user_id=a.actor order by a.seq desc limit 200'));

export const publicRoutes = () => R.filter((r) => r.say && ['any', 'read', 'trade'].includes(r.who)).map(({ m, p, who, say, fields }) => ({ method: m, path: '/api/v1' + p, who, say, fields }));

const find = (m: string, path: string) => { const a = path.split('/').filter(Boolean); for (const r of R) { if (r.m !== m) continue; const b = r.p.split('/').filter(Boolean); if (a.length !== b.length) continue; const params: Record<string, string> = {}; if (b.every((x, i) => (x[0] === ':' ? ((params[x.slice(1)] = decodeURIComponent(a[i])), true) : x === a[i]))) return { r, params }; } return null; };
export const ip = (h: Headers) => h.get('x-real-ip') ?? h.get('x-forwarded-for')?.split(',')[0].trim() ?? 'local';
export async function limited(key: string, max: number, seconds: number): Promise<boolean> { const slot = Math.floor(Date.now() / 1000 / seconds) * seconds; return (await one<Row>('insert into hits(key, slot) values ($1,$2) on conflict (key, slot) do update set n=hits.n+1 returning n', [key, slot]))!.n > max; }
const reply = (body: unknown, status = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(body ?? { ok: true }), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h } });
const bad = (code: string, message: string, status = 400) => reply({ error: { code, message } }, status);

export async function whoIs(h: Headers): Promise<{ user: Row; role: string | null; guest: boolean } | null> { const s = await auth.api.getSession({ headers: h }); if (!s) return null; const p = await ensureProfile(s.user as any); return { user: p, role: (s.user as any).role ?? null, guest: p.guest }; }
export async function handle(req: Request, path: string): Promise<Response> {
  const url = new URL(req.url), hit = find(req.method, path); if (!hit) return bad('not_found', 'There’s nothing at that address.', 404); const { r, params } = hit;
  try {
    let user: Row | null = null, role: string | null = null, via = 'web', keyed = false; const bearer = req.headers.get('authorization');
    if (bearer?.startsWith('Bearer yb_')) { const k = await one<Row>('update api_keys set used_at=now() where hash=$1 and revoked_at is null returning id, user_id, scope', [play.hashKey(bearer.slice(7).trim())]); if (!k) return bad('key', 'That key isn’t valid.', 401); if (r.who === 'web' || r.who === 'desk') return bad('scope', 'A key can’t do that.', 403); if (r.who === 'trade' && k.scope !== 'trade') return bad('scope', 'This key can only read.', 403); user = await one<Row>('select * from profiles where user_id=$1', [k.user_id]); via = 'api'; keyed = true; }
    else { const w = r.who === 'any' && !req.headers.get('cookie') ? null : await whoIs(req.headers); if (w) { user = w.user; role = w.role; } }
    if (r.who !== 'any' && !user) return bad('sign_in', 'Sign in first.', 401); if (r.who === 'desk' && role !== 'admin') return bad('desk', 'That’s for the desk.', 403);
    const write = req.method !== 'GET'; // a page on another site can't act for you
    if (write && !keyed && r.who !== 'any') { const o = req.headers.get('origin'), home = new URL(process.env.PUBLIC_URL ?? 'http://localhost:3000').origin; if (o !== home && !(process.env.NODE_ENV !== 'production' && o?.startsWith('http://localhost'))) return bad('origin', 'That has to come from the site itself.', 403); }
    const who = user?.user_id ?? ip(req.headers); if (await limited(`${write ? 'w' : 'r'}:${who}`, write ? 90 : 600, 60)) return bad('slow', 'That’s a lot at once. Give it a minute.', 429);
    let body: Row = {}; if (write && req.method !== 'DELETE') { const t = req.headers.get('content-type') ?? ''; if (Number(req.headers.get('content-length') ?? 0) > 7e6) return bad('big', 'That’s too big.', 413); if (t.includes('multipart/form-data')) body = Object.fromEntries((await req.formData()) as any); else if (t.includes('json')) body = (await req.json().catch(() => null)) ?? {}; if (typeof body !== 'object' || Array.isArray(body)) return bad('body', 'Send a JSON object.'); }
    const out = await r.run({ req, params, query: url.searchParams, body, user, me: user?.user_id ?? '', via }); return reply(out, 200, r.who === 'any' && !user && !write ? { 'cache-control': 'public, max-age=2, stale-while-revalidate=10' } : {});
  } catch (e: any) { if (e instanceof Refuse) return bad(e.code, e.message, e.code === 'not_found' ? 404 : 400); if (e?.code === '23514' || e?.code === '22P02' || e?.code === '22003') return bad('value', 'One of those values doesn’t fit.'); console.error('api', req.method, path, e); return bad('oops', 'Something went wrong on our side. Nothing was changed.', 500); }
}
