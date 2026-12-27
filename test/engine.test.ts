import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Book, HOUSE, Refuse, type Side } from '../src/engine/book.ts';
import { chance, chances, ask, bid, depthUp, depthDown, maxLoss, ladder, type House } from '../src/engine/house.ts';

const rng = (s: number) => () => ((s = (s * 48271) % 2147483647) / 2147483647);
const bin = (p = 0.5, b = 300): House => ({ b, rest: 1 - p, start: [p], sold: [0] });
const many = (ps: number[], b = 300): House => ({ b, rest: 0, start: ps, sold: ps.map(() => 0) });

test('house opens at the chance it is given', () => {
  assert.ok(Math.abs(chance(bin(0.37), 0) - 0.37) < 1e-9);
  const c = chances(many([0.5, 0.3, 0.2])); assert.ok(Math.abs(c[0] + c[1] + c[2] - 1) < 1e-9);
});
test('house quotes a price either side of its chance', () => {
  for (let p = 2; p <= 98; p++) { const h = bin(p / 100 + 0.003), a = ask(h, 0), b = bid(h, 0); assert.ok(a! > (p + 0.3) - 1e-6 || a === 99); if (b) assert.ok(b <= p + 0.3 + 1e-6 && b < a!); }
});
test('house never sells below its own marginal price', () => {
  const h = bin(0.4); for (const t of [41, 45, 60]) { const x = depthUp(h, 0, t); h.sold[0] = x; assert.ok(chance(h, 0) <= t / 100 + 1e-9); h.sold[0] = x + 1; assert.ok(chance(h, 0) > t / 100 - 1e-6); h.sold[0] = 0; }
  for (const t of [39, 30, 10]) { const x = depthDown(h, 0, t); h.sold[0] = -x; assert.ok(chance(h, 0) >= t / 100 - 1e-9); h.sold[0] = 0; }
});
test('ladder rows add up to the depth', () => { const h = bin(0.5), l = ladder(h, 0, 1, 8); assert.equal(l.reduce((s, r) => s + r.qty, 0), depthUp(h, 0, l.at(-1)!.price)); });
test('a buy and a sell back returns to the start, less the spread', () => {
  const b = new Book({ house: bin(0.5) }); b.cash.set('a', 10000);
  b.place({ id: '1', user: 'a', market: 0, side: 1, qty: 50, seq: 1, tif: 'ioc' }); assert.equal(b.p('a', 0).n, 50); assert.equal(b.escrow[0], 5000);
  b.place({ id: '2', user: 'a', market: 0, side: -1, qty: 50, seq: 2, tif: 'ioc' }); assert.equal(b.p('a', 0).n, 0); assert.equal(b.escrow[0], 0);
  assert.ok(b.cash.get('a')! <= 10000 && b.cash.get('a')! > 9800);
});
test('people come before the house at the same price', () => {
  const b = new Book({ house: bin(0.5) }); b.cash.set('a', 10000).set('b', 10000);
  const a0 = ask(b.house, 0)!;
  b.place({ id: 's', user: 'a', market: 0, side: -1, limit: a0, qty: 10, seq: 1 }); const r = b.place({ id: 't', user: 'b', market: 0, side: 1, qty: 10, seq: 2, tif: 'ioc' });
  assert.equal(r.fills[0].seller, 'a'); assert.equal(r.fills[0].price, a0);
});
test('own orders never trade with each other', () => {
  const b = new Book({ house: bin(0.5, 5) }); b.cash.set('a', 100000);
  b.place({ id: 's', user: 'a', market: 0, side: -1, limit: 60, qty: 10, seq: 1 }); const r = b.place({ id: 't', user: 'a', market: 0, side: 1, limit: 70, qty: 10, seq: 2 });
  assert.deepEqual(r.cancelled, ['s']); assert.ok(r.fills.every((f) => f.seller === HOUSE));
});
test('post-only, all-or-nothing, budget and close-only', () => {
  const b = new Book({ house: bin(0.5, 50) }); b.cash.set('a', 100000);
  assert.throws(() => b.place({ id: '1', user: 'a', market: 0, side: 1, limit: 60, qty: 5, postOnly: true, seq: 1 }), Refuse);
  assert.throws(() => b.place({ id: '2', user: 'a', market: 0, side: 1, limit: 52, qty: 5000, tif: 'fok', seq: 1 }), Refuse);
  const c = new Book({ house: bin(0.5, 50) }); c.cash.set('a', 1000); const r = c.place({ id: '3', user: 'a', market: 0, side: -1, budget: 500, seq: 1, tif: 'ioc' }); assert.ok(r.spent <= 500 && r.spent > 400);
  assert.throws(() => c.place({ id: '4', user: 'a', market: 0, side: -1, qty: 5, reduceOnly: true, seq: 2 }), Refuse);
  const s = c.place({ id: '5', user: 'a', market: 0, side: 1, qty: 500, reduceOnly: true, seq: 3, tif: 'ioc' }); assert.equal(s.filled, r.filled); assert.equal(c.p('a', 0).n, 0);
});
test('200 random markets: nothing is created, nobody goes below zero, the house stays inside its limit', () => {
  for (let g = 1; g <= 200; g++) {
    const R = rng(g * 7919), k = R() < 0.4 ? 1 : 2 + Math.floor(R() * 5), b = [20, 60, 300][Math.floor(R() * 3)];
    let house: House; if (k === 1) house = bin(0.03 + R() * 0.94, b); else { const w = Array.from({ length: k }, () => 0.05 + R()), s = w.reduce((a, c) => a + c); house = many(w.map((x) => x / s), b); }
    const lim = maxLoss(house), book = new Book({ house, maxPos: 1e9 }), us = ['a', 'b', 'c', 'd', 'e']; us.forEach((u) => book.cash.set(u, 10000)); book.cash.set(HOUSE, 0);
    const total = 50000; let seq = 0;
    for (let s = 0; s < 120; s++) {
      const snap = { h: structuredClone(book.house), o: structuredClone(book.orders), p: structuredClone(book.pos), c: new Map(book.cash), e: [...book.escrow] };
      const u = us[Math.floor(R() * 5)], m = Math.floor(R() * k), side: Side = R() < 0.5 ? 1 : -1, x = R();
      try {
        if (x < 0.12 && book.orders.length) { const o = book.orders[Math.floor(R() * book.orders.length)]; o.left = 0; }
        else if (x < 0.55) book.place({ id: 'o' + seq, user: u, market: m, side, qty: 1 + Math.floor(R() * 80), limit: 1 + Math.floor(R() * 99), seq: seq++, tif: R() < 0.8 ? 'gtc' : R() < 0.5 ? 'ioc' : 'fok' });
        else if (x < 0.8) book.place({ id: 'o' + seq, user: u, market: m, side, budget: 1 + Math.floor(R() * 3000), seq: seq++, tif: 'ioc' });
        else if (x < 0.9) book.place({ id: 'o' + seq, user: u, market: m, side, qty: 1 + Math.floor(R() * 60), reduceOnly: true, seq: seq++, tif: 'ioc' });
        else { const v = us[Math.floor(R() * 5)]; if (v !== u) book.direct(u, v, m, 1 + Math.floor(R() * 99), 1 + Math.floor(R() * 30)); }
      } catch (e) { if (!(e instanceof Refuse)) throw e; book.house = snap.h; book.orders = snap.o; book.pos = snap.p; book.cash = snap.c; book.escrow = snap.e; }
      book.orders = book.orders.filter((o) => o.left > 0);
      let sum = 0; for (const c of book.cash.values()) sum += c; for (const e of book.escrow) sum += e; assert.equal(sum, total, 'cowries kept');
      for (let q = 0; q < k; q++) { let net = 0, open = 0; for (const w of [...us, HOUSE]) { const n = book.p(w, q).n; net += n; open += Math.max(0, n); } assert.equal(net, 0); assert.equal(book.escrow[q], 100 * open); }
      for (const w of us) assert.ok(book.available(w) >= 0, `game ${g} step ${s}: ${w} at ${book.available(w)}`);
      for (let q = 0; q < k; q++) { const A = book.best(q, 1), B = book.best(q, -1); if (A && B) assert.ok(B.price < A.price || A.user === B.user, 'book not crossed'); if (A) assert.ok(depthDown(book.house, q, A.price) === 0); if (B) assert.ok(depthUp(book.house, q, B.price) === 0); }
    }
    // pay out every possible result and see what the house made
    for (let w = 0; w < (k === 1 ? 2 : k); w++) { let hc = book.cash.get(HOUSE)!; for (let q = 0; q < k; q++) { const yes = k === 1 ? w === 0 : q === w, n = book.p(HOUSE, q).n; hc += yes ? 100 * Math.max(0, n) : 100 * Math.max(0, -n); } assert.ok(hc >= -lim - 1, `house lost ${-hc}, limit ${lim}`); }
  }
});
