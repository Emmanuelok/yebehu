import { one, type Row } from './db.ts';
import { whoIs } from './api.ts';
import { worth } from './people.ts';
export async function meOf(h: Headers): Promise<Row | null> {
  if (!h.get('cookie')) return null; const w = await whoIs(h).catch(() => null); if (!w) return null; const p = w.user;
  const a = await one<Row>(`select (select cash - reserved from ledger_accounts where kind='person' and ref=$1) free, (select count(*)::int from notes where user_id=$1 and read_at is null) unread`, [p.user_id]);
  return { handle: p.handle, name: p.name, colour: p.colour, avatar: p.avatar, guest: p.guest, seat_row: p.seat_row, seat_col: p.seat_col, settings: p.settings, role: w.role, free: Number(a?.free ?? 0), worth: await worth(p.user_id), unread: a?.unread ?? 0 };
}
