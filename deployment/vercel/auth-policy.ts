export type VerifiedIdentity = { id: string; email: string; fullName: string; emailVerified: boolean };
export type AccessEnvironment = { [key: string]: string | undefined; APP_ACCESS_MODE?: string; ALLOWED_USER_IDS?: string; ALLOWED_EMAILS?: string; ADMIN_USER_IDS?: string };
const list = (value?: string) => (value ?? '').split(',').map(v => v.trim()).filter(Boolean);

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
    if (url.origin !== origin || url.pathname.startsWith('/api/auth/')) return origin + '/';
    return url.href;
  } catch { return origin + '/'; }
}
