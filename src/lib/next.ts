// where to go after signing in: only ever a page of this site
export const inside = (to: unknown): string => { const s = String(to ?? ''); return /^\/(?![/\\])[^\s\\]*$/.test(s) && !s.startsWith('/in') ? s : '/seat'; };
