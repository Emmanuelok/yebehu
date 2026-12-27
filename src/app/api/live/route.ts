import { whoIs } from '@/server/api';
import { live, type Msg } from '@/server/live';
export const dynamic = 'force-dynamic';
// One open line for each page: price moves for everyone, private notes only for the person they belong to.
export async function GET(req: Request) {
  const only = Number(new URL(req.url).searchParams.get('e')) || null, me = req.headers.get('cookie') ? (await whoIs(req.headers).catch(() => null))?.user.user_id ?? null : null, enc = new TextEncoder(); let off = () => {};
  const body = new ReadableStream({ start(c) { const send = (s: string) => { try { c.enqueue(enc.encode(s)); } catch { off(); } }; const on = (m: Msg) => { if (m.t === 'note' ? m.u !== me || !me : only && m.e !== only && m.t !== 'price') return; send(`data: ${JSON.stringify(m.t === 'note' ? { t: 'note', d: m.d } : m)}\n\n`); }; const beat = setInterval(() => send(': still here\n\n'), 20000); off = () => { live.off('m', on); clearInterval(beat); }; live.on('m', on); send('retry: 3000\n\n'); req.signal.addEventListener('abort', () => { off(); try { c.close(); } catch {} }); }, cancel() { off(); } });
  return new Response(body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' } });
}
