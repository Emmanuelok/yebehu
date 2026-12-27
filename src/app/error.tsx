'use client';
import { useEffect } from 'react';
import { Fans } from '@/ui/Fans';
export default function Oops({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { void fetch('/api/v1/oops', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ at: location.pathname, say: String(error?.message).slice(0, 300), where: String(error?.stack ?? '').slice(0, 900), digest: error?.digest }) }).catch(() => {}); }, [error]);
  return <section className="duo" style={{ minHeight: '80svh' }}><div className="orange"><Fans label="Someone holding a card that says oops" fans={[{ colour: 7, no: 0, name: 'Yɛbɛhu', card: '#faf9f4', big: 'OOPS' }]} crop={0.96} style={{ maxWidth: 560, margin: 'auto' }} /></div><div className="ink"><div className="gap"><h1 className="d h2">We dropped a card</h1><p className="lead">Nothing of yours was changed. We’ve been told about it.</p><div className="wraprow"><button className="btn yes big" onClick={reset}>Try again</button><a className="btn white big" href="/">Front page</a></div></div></div></section>;
}
