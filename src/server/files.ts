import { createHash, randomBytes } from 'node:crypto';
import { AwsClient } from 'aws4fetch';
import { one, run } from './db.ts';
import { Refuse } from './trade.ts';
const E = process.env;
export const filesReady = () => !!(E.S3_ENDPOINT && E.S3_BUCKET && E.S3_KEY && E.S3_SECRET);
const s3 = () => new AwsClient({ accessKeyId: E.S3_KEY!, secretAccessKey: E.S3_SECRET!, region: E.S3_REGION || 'auto', service: 's3' });
const at = (key: string) => { const u = new URL(E.S3_ENDPOINT!); if (E.S3_STYLE === 'path') u.pathname = `/${E.S3_BUCKET}/${key}`; else { u.hostname = `${E.S3_BUCKET}.${u.hostname}`; u.pathname = '/' + key; } return u.toString(); };
export async function put(kind: string, body: Buffer, mime: string, o: { user?: string; open?: boolean; ext: string }): Promise<{ key: string; sha256: string }> {
  if (!filesReady()) throw new Refuse('files', 'File storage isn’t switched on.'); const key = `${kind}/${new Date().toISOString().slice(0, 10)}/${randomBytes(12).toString('hex')}.${o.ext}`, sha256 = createHash('sha256').update(body).digest('hex');
  const r = await s3().fetch(at(key), { method: 'PUT', body: new Uint8Array(body), headers: { 'content-type': mime } }); if (!r.ok) throw new Error(`storage said ${r.status}`);
  await run('insert into files(key, user_id, kind, mime, bytes, sha256, public) values ($1,$2,$3,$4,$5,$6,$7)', [key, o.user ?? null, kind, mime, body.length, sha256, !!o.open]); return { key, sha256 };
}
export async function get(key: string): Promise<{ body: ArrayBuffer; mime: string } | null> { const f = await one<any>('select mime from files where key=$1 and public', [key]); if (!f || !filesReady()) return null; const r = await s3().fetch(at(key)); return r.ok ? { body: await r.arrayBuffer(), mime: f.mime } : null; }
export async function drop(key: string): Promise<void> { if (filesReady()) await s3().fetch(at(key), { method: 'DELETE' }).catch(() => {}); await run('delete from files where key=$1', [key]); }
// A picture of a person: cut square, made small, and stripped of everything the camera wrote into it.
export async function avatar(userId: string, raw: Buffer): Promise<string> {
  if (raw.length > 6e6) throw new Refuse('big', 'Pick a picture under 6 MB.'); const sharp = (await import('sharp')).default; let out: Buffer;
  try { out = await sharp(raw, { limitInputPixels: 5e7 }).rotate().resize(320, 320, { fit: 'cover' }).webp({ quality: 82 }).toBuffer(); } catch { throw new Refuse('picture', 'That file isn’t a picture we can read.'); }
  const f = await put('faces', out, 'image/webp', { user: userId, open: true, ext: 'webp' }), old = await one<any>('select avatar from profiles where user_id=$1', [userId]); await run('update profiles set avatar=$2 where user_id=$1', [userId, f.key]); if (old?.avatar) await drop(old.avatar).catch(() => {}); return f.key;
}
