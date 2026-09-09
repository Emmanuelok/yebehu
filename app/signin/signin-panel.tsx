'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, ShieldCheck, LockKeyhole, Compass } from 'lucide-react';
import type { AuthenticationOptions } from '@/lib/auth-types';

export function authErrorMessage(error?: string) {
  if (!error) return null;
  if (error === 'AccessDenied') return 'This account does not have access yet. Use an invited account or ask the platform operator for access.';
  if (error === 'OAuthAccountNotLinked') return 'Use the provider you originally signed in with. Accounts are kept separate to protect your forecasts.';
  if (error === 'Configuration') return 'Sign-in is temporarily unavailable. Please try again later.';
  if (error === 'MissingCSRF') return 'Your sign-in request expired. Please try again.';
  return 'Sign-in was cancelled or could not be completed. Your existing account is safe; please try again.';
}

function ProviderIcon({ id }: { id: string }) {
  if (id === 'google') return <svg width="23" height="23" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.9-1.75 2.98-4.33 2.98-7.36Z"/><path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.24-2.51c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.07v2.59A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.41 13.92a6 6 0 0 1 0-3.84V7.49H3.07a10 10 0 0 0 0 9.02l3.34-2.59Z"/><path fill="#EA4335" d="M12 5.96c1.47 0 2.79.5 3.83 1.5l2.87-2.87A9.62 9.62 0 0 0 12 2a10 10 0 0 0-8.93 5.49l3.34 2.59A6 6 0 0 1 12 5.96Z"/></svg>;
  if (id === 'microsoft-entra-id') return <svg width="23" height="23" viewBox="0 0 23 23" aria-hidden="true"><path fill="#f25022" d="M1 1h10v10H1z"/><path fill="#7fba00" d="M12 1h10v10H12z"/><path fill="#00a4ef" d="M1 12h10v10H1z"/><path fill="#ffb900" d="M12 12h10v10H12z"/></svg>;
  return id === 'github' ? <svg width="23" height="23" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .7a11.5 11.5 0 0 0-3.64 22.4c.58.1.79-.25.79-.55v-2.23c-3.2.7-3.88-1.36-3.88-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.05-.72.08-.7.08-.7 1.16.08 1.76 1.18 1.76 1.18 1.03 1.76 2.7 1.25 3.36.96.1-.74.4-1.25.73-1.54-2.55-.29-5.23-1.28-5.23-5.69 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .96-.31 3.16 1.18a10.95 10.95 0 0 1 5.75 0c2.2-1.49 3.16-1.18 3.16-1.18.62 1.59.23 2.76.11 3.05.73.81 1.18 1.83 1.18 3.09 0 4.42-2.69 5.4-5.25 5.68.41.36.78 1.06.78 2.14v3.24c0 .3.21.65.79.54A11.5 11.5 0 0 0 12 .7Z"/></svg> : <Compass size={23}/>;
}

export function SignInPanel({ options, callbackUrl, error, viewer }: { options: AuthenticationOptions; callbackUrl: string; error?: string; viewer: { name: string } | null }) {
  const [csrf, setCsrf] = useState(''), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0), [pending, setPending] = useState('');
  useEffect(() => {
    if (!options.csrf || !options.providers.length || viewer) return;
    const abort = new AbortController(); let current = true;
    setFailed(false); setCsrf('');
    const timer = setTimeout(() => abort.abort(), 10000);
    fetch('/api/auth/csrf', { credentials: 'same-origin', cache: 'no-store', signal: abort.signal })
      .then(async response => { if (!response.ok) throw new Error(); const data = await response.json(); if (typeof data.csrfToken !== 'string' || !data.csrfToken) throw new Error(); if (current) setCsrf(data.csrfToken); })
      .catch(() => { if (current) setFailed(true); }).finally(() => clearTimeout(timer));
    return () => { current = false; clearTimeout(timer); abort.abort(); };
  }, [options.csrf, options.providers.length, viewer, attempt]);
  const message = authErrorMessage(error);
  return <main className="signin-page"><section className="signin-story"><span className="eyebrow">YOUR PERSPECTIVE BELONGS HERE</span><h1>Follow your curiosity.<br/><em>Build your conviction.</em></h1><p>A Ghanaian view of what happens next. One account for your forecasts, evidence and ideas.</p><div className="signin-promises">{['Save questions and follow the stories that matter.', 'Build a private evidence notebook across devices.', 'Practice with 10,000 virtual credits.'].map(text => <div key={text}><Check size={19}/><span>{text}</span></div>)}</div><div className="signin-assurance"><ShieldCheck size={22}/><span>No deposits. No withdrawals.<br/>Your practice credits have no cash value.</span></div></section><section className="signin-card" aria-labelledby="signin-title"><span className="signin-lock"><LockKeyhole size={24}/></span><h2 id="signin-title">{viewer ? 'Welcome back, ' + viewer.name.split(' ')[0] + '.' : 'Make yourself at home.'}</h2><p>{viewer ? 'Your account is signed in on this device.' : 'Sign in or create your account securely with a provider you trust.'}</p>{message && <div className="signin-message" role="alert">{message}</div>}{viewer ? <Link href={callbackUrl} className="btn btn-green">Continue to your workspace <ArrowRight size={18}/></Link> : !options.providers.length ? <div className="signin-message" role="status">Account sign-in is being connected. You can explore every question and its rules in the meantime.<Link href="/" className="text-link">Explore the markets <ArrowRight size={16}/></Link></div> : <div className="signin-providers">{options.providers.map(provider => options.csrf ? <form key={provider.id} method="post" action={provider.path} target="_top" onSubmit={() => setPending(provider.id)}><input type="hidden" name="csrfToken" value={csrf}/><input type="hidden" name="callbackUrl" value={callbackUrl}/><button className="signin-provider" type="submit" disabled={!csrf || !!pending}><ProviderIcon id={provider.id}/><span><strong>{pending === provider.id ? 'Connecting…' : 'Continue with ' + provider.name}</strong><small>{provider.description}</small></span><ArrowRight size={17}/></button></form> : <a key={provider.id} href={provider.path + '?return_to=' + encodeURIComponent(callbackUrl)} target="_top" className="signin-provider"><ProviderIcon id={provider.id}/><span><strong>Continue with {provider.name}</strong><small>{provider.description}</small></span><ArrowRight size={17}/></a>)}{failed ? <div className="signin-message" role="alert">The secure connection could not be prepared. <button type="button" className="text-link" onClick={() => setAttempt(value => value + 1)}>Try again</button></div> : options.csrf && !csrf && <p className="signin-loading" role="status">Preparing secure sign-in…</p>}{options.privateAccess && <small className="signin-private">Participation is currently invitation only.</small>}</div>}<p className="signin-privacy">We do not receive your provider password or request access to your inbox. Use the same provider each time to return to your account.</p><div className="signin-legal">By continuing, you accept the <Link href="/rules">market rules</Link> and <Link href="/privacy">privacy notice</Link>.</div></section></main>;
}
