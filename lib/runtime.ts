/** Sites runtime. Native Next builds replace this module at compile time. */
import { env } from 'cloudflare:workers';
import { headers } from 'next/headers';
import type { Database } from './server';
import type { AuthenticationOptions } from './auth-types';

export function runtimeAuthentication(): AuthenticationOptions {
  return { providers: [{ id: 'chatgpt', name: 'ChatGPT', description: 'Your workspace account', path: '/signin-with-chatgpt' }], csrf: false, privateAccess: true };
}

export function runtimeDatabase(): Database {
  if (!env.DB) throw new Error('Forecast service is temporarily unavailable.');
  return env.DB;
}

export async function runtimeIdentity() {
  const h = await headers();
  const id = h.get('oai-authenticated-user-id');
  const email = h.get('oai-authenticated-user-email');
  if (!id || !email) return null;
  let fullName = 'Forecaster';
  try {
    const raw = h.get('oai-authenticated-user-full-name');
    if (raw) fullName = h.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8' ? decodeURIComponent(raw) : raw;
  } catch { /* Keep the fallback name for malformed display metadata. */ }
  const allow = String(env.ADMIN_EMAILS ?? '').split(',').map(s => s.trim().toLowerCase());
  return { id, email, fullName, name: fullName.split(' ')[0], admin: allow.includes(email.toLowerCase()) };
}

export async function handleAuthRequest(_request: Request): Promise<Response> {
  return Response.json({ error: 'Use the native Sites sign-in.' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
}
