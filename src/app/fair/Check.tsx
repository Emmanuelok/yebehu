'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { n } from '@/lib/say';
export function Check({ lines }: { lines: number }) { const [r, set] = useState<any>(null), [busy, wait] = useState(false); return <div className="gap"><div><button className="btn yes big" disabled={busy} onClick={() => { wait(true); api('GET', '/log/check').then(set).catch(() => set({ err: true })).finally(() => wait(false)); }}>{busy ? 'Reading every line' : `Check all ${n(lines)} lines`}</button></div>{r && (r.err ? <p className="err">Couldn’t read the log just now. Try again.</p> : r.ok ? <p className="ok">All {n(r.lines)} lines hold together.</p> : <p className="err">Line {r.broken} doesn’t match. Something was changed.</p>)}</div>; }
