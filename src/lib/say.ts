// how numbers and times read on the page
export const n = (x: number) => Math.round(x).toLocaleString('en');
export const signed = (x: number) => (x > 0 ? '+' : x < 0 ? '−' : '') + n(Math.abs(x));
export const pct = (x: number) => (x > 0 && x < 1 ? '<1' : x > 99 && x < 100 ? '>99' : String(Math.round(x)));
export const date = (d: string | number | Date, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Date(d).toLocaleDateString('en-GB', { timeZone: 'Africa/Accra', ...(new Date(d).getUTCFullYear() !== new Date().getUTCFullYear() && !o.year && o.month ? { year: 'numeric' } : {}), ...o });
export const time = (d: string | number | Date) => new Date(d).toLocaleString('en-GB', { timeZone: 'Africa/Accra', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true }).replace(/ (am|pm)/i, (m) => m.toUpperCase());
export function left(d: string | number | Date, now = Date.now()): string { const s = (+new Date(d) - now) / 1000; if (s <= 0) return 'closed'; if (s < 3600) return Math.max(1, Math.floor(s / 60)) + ' min left'; if (s < 86400) return Math.floor(s / 3600) + ' h left'; const k = Math.floor(s / 86400); return k === 1 ? '1 day left' : k + ' days left'; }
export function ago(d: string | number | Date, now = Date.now()): string { const s = Math.max(0, (now - +new Date(d)) / 1000); return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : s < 86400 * 7 ? Math.floor(s / 86400) + ' d ago' : date(d); }
export const lead = <A extends { label: string; chance: number }>(e: { kind: string; answers: A[] }): A => (e.kind === 'binary' ? e.answers[0] : [...e.answers].sort((a, b) => b.chance - a.chance)[0]);
export const holding = (k: number) => `${n(Math.abs(k))} ${k > 0 ? 'Yes' : 'No'}`;
