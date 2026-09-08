import { Auth, type AuthConfig } from '@auth/core';
import Google from '@auth/core/providers/google';
import GitHub from '@auth/core/providers/github';
import { getToken } from '@auth/core/jwt';
import { headers } from 'next/headers';
import { accessFor, safeCallback, type VerifiedIdentity } from './auth-policy';

const cookieName = '__Secure-yebehu.session-token';

function configuration(): AuthConfig | null {
  const secret = process.env.AUTH_SECRET;
  if (!secret || secret.length < 32) return null;
  const providers: AuthConfig['providers'] = [];
  if (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) providers.push(Google({ clientId: process.env.AUTH_GOOGLE_ID, clientSecret: process.env.AUTH_GOOGLE_SECRET }));
  if (process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET) providers.push(GitHub({ clientId: process.env.AUTH_GITHUB_ID, clientSecret: process.env.AUTH_GITHUB_SECRET }));
  if (!providers.length) return null;
  return {
    secret, providers, basePath: '/api/auth', trustHost: true, useSecureCookies: true,
    session: { strategy: 'jwt', maxAge: 86400 },
    cookies: { sessionToken: { name: cookieName, options: { httpOnly: true, sameSite: 'lax', path: '/', secure: true } } },
    theme: { colorScheme: 'light', brandColor: '#087f5b', logo: '/favicon.svg' },
    callbacks: {
      async signIn({ account, profile, user }) {
        if (!account?.providerAccountId || !['google', 'github'].includes(account.provider)) return false;
        const identity = { id: account.provider + ':' + account.providerAccountId, email: user.email ?? '', fullName: user.name ?? 'Forecaster', emailVerified: account.provider === 'google' && profile?.email_verified === true };
        return accessFor(identity, process.env).allowed;
      },
      async jwt({ token, account, profile, user }) {
        // Only the OAuth callback can assign identity. Ignore client update data.
        if (account && user) {
          token.sub = account.provider + ':' + account.providerAccountId;
          token.name = user.name ?? 'Forecaster';
          token.email = user.email ?? '';
          token.emailVerified = account.provider === 'google' && profile?.email_verified === true;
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

export async function handleAuthRequest(request: Request): Promise<Response> {
  const config = configuration();
  if (!config) return Response.json({ error: 'Sign-in is not configured yet. Please contact the platform operator.' }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } });
  // The request URL is provided by Next/Vercel; never reconstruct it from user headers.
  const response = await Auth(request, config);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export async function runtimeIdentity() {
  if (!configuration()) return null;
  const h = await headers();
  // Deliberately copy ONLY the cookie: Sites headers and bearer headers are untrusted.
  const token = await getToken({ req: { headers: new Headers({ cookie: h.get('cookie') ?? '' }) }, secret: process.env.AUTH_SECRET!, cookieName, salt: cookieName, secureCookie: true });
  if (!token || typeof token.sub !== 'string' || !/^(google|github):[^\s:]{1,80}$/.test(token.sub)) return null;
  const identity: VerifiedIdentity = { id: token.sub, email: typeof token.email === 'string' ? token.email : '', fullName: typeof token.name === 'string' ? token.name : 'Forecaster', emailVerified: token.emailVerified === true };
  const access = accessFor(identity, process.env);
  if (!access.allowed) return null;
  return { ...identity, name: identity.fullName.split(' ')[0], admin: access.admin };
}
