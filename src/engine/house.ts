// The house always quotes. It is a multi-outcome logarithmic market maker turned into whole-number
// price levels, so people's own orders and the house sit in one ladder. Its loss on a question can
// never pass 100 * b * ln(1 / smallest opening chance) cowries.
export type House = { b: number; rest: number; start: number[]; sold: number[] };

const weight = (h: House, i: number) => h.start[i] * Math.exp(h.sold[i] / h.b);
const others = (h: House, i: number) => h.start.reduce((s, _, j) => (j === i ? s : s + weight(h, j)), h.rest);

export function chance(h: House, i: number): number {
  const w = weight(h, i);
  return w / (w + others(h, i));
}
export const chances = (h: House): number[] => {
  const w = h.start.map((_, i) => weight(h, i)), t = w.reduce((a, b) => a + b, h.rest);
  return w.map((x) => x / t);
};
// shares the house sells at a price of `tick` before its own chance passes that price
export function depthUp(h: House, i: number, tick: number): number {
  if (tick < 1 || tick > 99) return 0;
  return Math.max(0, Math.floor(h.b * Math.log(((tick / (100 - tick)) * others(h, i)) / weight(h, i)) + 1e-7));
}
// shares the house buys back at a price of `tick`
export function depthDown(h: House, i: number, tick: number): number {
  if (tick < 1 || tick > 99) return 0;
  return Math.max(0, Math.floor(h.b * Math.log(weight(h, i) / ((tick / (100 - tick)) * others(h, i))) + 1e-7));
}
export function ask(h: House, i: number): number | null {
  for (let t = Math.max(1, Math.floor(chance(h, i) * 100)); t <= 99; t++) if (depthUp(h, i, t) >= 1) return t;
  return null;
}
export function bid(h: House, i: number): number | null {
  for (let t = Math.min(99, Math.ceil(chance(h, i) * 100)); t >= 1; t--) if (depthDown(h, i, t) >= 1) return t;
  return null;
}
// what the house could lose at most, in cowries
export const maxLoss = (h: House) => Math.ceil(100 * h.b * Math.log(1 / Math.min(...h.start, h.rest > 0 ? h.rest : 1)));
// the house's ladder, one row for each price, for drawing the book
export function ladder(h: House, i: number, side: 1 | -1, rows = 12): { price: number; qty: number }[] {
  const out: { price: number; qty: number }[] = [];
  let t = side === 1 ? ask(h, i) : bid(h, i), done = 0;
  while (t !== null && t >= 1 && t <= 99 && out.length < rows) {
    const total = side === 1 ? depthUp(h, i, t) : depthDown(h, i, t);
    if (total > done) out.push({ price: t, qty: total - done });
    done = total;
    t += side;
  }
  return out;
}
