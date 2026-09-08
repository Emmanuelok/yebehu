const required = ['TURSO_DATABASE_URL', 'TURSO_AUTH_TOKEN', 'AUTH_SECRET'];
const errors = required.filter(key => !process.env[key]).map(key => key + ' is missing');
if (process.env.TURSO_DATABASE_URL && !/^(libsql|https):\/\//.test(process.env.TURSO_DATABASE_URL)) errors.push('Use a remote encrypted libSQL URL');
if (process.env.AUTH_SECRET && process.env.AUTH_SECRET.length < 32) errors.push('AUTH_SECRET must be at least 32 characters');
if (!((process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) || (process.env.AUTH_GITHUB_ID && process.env.AUTH_GITHUB_SECRET))) errors.push('Configure a Google or GitHub OAuth provider');
if (!['private', 'public'].includes(process.env.APP_ACCESS_MODE ?? 'private')) errors.push('APP_ACCESS_MODE must be private or public');
if (process.env.APP_ACCESS_MODE !== 'public' && ![process.env.ADMIN_USER_IDS, process.env.ALLOWED_USER_IDS, process.env.ALLOWED_EMAILS].some(Boolean)) errors.push('Private mode needs an explicit member allowlist');
if (errors.length) { console.error(errors.join('\n')); process.exitCode = 1; }
else console.log('Required deployment configuration is present. Values were not printed.');
