export type VerifiedIdentity = { id: string; email: string; fullName: string; emailVerified: boolean };
export type AccessEnvironment = { [key: string]: string | undefined; APP_ACCESS_MODE?: string; ALLOWED_USER_IDS?: string; ALLOWED_EMAILS?: string; ADMIN_USER_IDS?: string };
const list = (value?: string) => (value ?? '').split(',').map(v => v.trim()).filter(Boolean);

const subject = /^[^\s:]{1,80}$/;
const tenant = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validIdentityId(id: string) {
  const parts = id.split(':');
  if (parts.length === 2 && ['google', 'github'].includes(parts[0])) return subject.test(parts[1]);
  return parts.length === 3 && parts[0] === 'microsoft-entra-id' && tenant.test(parts[1]) && subject.test(parts[2]);
}

/** Called only with the provider profile validated by Auth.js, never browser input. */
export function oauthIdentity(account: { provider: string; providerAccountId: string }, profile: Record<string, unknown> | undefined, user: { email?: string | null; name?: string | null }): VerifiedIdentity | null {
  let id = account.provider + ':' + account.providerAccountId;
  if (account.provider === 'microsoft-entra-id') {
    if (typeof profile?.tid !== 'string' || !tenant.test(profile.tid) || profile.sub !== account.providerAccountId) return null;
    id = account.provider + ':' + profile.tid.toLowerCase() + ':' + account.providerAccountId;
  }
  if (!validIdentityId(id)) return null;
  const email = user.email ?? '';
  // Microsoft/GitHub email claims do not prove current email ownership. Google
  // is authoritative for Gmail and verified Workspace domains, not third-party mail.
  const emailVerified = account.provider === 'google' && profile?.email_verified === true
    && (email.toLowerCase().endsWith('@gmail.com') || (typeof profile.hd === 'string' && profile.hd.length > 0));
  return { id, email, fullName: user.name ?? 'Forecaster', emailVerified };
}

/** Permissions are re-evaluated for every request, never trusted from session input. */
export function accessFor(identity: VerifiedIdentity, environment: AccessEnvironment) {
  const admin = list(environment.ADMIN_USER_IDS).includes(identity.id);
  const allowed = admin || environment.APP_ACCESS_MODE === 'public'
    || list(environment.ALLOWED_USER_IDS).includes(identity.id)
    || (identity.emailVerified && list(environment.ALLOWED_EMAILS).map(v => v.toLowerCase()).includes(identity.email.toLowerCase()));
  return { allowed, admin };
}

export function safeCallback(value: string, origin: string) {
  try {
    const url = new URL(value, origin);
    if (url.origin !== origin || /^\/(?:api\/auth|signin)(?:\/|$)/.test(url.pathname)) return origin + '/';
    return url.href;
  } catch { return origin + '/'; }
}
