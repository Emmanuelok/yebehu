import { Auth, type AuthConfig } from '@auth/core';
import Google from '@auth/core/providers/google';
import GitHub from '@auth/core/providers/github';
import MicrosoftEntraID from '@auth/core/providers/microsoft-entra-id';
import { getToken } from '@auth/core/jwt';
import { headers } from 'next/headers';
import { accessFor, safeCallback, oauthIdentity, validIdentityId, type VerifiedIdentity } from './auth-policy';
import type { AuthenticationOptions } from '../../lib/auth-types';

const cookieName = '__Secure-yebehu.session-token';

export function configuration(): AuthConfig | null {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) return null;
  const providers: AuthConfig['providers'] = [];
  if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) providers.push(Google({ clientId: process.env.AUTH_GOOGLE_ID, clientSecret: process.env.AUTH_GOOGLE_SECRET }));
  if (process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET) providers.push(GitHub({ clientId: process.env.AUTH_GITHUB_ID, clientSecret: process.env.AUTH_GITHUB_SECRET }));
  if (process.env.AUTH_MICROSOFT_ENTRA_ID_ID && process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET) providers.push(MicrosoftEntraID({
    clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID, clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET,
    issuer: process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER || 'https://login.microsoftonline.com/common/v2.0',
    name: 'Microsoft', authorization: { params: { scope: 'openid profile email' } },
    // OIDC identity only: no mailbox access or Microsoft Graph permission needed.
    profile(profile) { return { id: profile.sub, name: profile.name, email: profile.email ?? null, image: null }; },
  }));
  if (!providers.length) return null;
  return {
    secret, providers, basePath: '/api/auth', trustHost: true, useSecureCookies: true,
    session: { strategy: 'jwt', maxAge: 86400 },
    cookies: { sessionToken: { name: cookieName, options: { httpOnly: true, sameSite: 'lax', path: '/', secure: true } } },
    theme: { colorScheme: 'light', brandColor: '#087f5b', logo: '/favicon.svg' },
    pages: { signIn: '/signin', error: '/signin' },
    callbacks: {
      async signIn({ account, profile, user }) {
        if (!account?.providerAccountId) return false;
        const identity = oauthIdentity(account, profile, user);
        return !!identity && accessFor(identity, process.env).allowed;
      },
      async jwt({ token, account, profile, user }) {
        // Only the OAuth callback can assign identity. Ignore client update data.
        if (account && user) {
          const identity = oauthIdentity(account, profile, user);
          if (!identity) return null;
          token.sub = identity.id;
          token.name = identity.fullName;
          token.email = identity.email;
          token.emailVerified = identity.emailVerified;
        }
        return token;
      },
      async session({ session, token }) {
        session.user.id = token.sub ?? '';
        return session;
      },
      async redirect({ url, baseUrl }) { return safeCallback(url, baseUrl); },
    },
  };
}

export function runtimeAuthentication(): AuthenticationOptions {
  const providers: AuthenticationOptions['providers'] = [];
  if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length >= 32) {
    if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) providers.push({ id: 'google', name: 'Google', description: 'Gmail or Google Workspace', path: '/api/auth/signin/google' });
    if (process.env.AUTH_MICROSOFT_ENTRA_ID_ID && process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET) providers.push({ id: 'microsoft-entra-id', name: 'Microsoft', description: 'Outlook, Hotmail, work or school', path: '/api/auth/signin/microsoft-entra-id' });
    if (process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET) providers.push({ id: 'github', name: 'GitHub', description: 'Your GitHub account', path: '/api/auth/signin/github' });
  }
  return { providers, csrf: true, privateAccess: process.env.APP_ACCESS_MODE !== 'public' };
}

export async function handleAuthRequest(request: Request): Promise<Response> {
  const config = configuration();
  if (!config) return Response.json({ error: 'Sign-in is not configured yet. Please contact the platform operator.' }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
  // The request URL is provided by Next/Vercel; never reconstruct it from user headers.
  const response = await Auth(request, config);
  // Auth.js may return Response.redirect(), whose headers are immutable.
  const responseHeaders = new Headers(response.headers);
  responseHeaders.set('Cache-Control', 'private, no-store');
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: responseHeaders });
}

export async function runtimeIdentity() {
  if (!configuration()) return null;
  const h = await headers();
  // Deliberately copy ONLY the cookie: Sites headers and bearer headers are untrusted.
  const token = await getToken({ req: { headers: new Headers({ cookie: h.get('cookie') ?? '' }) }, secret: process.env.AUTH_SECRET!, cookieName, salt: cookieName, secureCookie: true });
  if (!token || typeof token.sub !== 'string' || !validIdentityId(token.sub)) return null;
  const identity: VerifiedIdentity = { id: token.sub, email: typeof token.email === 'string' ? token.email : '', fullName: typeof token.name === 'string' ? token.name : 'Forecaster', emailVerified: token.emailVerified === true };
  const access = accessFor(identity, process.env);
  if (!access.allowed) return null;
  return { ...identity, name: identity.fullName.split(' ')[0], admin: access.admin };
}
