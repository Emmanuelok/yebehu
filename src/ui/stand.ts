// A stand of people, each holding one card. Every big picture on the site is drawn by their cards.
export const C = { yes: 0, no: 1, white: 2, ink: 3, sky: 4, green: 5, red: 6, blue: 7, orange: 8 } as const;
export const RGB = [[255, 214, 10], [255, 47, 109], [250, 249, 244], [22, 24, 58], [36, 190, 255], [0, 184, 92], [226, 20, 44], [36, 63, 235], [255, 122, 26]];
export const HEX = ['#ffd60a', '#ff2f6d', '#faf9f4', '#16183a', '#24beff', '#00b85c', '#e2142c', '#243feb', '#ff7a1a'];
export const ON = ['#16183a', '#fff', '#16183a', '#fff', '#16183a', '#fff', '#fff', '#fff', '#16183a']; // words on each colour
const SH = 10, base = '/stand/';
export type Plate = { w: number; h: number; im: HTMLCanvasElement | HTMLImageElement; th: HTMLImageElement | null; n: number; r: Uint8Array; c: Uint8Array; q: Float32Array; s: Float32Array; top: number };
export type View = { c0: number; c1: number; r0: number; r1: number; W: number; H: number };
export type Pic = (x: number, y: number, c: number, r: number, W: number, H: number) => number;
const img = (s: string) => new Promise<HTMLImageElement>((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = no; i.src = s; });
// with data saving on, a plain wall of cards that needs no download
function wall(name: string): Plate {
  const [w, h, C0, R0] = /tall/.test(name) ? [780, 1500, 34, 52] : /block/.test(name) ? [1200, 560, 48, 22] : [1920, 1080, 96, 42], n = C0 * R0, im = document.createElement('canvas'); im.width = 8; im.height = 8; const g = im.getContext('2d')!; g.fillStyle = '#0e1030'; g.fillRect(0, 0, 8, 8);
  const o: Plate = { w, h, im, th: null, n, r: new Uint8Array(n), c: new Uint8Array(n), q: new Float32Array(n * 8), s: new Float32Array(n), top: 0 }, cw = w / C0, ch = h / R0;
  for (let i = 0; i < n; i++) { const c = i % C0, r = Math.floor(i / C0), x = c * cw, y = h - (r + 1) * ch, j = ((i * 7919) % 97) / 97, a = (j - 0.5) * ch * 0.1; o.r[i] = r; o.c[i] = c; o.q.set([x + cw * 0.05, y + ch * 0.07 + a, x + cw * 0.95, y + ch * 0.07 - a, x + cw * 0.95, y + ch * 0.93 - a, x + cw * 0.05, y + ch * 0.93 + a], i * 8); o.s[i] = 0.62 + j * 0.3; } return o;
}
const plates = new Map<string, Promise<Plate>>();
export const low = () => typeof document !== 'undefined' && document.documentElement.dataset.low === '1';
export const still = () => typeof matchMedia !== 'undefined' && (matchMedia('(prefers-reduced-motion:reduce)').matches || document.documentElement.dataset.still === '1');
export function plate(name: string): Promise<Plate> {
  let p = plates.get(name); if (p) return p; if (low()) { p = Promise.resolve(wall(name)); plates.set(name, p); return p; }
  p = (async () => {
    const [buf, im, th] = await Promise.all([fetch(base + name + '.bin').then((r) => { if (!r.ok) throw new Error(name); return r.arrayBuffer(); }), img(base + name + '.webp'), img(base + name + '_t.webp').catch(() => null)]);
    const d = new DataView(buf), n = d.getUint32(12, true), w = d.getUint16(4, true), h = d.getUint16(6, true), o: Plate = { w, h, im, th, n, r: new Uint8Array(n), c: new Uint8Array(n), q: new Float32Array(n * 8), s: new Float32Array(n), top: 1e9 };
    for (let i = 0, a = 16; i < n; i++, a += 19) { o.r[i] = d.getUint8(a); o.c[i] = d.getUint8(a + 1); for (let k = 0; k < 8; k++) o.q[i * 8 + k] = ((d.getUint16(a + 2 + k * 2, true) / 65535) * 1.5 - 0.25) * (k % 2 ? h : w); o.s[i] = d.getUint8(a + 18) / 255;
      const m = i * 8, cx = (o.q[m] + o.q[m + 2] + o.q[m + 4] + o.q[m + 6]) / 4, cy = (o.q[m + 1] + o.q[m + 3] + o.q[m + 5] + o.q[m + 7]) / 4; for (let k = 0; k < 8; k++) o.q[m + k] = k % 2 ? cy + (o.q[m + k] - cy) * 1.13 : cx + (o.q[m + k] - cx) * 1.06; o.top = Math.min(o.top, o.q[m + 1]); }
    return o; })();
  plates.set(name, p); p.catch(() => plates.delete(name)); return p;
}
export type Fit = { anchor?: number; sky?: number | null; floor?: number; contain?: boolean; zoom?: number };
export class Stand {
  cv: HTMLCanvasElement; g: CanvasRenderingContext2D; p: Plate | null = null; k = 1; ox = 0; oy = 0; view: View = { c0: 0, c1: 0, r0: 0, r1: 0, W: 1, H: 1 };
  to = new Uint8Array(0); cur = new Uint8Array(0); at = new Float32Array(0); ground: HTMLCanvasElement | null = null; ripples: [number, number, number][] = []; wv = -1e9; run = false; me: [number, number] | null = null; ids = new Map<number, number>(); still: boolean; b: number[][] = []; over: ((g: CanvasRenderingContext2D, s: Stand) => void) | null = null; dim: ((i: number) => boolean) | null = null; dead = false; bare = false; t0 = performance.now(); lastFit = '';
  constructor(cv: HTMLCanvasElement) { this.cv = cv; this.g = cv.getContext('2d')!; this.still = still(); this.tick = this.tick.bind(this); }
  async fit(name: string, f: Fit = {}): Promise<boolean> {
    const p = await plate(name); if (this.dead) return false; const old = this.p, dpr = Math.min(devicePixelRatio || 1, low() ? 1 : 2), bb = this.cv.getBoundingClientRect(); if (!bb.width || !bb.height) return false; const w = Math.round(bb.width * dpr), h = Math.round(bb.height * dpr), key = [name, w, h, JSON.stringify(f)].join(); if (key === this.lastFit) return false; this.lastFit = key; this.cv.width = w; this.cv.height = h; this.p = p;
    const k = (f.contain ? Math.min(w / p.w, h / p.h) : Math.max(w / p.w, h / p.h)) * (f.zoom ?? 1); this.k = k; this.ox = (w - p.w * k) / 2; this.oy = (h - p.h * k) * (f.anchor ?? 0.5); if (f.sky != null) this.oy = Math.max(f.sky * dpr - p.top * k, (f.floor ?? 0) * dpr - p.h * k + (f.floor ? 0 : h));
    if (old !== p) { this.cur = new Uint8Array(p.n).fill(C.ink); this.to = new Uint8Array(p.n).fill(C.ink); this.at = new Float32Array(p.n).fill(-1e9); this.ids = new Map(); for (let i = 0; i < p.n; i++) this.ids.set(p.r[i] * 256 + p.c[i], i); }
    const gr = (this.ground = document.createElement('canvas')); gr.width = w; gr.height = h; gr.getContext('2d')!.drawImage(p.im, this.ox, this.oy, p.w * k, p.h * k);
    const L = -this.ox / k, R = (w - this.ox) / k, T = -this.oy / k, B = (h - this.oy) / k, v = { c0: 255, c1: 0, r0: 255, r1: 0, W: 1, H: 1 };
    for (let i = 0; i < p.n; i++) { const x0 = p.q[i * 8], x1 = p.q[i * 8 + 2], y0 = p.q[i * 8 + 1], y1 = p.q[i * 8 + 5]; if (y0 >= T && y1 <= B) { v.r0 = Math.min(v.r0, p.r[i]); v.r1 = Math.max(v.r1, p.r[i]); } if (x0 >= L && x1 <= R) { v.c0 = Math.min(v.c0, p.c[i]); v.c1 = Math.max(v.c1, p.c[i]); } }
    v.W = v.c1 - v.c0 + 1; v.H = v.r1 - v.r0 + 1; this.view = v; this.wake(); return true;
  }
  // pic(x 0..1 left to right, y 0..1 top to bottom, column, row, columns, rows) gives a colour; `from` is where the change starts
  show(pic: Pic, { from = null as [number, number] | null, speed = 26, jitter = 140, now: at0 = false } = {}): void {
    const p = this.p; if (!p) return; const v = this.view, now = performance.now(), f = from ?? [v.c0 + v.W * 0.5, v.r0];
    for (let i = 0; i < p.n; i++) { const c = p.c[i] - v.c0, r = v.r1 - p.r[i], k = pic((c + 0.5) / v.W, (r + 0.5) / v.H, c, r, v.W, v.H); if (k === this.to[i]) continue;
      if (this.still || at0) { this.cur[i] = this.to[i] = k; this.at[i] = -1e9; } else { const mid = now < this.at[i] + 420 && now > this.at[i]; if (!mid) this.cur[i] = now >= this.at[i] ? this.to[i] : this.cur[i]; this.to[i] = k; this.at[i] = now + Math.hypot(p.c[i] - f[0], (p.r[i] - f[1]) * 1.1) * speed * 0.5 + Math.random() * jitter; } }
    this.wake();
  }
  each(fn: (i: number, r: number, c: number) => number, delay: (i: number) => number = () => Math.random() * 300): void { const p = this.p; if (!p) return; const now = performance.now(); for (let i = 0; i < p.n; i++) { const k = fn(i, p.r[i], p.c[i]); if (k === this.to[i]) continue; this.cur[i] = this.to[i]; this.to[i] = k; this.at[i] = this.still ? -1e9 : now + delay(i); if (this.still) this.cur[i] = k; } this.wake(); }
  wave(): void { if (!this.still && !low()) { this.wv = performance.now(); this.wake(); } }
  near(px: number, py: number): number { const p = this.p; if (!p) return -1; const b = this.cv.getBoundingClientRect(), q = this.cv.width / b.width, x = ((px - b.left) * q - this.ox) / this.k, y = ((py - b.top) * q - this.oy) / this.k; let best = -1, bd = 1e9; for (let i = 0; i < p.n; i++) { const dx = (p.q[i * 8] + p.q[i * 8 + 4]) / 2 - x, dy = (p.q[i * 8 + 1] + p.q[i * 8 + 5]) / 2 - y, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } } return bd < 5000 ? best : -1; }
  poke(px: number, py: number): { c: number; r: number; i: number } | null { const i = this.near(px, py); if (i < 0) return null; if (!this.still) { this.ripples.push([this.p!.c[i], this.p!.r[i], performance.now()]); if (this.ripples.length > 6) this.ripples.shift(); this.wake(); } return { c: this.p!.c[i], r: this.p!.r[i], i }; }
  mark(c: number, r: number): void { this.me = [c, r]; this.wake(); }
  // where a card is on the page, in CSS pixels from the canvas corner
  spot(i: number): [number, number] { const q = this.p!.q, d = this.cv.width / this.cv.getBoundingClientRect().width; return [(this.ox + ((q[i * 8] + q[i * 8 + 4]) / 2) * this.k) / d, (this.oy + ((q[i * 8 + 1] + q[i * 8 + 5]) / 2) * this.k) / d]; }
  rowY(r: number): number { const v = this.view, i = this.ids.get((v.r1 - r) * 256 + Math.round((v.c0 + v.c1) / 2)); return i == null ? 0 : this.spot(i)[1]; }
  wake(): void { if (!this.run && !this.dead) { this.run = true; requestAnimationFrame(this.tick); } }
  stop(): void { this.dead = true; this.ground = null; }
  tick(now: number): void {
    const p = this.p, g = this.g; if (!p || this.dead || !this.ground) { this.run = false; return; } const { k, ox, oy } = this, q = p.q; let busy = false; g.clearRect(0, 0, this.cv.width, this.cv.height); g.drawImage(this.ground, 0, 0);
    if (!this.b.length) this.b = Array.from({ length: RGB.length * SH }, () => []); const bu = this.b; for (const b of bu) b.length = 0;
    const wt = (now - this.wv) / 1000; if (wt < 4.2) busy = true; const wc = this.view.c0 - 8 + wt * Math.max(32, this.view.W / 3.4); this.ripples = this.ripples.filter((r) => now - r[2] < 1500); if (this.ripples.length) busy = true; const xm = this.cv.width / k + 20, x0 = -ox / k - 20;
    for (let i = 0; i < p.n; i++) { const X = q[i * 8]; if (X > xm - ox / k || X < x0 - 40) continue;
      let col = this.to[i], s = p.s[i], sy = 1, up = 0; const e = now - this.at[i];
      if (e < 0) { col = this.cur[i]; busy = true; } else if (e < 420) { busy = true; const t = e / 420, a = Math.cos(Math.PI * t); sy = Math.max(0.06, Math.abs(a)); if (t < 0.5) col = this.cur[i]; s *= 0.55 + 0.45 * sy; } else if (this.cur[i] !== col) this.cur[i] = col;
      if (wt < 4.2) { const d = (p.c[i] - wc) / 4.2; up += Math.exp(-d * d) * 0.62; s *= 1 + Math.exp(-d * d) * 0.12; }
      for (const r of this.ripples) { const t = (now - r[2]) / 1000, d = Math.hypot(p.c[i] - r[0], p.r[i] - r[1]) - t * 20; up += Math.exp(-d * d * 0.16) * 0.6 * (1 - t / 1.5); }
      if (this.dim?.(i)) s *= 0.45; const j = Math.max(0, Math.min(SH - 1, (((s - 0.2) / 0.72) * SH) | 0)); bu[col * SH + j].push(i, sy, up); }
    for (let b = 0; b < bu.length; b++) { const l = bu[b]; if (!l.length) continue; const c = RGB[(b / SH) | 0], m = 0.8 + 0.28 * ((b % SH) / (SH - 1)); g.fillStyle = `rgb(${Math.min(255, c[0] * m) | 0},${Math.min(255, c[1] * m) | 0},${Math.min(255, c[2] * m) | 0})`; g.beginPath();
      for (let n = 0; n < l.length; n += 3) { const i = l[n] * 8, sy = l[n + 1], h = q[i + 7] - q[i + 1], u = l[n + 2] * h, a = (q[i + 1] + q[i + 7]) / 2, z = (q[i + 3] + q[i + 5]) / 2; g.moveTo(ox + q[i] * k, oy + (a + (q[i + 1] - a) * sy - u) * k); g.lineTo(ox + q[i + 2] * k, oy + (z + (q[i + 3] - z) * sy - u) * k); g.lineTo(ox + q[i + 4] * k, oy + (z + (q[i + 5] - z) * sy - u) * k); g.lineTo(ox + q[i + 6] * k, oy + (a + (q[i + 7] - a) * sy - u) * k); g.closePath(); } g.fill(); }
    if (wt >= 4.2 && p.th) g.drawImage(p.th, ox, oy, p.w * k, p.h * k);
    if (this.me) { const i = this.ids.get(this.me[1] * 256 + this.me[0]); if (i != null) { const j = i * 8; g.lineWidth = Math.max(2, 2.6 * k); g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(ox + q[j] * k, oy + q[j + 1] * k); for (let n = 1; n < 4; n++) g.lineTo(ox + q[j + n * 2] * k, oy + q[j + n * 2 + 1] * k); g.closePath(); g.stroke(); } }
    this.over?.(g, this); if (busy && !document.hidden) requestAnimationFrame(this.tick); else { this.run = false; if (busy) setTimeout(() => this.wake(), 400); }
  }
}
// words and numbers, cut to one card per dot
let pen: CanvasRenderingContext2D | null = null;
export function letters(text: string, W: number, H: number, { size = 0.8, x = 0.5, y = 0.5, max = 0.94 } = {}): Uint8Array {
  if (!pen) pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!; const c = pen.canvas; c.width = W * 4; c.height = H * 4; const g = pen; let px = H * 4 * size; const font = (n: number) => `900 ${n}px "Yebehu Stand"`; g.font = font(px); const w = g.measureText(text).width, lim = W * 4 * max; if (w > lim) px *= lim / w; g.font = font(px); g.textAlign = 'center'; g.textBaseline = 'alphabetic'; const m = g.measureText(text); g.fillText(text, W * 4 * x, H * 4 * y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  const d = g.getImageData(0, 0, W * 4, H * 4).data, o = new Uint8Array(W * H); for (let r = 0; r < H; r++) for (let q = 0; q < W; q++) { let s = 0; for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) s += d[((r * 4 + a) * W * 4 + q * 4 + b) * 4 + 3]; o[r * W + q] = s > 16 * 255 * 0.5 ? 1 : 0; } return o;
}
// small letters for narrow stands: five cards wide, stretched tall
const F: Record<string, string> = { '★': '040e1f1f0e1b11', A: '0e11111f111111', B: '1e11111e11111e', C: '0e11101010110e', D: '1e11111111111e', E: '1f10101e10101f', F: '1f10101e101010', G: '0e11101711110f', H: '1111111f111111', I: '0e04040404040e', J: '0702020202120c', K: '11121418141211', L: '1010101010101f', M: '111b1515111111', N: '11111915131111', O: '0e11111111110e', P: '1e11111e101010', Q: '0e11111115120d', R: '1e11111e141211', S: '0f10100e01011e', T: '1f040404040404', U: '1111111111110e', V: '11111111110a04', W: '11111115151b11', X: '11110a040a1111', Y: '11110a04040404', Z: '1f01020408101f', Ɛ: '0f10100e10100f', Ɔ: '1e01010101011e', '0': '0e11131519110e', '1': '040c040404040e', '2': '0e11010204081f', '3': '1f02040201110e', '4': '02060a121f0202', '5': '1f101e0101110e', '6': '0608101e11110e', '7': '1f010204080808', '8': '0e11110e11110e', '9': '0e11110f01020c', '%': '18190204081303', '₵': '040f1414140f04', '.': '00000000000c0c', ',': '000000000c0408', '-': '0000001f000000', '?': '0e110102040004', '+': '0004041f040400', ' ': '00000000000000' };
export function pixels(text: string, W: number, H: number, { y = 0.33, rise = 3, x = 0.5, max = 1 } = {}): Uint8Array | null {
  const o = new Uint8Array(W * H), t = [...text.toUpperCase()], w = t.length * 6 - 1; if (w > W * max) return null; const z = Math.max(1, Math.floor((W * max - 2) / w)), x0 = Math.round(W * x - (w * z) / 2), v = Math.max(1, Math.min(Math.round(z * rise), Math.floor((H * 0.5) / 7))), y0 = Math.round(H * y - (7 * v) / 2);
  t.forEach((ch, i) => { const b = F[ch] ?? F['?']; for (let r = 0; r < 7; r++) { const m = parseInt(b.substr(r * 2, 2), 16); for (let c = 0; c < 5; c++) if ((m >> (4 - c)) & 1) for (let a = 0; a < z; a++) for (let d = 0; d < v; d++) { const X = x0 + (i * 6 + c) * z + a, Y = y0 + r * v + d; if (X >= 0 && X < W && Y >= 0 && Y < H) o[Y * W + X] = 1; } } }); return o;
}
// any words at all: broken into up to three lines, as big as they'll go, and in small letters when there isn't room
export function words(text: string, W: number, H: number, { size = 0.8, x = 0.5, y = 0.5, max = 0.94 } = {}): Uint8Array {
  if (!pen) pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!; const w = text.trim().split(/\s+/), g = pen; g.font = '900 100px "Yebehu Stand"'; let best = { px: 0, lines: [text] };
  for (let k = 1; k <= Math.min(3, w.length); k++) { const all = w.join(' ').length / k, lines: string[] = []; let l = ''; for (const a of w) { if (l && lines.length < k - 1 && (l + ' ' + a).length > all + 1.5) { lines.push(l); l = a; } else l = l ? l + ' ' + a : a; } lines.push(l); const wide = Math.max(...lines.map((t) => g.measureText(t).width)) / 100, px = Math.min((W * max) / wide, (H * size) / (lines.length * 0.84)); if (px > best.px * 1.08) best = { px, lines }; }
  const each = Math.min(...best.lines.map((t) => (best.px * g.measureText(t).width) / 100 / t.length)); const small = (lines: string[]) => { if (lines.some((t) => t.length * 6 - 1 > W * max)) return null; const out = new Uint8Array(W * H), z = Math.max(1, Math.floor((W * max - 2) / Math.max(...lines.map((t) => t.length * 6 - 1)))), rise = lines.length > 1 ? 1.6 : 2, step = (7 * z * rise + 3) / H; lines.forEach((t, i) => { const p = pixels(t, W, H, { x, y: y + (i - (lines.length - 1) / 2) * step, rise, max }); if (p) for (let k = 0; k < out.length; k++) out[k] |= p[k]; }); return out; };
  if (each < 7) { const p = small(best.lines) ?? small(w) ?? (w.length === 1 ? small([text.slice(0, Math.floor((W * max + 1) / 6))]) : null); if (p) return p; }
  const o = new Uint8Array(W * H), n = best.lines.length; best.lines.forEach((t, i) => { const L = letters(t, W, H, { size: best.px / H, x, max, y: y + ((i - (n - 1) / 2) * best.px * 0.84) / H }); for (let k = 0; k < o.length; k++) o[k] |= L[k]; }); return o;
}
// ready-made pictures
export const say = (text: string, on: number, off: number, o: { size?: number; x?: number; y?: number; ytall?: number; tallSize?: number } = {}) => (v: View): Pic => { const tall = v.H > v.W, L = (tall && pixels(text, v.W, v.H, { y: o.ytall ?? 0.33 })) || letters(text, v.W, v.H, { size: tall ? o.tallSize ?? 0.42 : o.size ?? 0.62, x: tall ? 0.5 : o.x ?? 0.5, y: tall ? o.ytall ?? 0.33 : o.y ?? 0.42 }); return (_x, _y, c, r) => (L[r * v.W + c] ? on : off); };
export const split = (p: number, o: { x?: number; y?: number; size?: number; ytall?: number; words?: string } = {}) => (v: View): Pic => { const tall = v.H > v.W, L = letters(o.words ?? Math.round(p) + '%', v.W, v.H, { size: tall ? 0.46 : o.size ?? 0.66, x: tall ? 0.5 : o.x ?? 0.62, y: tall ? o.ytall ?? 0.33 : o.y ?? 0.42 }); return (x, _y, c, r) => (L[r * v.W + c] ? C.ink : x < p / 100 ? C.yes : C.no); };
