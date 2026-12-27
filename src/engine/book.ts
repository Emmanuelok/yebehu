// One question's whole market in memory: orders, positions, cash. Nothing here touches the database,
// so every rule can be tested by brute force. All amounts are whole cowries; a right share pays 100.
import { type House, ask, bid, depthUp, depthDown } from './house.ts';

export const HOUSE = '~house';
export type Side = 1 | -1; // +1 buys Yes, -1 sells Yes (which is the same as buying No at 100 - price)
export type Order = { id: string; user: string; market: number; side: Side; price: number; left: number; seq: number };
export type Pos = { n: number; cost: number; realized: number };
export type Fill = { market: number; price: number; qty: number; buyer: string; seller: string; taker: Side; maker: string | null; takerOrder: string | null };
export type Req = {
  id: string; user: string; market: number; side: Side; qty?: number; budget?: number; limit?: number;
  tif?: 'gtc' | 'ioc' | 'fok'; postOnly?: boolean; reduceOnly?: boolean; seq: number;
};
export type Outcome = { fills: Fill[]; cancelled: string[]; resting: number; filled: number; spent: number };
export class Refuse extends Error { code: string; constructor(code: string, message: string) { super(message); this.code = code; } }

export class Book {
  house: House; orders: Order[]; pos = new Map<string, Pos>(); cash = new Map<string, number>();
  reservedElsewhere = new Map<string, number>(); // what the same person has tied up in other questions
  escrow: number[]; maxPos: number; halfBook = false;
  constructor(o: { house: House; orders?: Order[]; escrow?: number[]; maxPos?: number }) {
    this.house = o.house; this.orders = o.orders ?? []; this.escrow = o.escrow ?? o.house.start.map(() => 0); this.maxPos = o.maxPos ?? 5000;
  }
  key = (u: string, m: number) => u + '|' + m;
  p(u: string, m: number): Pos { const k = this.key(u, m); let v = this.pos.get(k); if (!v) this.pos.set(k, (v = { n: 0, cost: 0, realized: 0 })); return v; }

  // cowries that must stay free so every resting order of this person can fill
  reserve(u: string, m: number): number {
    const n = this.p(u, m).n; let a = 0, b = 0;
    for (const o of this.orders) if (o.user === u && o.market === m && o.left > 0) { if (o.side === 1) b += o.price * o.left; else a += (100 - o.price) * o.left; }
    return Math.max(0, a - 100 * Math.max(0, n)) + Math.max(0, b - 100 * Math.max(0, -n));
  }
  reserved(u: string): number { let s = this.reservedElsewhere.get(u) ?? 0; const seen = new Set<number>(); for (const o of this.orders) if (o.user === u && !seen.has(o.market)) { seen.add(o.market); s += this.reserve(u, o.market); } return s; }
  available(u: string): number { return (this.cash.get(u) ?? 0) - this.reserved(u); }

  private move(u: string, m: number, side: Side, d: number, price: number): number {
    const p = this.p(u, m), per = side === 1 ? price : 100 - price; // cost of one share on this side
    const held = side === 1 ? Math.max(0, -p.n) : Math.max(0, p.n), c = Math.min(d, held);
    if (c > 0) { const part = c === held ? p.cost : Math.round((p.cost * c) / held); p.realized += c * (100 - per) - part; p.cost -= part; }
    p.cost += per * (d - c); p.n += side * d;
    const cash = -per * d + 100 * c;
    this.cash.set(u, (this.cash.get(u) ?? 0) + cash);
    return cash;
  }
  fill(f: Fill): void {
    const x = this.move(f.buyer, f.market, 1, f.qty, f.price), y = this.move(f.seller, f.market, -1, f.qty, f.price);
    this.escrow[f.market] -= x + y;
    if (f.buyer === HOUSE) this.house.sold[f.market] -= f.qty;
    if (f.seller === HOUSE) this.house.sold[f.market] += f.qty;
  }

  best(m: number, side: Side, skip?: string): Order | null { // best resting order that a `side` taker would meet
    let b: Order | null = null;
    for (const o of this.orders) { if (o.market !== m || o.side === side || o.left <= 0 || o.user === skip) continue; if (!b || (side === 1 ? o.price < b.price : o.price > b.price) || (o.price === b.price && o.seq < b.seq)) b = o; }
    return b;
  }

  // Plan and carry out one order. Throws Refuse and leaves the caller to roll back if it can't stand.
  place(r: Req): Outcome {
    const { user, market: m, side } = r, tif = r.tif ?? 'gtc', out: Outcome = { fills: [], cancelled: [], resting: 0, filled: 0, spent: 0 };
    let qty = r.qty ?? Infinity, budget = r.budget ?? Infinity;
    if (r.limit !== undefined && !(Number.isInteger(r.limit) && r.limit >= 1 && r.limit <= 99)) throw new Refuse('price', 'A price runs from 1 to 99.');
    if (qty !== Infinity && !(Number.isInteger(qty) && qty > 0)) throw new Refuse('quantity', 'Choose a whole number of shares.');
    if (qty === Infinity && budget === Infinity) throw new Refuse('quantity', 'Say how many shares, or how much to spend.');
    const n0 = this.p(user, m).n;
    if (r.reduceOnly) { const can = side === 1 ? Math.max(0, -n0) : Math.max(0, n0); if (!can) throw new Refuse('nothing_to_close', 'You hold nothing here to sell.'); qty = Math.min(qty, can); }
    const lim = r.limit ?? (side === 1 ? 99 : 1), ok = (p: number) => (side === 1 ? p <= lim : p >= lim), per = (p: number) => (side === 1 ? p : 100 - p);
    // your own orders never trade with each other: the older one is taken away
    for (const o of this.orders) if (o.user === user && o.market === m && o.side !== side && o.left > 0 && ok(o.price)) { o.left = 0; out.cancelled.push(o.id); }
    let guard = 0;
    while (qty > 0 && guard++ < 5000) {
      const o = this.best(m, side, user), h = side === 1 ? ask(this.house, m) : bid(this.house, m);
      const mine = o && ok(o.price) ? o.price : null, theirs = h !== null && ok(h) ? h : null;
      if (mine === null && theirs === null) break;
      if (r.postOnly) throw new Refuse('would_trade', 'That price would trade at once, so it was not placed.');
      const useOrder = mine !== null && (theirs === null || (side === 1 ? mine <= theirs : mine >= theirs));
      const price = useOrder ? mine! : theirs!, room = useOrder ? o!.left : side === 1 ? depthUp(this.house, m, price) : depthDown(this.house, m, price);
      const d = Math.min(qty, room, Math.floor((budget - out.spent) / per(price)));
      if (d <= 0) break;
      const other = useOrder ? o!.user : HOUSE;
      const f: Fill = { market: m, price, qty: d, buyer: side === 1 ? user : other, seller: side === 1 ? other : user, taker: side, maker: useOrder ? o!.id : null, takerOrder: r.id };
      if (useOrder) o!.left -= d;
      this.fill(f); out.fills.push(f); out.filled += d; out.spent += per(price) * d; qty -= d;
    }
    if (tif === 'fok' && qty !== Infinity && qty > 0) throw new Refuse('not_all', 'Not enough on offer to fill the whole order.');
    if (r.limit !== undefined && tif === 'gtc' && qty !== Infinity && qty > 0) { this.orders.push({ id: r.id, user, market: m, side, price: r.limit, left: qty, seq: r.seq }); out.resting = qty; }
    if (!out.filled && !out.resting) throw new Refuse('no_fill', budget !== Infinity ? 'That is less than one share costs.' : 'Nobody is offering that price right now.');
    if (Math.abs(this.p(user, m).n) > this.maxPos && Math.abs(this.p(user, m).n) > Math.abs(n0)) throw new Refuse('position_limit', `One person can hold at most ${this.maxPos.toLocaleString('en')} shares of one answer.`);
    if (this.available(user) < 0) throw new Refuse('cowries', 'You don’t have enough free cowries for that.');
    out.fills.push(...this.sweep());
    return out;
  }

  // On a question with several answers, one trade moves every price. Resting orders the house can now meet are filled at their own price.
  sweep(): Fill[] {
    const fills: Fill[] = [];
    for (let guard = 0; guard < 2000; guard++) {
      let hit = false;
      for (let m = 0; m < this.house.start.length; m++) for (const side of [1, -1] as Side[]) {
        const o = this.best(m, side); if (!o) continue; // side = what the house does
        const d = Math.min(o.left, side === 1 ? depthDown(this.house, m, o.price) : depthUp(this.house, m, o.price));
        if (d <= 0) continue;
        o.left -= d; const f: Fill = { market: m, price: o.price, qty: d, buyer: side === 1 ? HOUSE : o.user, seller: side === 1 ? o.user : HOUSE, taker: side, maker: o.id, takerOrder: null };
        this.fill(f); fills.push(f); hit = true;
      }
      if (!hit) break;
    }
    return fills;
  }

  // two people agree a price between themselves; the house stays out of it
  direct(buyer: string, seller: string, m: number, price: number, qty: number): Fill {
    const f: Fill = { market: m, price, qty, buyer, seller, taker: 1, maker: null, takerOrder: null };
    this.fill(f);
    for (const u of [buyer, seller]) { if (this.available(u) < 0) throw new Refuse('cowries', 'One of you doesn’t have enough free cowries.'); if (Math.abs(this.p(u, m).n) > this.maxPos) throw new Refuse('position_limit', 'That would pass the limit for one person.'); }
    return f;
  }
}
