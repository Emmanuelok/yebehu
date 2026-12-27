import { many, one, pool, run, type Q } from './db.ts';
import { tell } from './live.ts';
export type Kind = 'fill' | 'result' | 'proposed' | 'dispute' | 'alert' | 'duel' | 'combo' | 'robot' | 'group' | 'post' | 'desk' | 'gift' | 'closing';
export async function notify(q: Q, user: string, kind: Kind, title: string, body = '', href = ''): Promise<void> {
  const s = await one<any>('select settings, guest from profiles where user_id=$1', [user], q);
  if (!s || s.settings?.notify?.[kind] === false) return;
  await q.query('insert into notes(user_id, kind, title, body, href) values ($1,$2,$3,$4,$5)', [user, kind, title.slice(0, 160), body.slice(0, 400), href]);
  await tell(q, { t: 'note', u: user, d: { kind, title, body, href } });
}
// Notices on the phone itself. Needs no outside sender: the keys are ours.
export const pushReady = () => !!(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
export async function push(user: string, msg: { title: string; body?: string; href?: string }): Promise<void> {
  if (!pushReady()) return;
  const wp = (await import('web-push')).default;
  wp.setVapidDetails(process.env.PUBLIC_URL ?? 'https://yebehu.up.railway.app', process.env.VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  for (const s of await many<any>('select endpoint, keys from push_subs where user_id=$1', [user], pool))
    await wp.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(msg), { TTL: 86400 }).catch(async (e: any) => { if (e?.statusCode === 404 || e?.statusCode === 410) await run('delete from push_subs where endpoint=$1', [s.endpoint]); });
}
