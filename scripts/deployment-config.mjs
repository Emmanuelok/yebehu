const providerKeys = [
  ['Google', 'AUTH_GOOGLE_ID', 'AUTH_GOOGLE_SECRET'],
  ['Microsoft', 'AUTH_MICROSOFT_ENTRA_ID_ID', 'AUTH_MICROSOFT_ENTRA_ID_SECRET'],
  ['GitHub', 'AUTH_GITHUB_ID', 'AUTH_GITHUB_SECRET'],
];
export const runtimeKeys = ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'AUTH_SECRET', ...providerKeys.flatMap(([, id, secret]) => [id, secret]), 'AUTH_MICROSOFT_ENTRA_ID_ISSUER', 'APP_ACCESS_MODE', 'ALLOWED_USER_IDS', 'ALLOWED_EMAILS', 'ADMIN_USER_IDS'];

export function deploymentErrors(env) {
  const errors = ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'AUTH_SECRET'].filter(key => !env[key]).map(key => key + ' is missing');
  if (env.TURSO_DATABASE_URL) {
    try {
      const url = new URL(env.TURSO_DATABASE_URL);
      if (!['libsql:', 'https:'].includes(url.protocol) || !url.hostname.includes('.') || url.username || url.password || url.search || url.hash) errors.push('Use a remote encrypted libSQL database URL without embedded credentials');
    } catch { errors.push('TURSO_DATABASE_URL is invalid'); }
  }
  if (env.AUTH_SECRET && env.AUTH_SECRET.length < 32) errors.push('AUTH_SECRET must be at least 32 characters');
  if (!providerKeys.some(([, id, secret]) => env[id] && env[secret])) errors.push('Configure Google, Microsoft or GitHub OAuth credentials');
  for (const [name, id, secret] of providerKeys) if (!!env[id] !== !!env[secret]) errors.push(name + ' needs both ' + id + ' and ' + secret);
  if (env.AUTH_MICROSOFT_ENTRA_ID_ISSUER && !/^https:\/\/login\.microsoftonline\.com\/(common|organizations|consumers|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/v2\.0\/?$/i.test(env.AUTH_MICROSOFT_ENTRA_ID_ISSUER)) errors.push('Use the Microsoft Entra common, organizations, consumers or tenant HTTPS issuer');
  if (!['private', 'public'].includes(env.APP_ACCESS_MODE ?? 'private')) errors.push('APP_ACCESS_MODE must be private or public');
  const entries = value => (value ?? '').split(',').map(s => s.trim()).filter(Boolean);
  const idPattern = /^(?:(?:google|github):[^\s:]{1,80}|microsoft-entra-id:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[^\s:]{1,80})$/i;
  for (const key of ['ADMIN_USER_IDS', 'ALLOWED_USER_IDS']) if (entries(env[key]).some(value => !idPattern.test(value))) errors.push(key + ' must contain immutable provider identities');
  const emailMembers = entries(env.ALLOWED_EMAILS);
  if (emailMembers.length && !(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET)) errors.push('Email invitations require Google; use immutable provider IDs for Microsoft and GitHub');
  if (env.APP_ACCESS_MODE !== 'public' && ![env.ADMIN_USER_IDS, env.ALLOWED_USER_IDS, env.ALLOWED_EMAILS].some(value => entries(value).length)) errors.push('Private mode needs an explicit member allowlist');
  return errors;
}

export function runtimeEnvironment(env) {
  // This workflow owns the listed production settings. Empty provider pairs
  // explicitly disable that provider instead of retaining stale credentials.
  return Object.fromEntries(runtimeKeys.map(key => [key, env[key] || '']).concat([
    ['APP_ACCESS_MODE', env.APP_ACCESS_MODE || 'private'],
    ['AUTH_MICROSOFT_ENTRA_ID_ISSUER', env.AUTH_MICROSOFT_ENTRA_ID_ISSUER || 'https://login.microsoftonline.com/common/v2.0'],
    ...['ALLOWED_USER_IDS', 'ALLOWED_EMAILS', 'ADMIN_USER_IDS'].map(key => [key, env[key] || '']),
  ]));
}
