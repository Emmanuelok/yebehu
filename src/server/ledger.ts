import { one, type Q } from './db.ts';
// Double-entry: every movement is written as entries that add up to nothing, and the database refuses any that don't.
export async function account(q: Q, kind: string, ref: string | number): Promise<{ id: number; cash: number; reserved: number }> {
  const r = await one<any>('select id, cash, reserved from ledger_accounts where kind=$1 and ref=$2', [kind, String(ref)], q);
  if (r) return r;
  await q.query('insert into ledger_accounts(kind, ref) values ($1,$2) on conflict do nothing', [kind, String(ref)]);
  return (await one<any>('select id, cash, reserved from ledger_accounts where kind=$1 and ref=$2', [kind, String(ref)], q))!;
}
export type Leg = [kind: string, ref: string | number, amount: number];
export async function post(q: Q, kind: string, ref: string | null, legs: Leg[], note?: string): Promise<number | null> {
  const sum = new Map<string, Leg>();
  for (const [k, r, a] of legs) { const key = k + ':' + r, v = sum.get(key); if (v) v[2] += a; else sum.set(key, [k, r, a]); }
  const rows = [...sum.values()].filter((l) => l[2] !== 0).sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1));
  if (!rows.length) return null;
  if (rows.reduce((s, l) => s + l[2], 0) !== 0) throw new Error('unbalanced: ' + JSON.stringify(rows));
  const t = (await one<{ id: number }>('insert into ledger_tx(kind, ref, note) values ($1,$2,$3) returning id', [kind, ref, note ?? null], q))!.id;
  for (const [k, r, a] of rows) {
    const acc = await account(q, k, r);
    await q.query('update ledger_accounts set cash = cash + $2 where id = $1', [acc.id, a]);
    await q.query('insert into ledger_entries(tx, account, amount) values ($1,$2,$3)', [t, acc.id, a]);
  }
  return t;
}
export async function balance(userId: string, q?: Q): Promise<{ cash: number; reserved: number; free: number }> {
  const r = await one<any>(`select cash, reserved from ledger_accounts where kind='person' and ref=$1`, [userId], q);
  const cash = r?.cash ?? 0, reserved = r?.reserved ?? 0; return { cash, reserved, free: cash - reserved };
}
