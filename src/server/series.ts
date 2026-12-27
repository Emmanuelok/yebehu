import { many, one, run, type Row } from './db.ts';
import { createEvent } from './desk.ts';
import { filesReady, put } from './files.ts';
import { propose, type Result } from './settle.ts';

// Questions that open, close and settle themselves from one public source. The raw answer from the source is kept with each result.
const DAY = 864e5, iso = (t: number) => new Date(t).toISOString(), day = (t: number) => iso(t).slice(0, 10), startOf = (t: number) => Date.parse(day(t) + 'T00:00:00Z');
const nice = (t: number) => new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const erf = (x: number) => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
const cdf = (x: number, m: number, s: number) => 0.5 * (1 + erf((x - m) / (s * Math.SQRT2)));
async function json(url: string): Promise<any> { const r = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'yebehu-settlement' }, signal: AbortSignal.timeout(20000) }); if (!r.ok) throw new Error(`${new URL(url).host} said ${r.status}`); return r.json(); }
async function keep(name: string, data: unknown): Promise<{ snapshot_key?: string; snapshot_hash?: string }> { if (!filesReady()) return {}; const f = await put('proof', Buffer.from(JSON.stringify(data, null, 1)), 'application/json', { open: true, ext: 'json' }); void name; return { snapshot_key: f.key, snapshot_hash: f.sha256 }; }

export type Metar = { icaoId: string; obsTime: number; temp: number | null; wxString?: string | null; rawOb: string };
export const metarUrl = (id: string, hours: number, end?: number) => `https://aviationweather.gov/api/data/metar?ids=${id}&format=json&hours=${hours}` + (end ? `&date=${iso(end).slice(0, 16).replace(/[-:]/g, '').replace('T', '_')}` : '');
export const wet = (m: Metar) => /(^|\s)[-+]?(TS|SH)?(RA|DZ)/.test(m.wxString ?? '');
export function days(ms: Metar[]): Map<string, { high: number; rain: boolean; n: number; at: string }> { const o = new Map<string, { high: number; rain: boolean; n: number; at: string }>(); for (const m of ms) { if (m.temp === null || m.temp === undefined) continue; const d = day(m.obsTime * 1000), v = o.get(d) ?? { high: -99, rain: false, n: 0, at: '' }; v.n++; if (m.temp > v.high) { v.high = Math.round(m.temp); v.at = m.rawOb; } if (wet(m)) v.rain = true; o.set(d, v); } return o; }

const CITIES = [{ id: 'DGAA', city: 'Accra', where: 'Kotoka airport' }, { id: 'DGLE', city: 'Tamale', where: 'Tamale airport' }];
type Series = { name: string; make: (now: number) => Promise<void>; settle: (e: Row) => Promise<void> };
const weather = (c: (typeof CITIES)[number]): Series => ({
  name: 'heat-' + c.id,
  async make(now) {
    const d = startOf(now) + DAY, key = day(d); if (await one('select 1 from events where series=$1 and series_key=$2', [this.name, key])) return;
    const ms = (await json(metarUrl(c.id, 96))) as Metar[], past = [...days(ms)].filter(([k, v]) => k < day(now) && v.n >= 8).slice(0, 4); if (past.length < 2) throw new Error('not enough readings from ' + c.id);
    const mean = past.reduce((s, [, v]) => s + v.high, 0) / past.length, mid = Math.round(mean), cut = [mid - 1, mid, mid + 1, mid + 2], raw = [cdf(cut[0] - 0.5, mean, 1.15), ...[0, 1, 2].map((i) => cdf(cut[i] + 0.5, mean, 1.15) - cdf(cut[i] - 0.5, mean, 1.15)), 1 - cdf(cut[2] + 0.5, mean, 1.15)].map((x) => Math.max(0.02, x)), sum = raw.reduce((a, b) => a + b, 0);
    await createEvent({ slug: `${c.city.toLowerCase()}-top-temperature-${key}`, title: `How hot will ${c.city} get on ${nice(d)}?`, short: `How hot will ${c.city} get on ${nice(d)}?`, word: `${mid}°`, kind: 'exclusive', category: 'Weather', tags: [c.city, 'Daily'], outcomes: [`${cut[0] - 1}°C or less`, `${cut[0]}°C`, `${cut[1]}°C`, `${cut[2]}°C`, `${cut[2] + 1}°C or more`].map((label, i) => ({ label, start: raw[i] / sum })), closes_at: iso(d + 12 * 36e5), resolve_by: iso(d + 3 * DAY), source_name: `Hourly airport weather reports for ${c.where} (${c.id}), Aviation Weather Center`, source_url: `https://aviationweather.gov/data/metar/?ids=${c.id}`, rules: `We take every routine weather report from ${c.where} between 00:00 and 23:59 GMT on ${nice(d)} and use the highest temperature in them, in whole degrees Celsius.`, void_rule: `Cancelled, and you get back what you paid, if fewer than eight reports with a temperature exist for that day.`, why: `The last ${past.length} days reached ${past.map(([, v]) => v.high + '°C').join(', ')}.`, start_reason: 'Set from the last few days’ highs.', b: 150, series: this.name, series_key: key, auto: { station: c.id, day: key, cuts: cut } }, 'clock');
  },
  async settle(e) {
    const d = Date.parse(e.auto.day + 'T00:00:00Z'); if (Date.now() < d + DAY + 45 * 6e4) return; const url = metarUrl(c.id, 26, d + DAY + 36e5), ms = ((await json(url)) as Metar[]).filter((m) => day(m.obsTime * 1000) === e.auto.day), v = days(ms).get(e.auto.day), mk = await many<Row>('select id from markets where event_id=$1 order by idx', [e.id]), proof = await keep(e.slug, ms);
    if (!v || v.n < 8) { if (Date.now() > d + 2 * DAY) await propose(e.id, { void: true }, { note: `Only ${v?.n ?? 0} reports with a temperature exist for that day.`, source_url: url, ...proof }, { auto: true }, 2); return; }
    const t = v.high, q = e.auto.cuts as number[], i = t < q[0] ? 0 : t === q[0] ? 1 : t === q[1] ? 2 : t === q[2] ? 3 : 4; await propose(e.id, Object.fromEntries(mk.map((m, j) => [m.id, j === i ? 'yes' : 'no'])) as Result, { note: `The highest temperature in ${v.n} reports was ${t}°C.`, source_url: url, quote: v.at, ...proof }, { auto: true }, 2);
  },
});
const rain: Series = {
  name: 'rain-DGAA',
  async make(now) {
    const d = startOf(now) + DAY, key = day(d); if (await one('select 1 from events where series=$1 and series_key=$2', [this.name, key])) return; const ms = (await json(metarUrl('DGAA', 168))) as Metar[], past = [...days(ms)].filter(([k, v]) => k < day(now) && v.n >= 8), wetDays = past.filter(([, v]) => v.rain).length; if (past.length < 3) throw new Error('not enough readings');
    await createEvent({ slug: `rain-in-accra-${key}`, title: `Will it rain at Accra’s airport on ${nice(d)}?`, short: `Will it rain in Accra on ${nice(d)}?`, word: 'RAIN', kind: 'binary', category: 'Weather', tags: ['Accra', 'Daily'], outcomes: [{ label: 'Yes', start: Math.min(0.9, (wetDays + 0.4) / (past.length + 2)) }], closes_at: iso(d), resolve_by: iso(d + 3 * DAY), source_name: 'Hourly airport weather reports for Kotoka (DGAA), Aviation Weather Center', source_url: 'https://aviationweather.gov/data/metar/?ids=DGAA', rules: `Yes wins if any routine weather report from Kotoka airport between 00:00 and 23:59 GMT on ${nice(d)} records rain or drizzle at the airport. Showers seen only in the distance don’t count.`, void_rule: 'Cancelled, and you get back what you paid, if fewer than eight reports exist for that day.', why: wetDays ? `It rained on ${wetDays} of the last ${past.length} days.` : `None of the last ${past.length} days had rain at the airport.`, start_reason: 'Set from the last few days.', b: 150, series: this.name, series_key: key, auto: { day: key } }, 'clock');
  },
  async settle(e) { const d = Date.parse(e.auto.day + 'T00:00:00Z'); if (Date.now() < d + DAY + 45 * 6e4) return; const url = metarUrl('DGAA', 26, d + DAY + 36e5), ms = ((await json(url)) as Metar[]).filter((m) => day(m.obsTime * 1000) === e.auto.day), m = (await one<Row>('select id from markets where event_id=$1', [e.id]))!, proof = await keep(e.slug, ms); if (ms.length < 8) { if (Date.now() > d + 2 * DAY) await propose(e.id, { void: true }, { note: `Only ${ms.length} reports exist for that day.`, source_url: url, ...proof }, { auto: true }, 2); return; } const hit = ms.find(wet); await propose(e.id, { [m.id]: hit ? 'yes' : 'no' }, { note: hit ? 'At least one report recorded rain at the airport.' : `None of the ${ms.length} reports recorded rain at the airport.`, source_url: url, quote: hit?.rawOb, ...proof }, { auto: true }, 2); },
};
const CB = 'https://api.exchange.coinbase.com/products/BTC-USD/candles';
const bitcoin: Series = {
  name: 'btc-daily',
  async make(now) {
    const today = startOf(now) + 18 * 36e5, at = now < today - 2 * 36e5 ? today : today + DAY, key = day(at); if (await one('select 1 from events where series=$1 and series_key=$2', [this.name, key])) return; const c = (await json(`${CB}?granularity=86400`)) as number[][], px = c.slice(0, 31).map((x) => x[4]), s = px[0]; if (!(s > 100)) throw new Error('no price'); const r = px.slice(0, -1).map((p, i) => Math.log(p / px[i + 1])), sd = Math.sqrt(r.reduce((a, x) => a + x * x, 0) / r.length), k = Math.round(s / 500) * 500, left = (at - now) / DAY;
    await createEvent({ slug: `bitcoin-above-${k}-${key}`, title: `Will Bitcoin be above $${k.toLocaleString('en')} at 6 PM GMT on ${nice(at)}?`, short: `Will Bitcoin be above $${k.toLocaleString('en')} on ${nice(at)}?`, word: 'BTC', kind: 'binary', category: 'Money', tags: ['Bitcoin', 'Daily'], outcomes: [{ label: 'Yes', start: Math.min(0.95, Math.max(0.05, cdf(Math.log(s / k) / (sd * Math.sqrt(left)), 0, 1))) }], closes_at: iso(at - 36e5), resolve_by: iso(at + 2 * DAY), source_name: 'Coinbase Exchange, Bitcoin in US dollars', source_url: 'https://www.coinbase.com/advanced-trade/spot/BTC-USD', rules: `We use the last trade of the one-minute candle that starts at 17:59 GMT on ${nice(at)}, as Coinbase Exchange publishes it. Yes wins if it is higher than $${k.toLocaleString('en')}.`, void_rule: 'Cancelled, and you get back what you paid, if Coinbase publishes no price for that minute within two days.', why: `Bitcoin stood near $${Math.round(s).toLocaleString('en')} when this opened. Its usual move in a day over the last month was about ${(sd * 100).toFixed(1)}%.`, start_reason: 'Set from today’s price and the last month’s daily moves.', b: 200, series: this.name, series_key: key, auto: { at, k } }, 'clock');
  },
  async settle(e) { const { at, k } = e.auto; if (Date.now() < at + 3 * 6e4) return; const url = `${CB}?granularity=60&start=${iso(at - 6e4)}&end=${iso(at)}`, c = (await json(url)) as number[][], x = c.find((r) => r[0] * 1000 === at - 6e4), m = (await one<Row>('select id from markets where event_id=$1', [e.id]))!; const proof = await keep(e.slug, c); if (!x) { if (Date.now() > at + 2 * DAY) await propose(e.id, { void: true }, { note: 'Coinbase published no price for that minute.', source_url: url, ...proof }, { auto: true }, 2); return; } await propose(e.id, { [m.id]: x[4] > k ? 'yes' : 'no' }, { note: `The price at 6 PM GMT was $${x[4].toLocaleString('en')}.`, source_url: url, quote: JSON.stringify(x), ...proof }, { auto: true }, 2); },
};
export const SERIES: Series[] = [...CITIES.map(weather), rain, bitcoin];
export async function runSeries(): Promise<Record<string, string>> {
  const out: Record<string, string> = {}; if (((await one<Row>(`select value from settings where key='series'`))?.value ?? 'on') === 'off') return { all: 'off' };
  for (const s of SERIES) { try { await s.make(Date.now()); out[s.name] = 'ok'; } catch (e: any) { out[s.name] = String(e.message).slice(0, 160); }
    for (const e of await many<Row>(`select * from events where series=$1 and status in ('open','paused','closed') and closes_at < now()`, [s.name])) try { await s.settle(e); } catch (x: any) { out[s.name] = 'settling: ' + String(x.message).slice(0, 160); } } return out;
}
void run;
