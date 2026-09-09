import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { createClient } from '@libsql/client';
import { encode } from '@auth/core/jwt';
import { migrate } from '../scripts/migration-engine.mjs';

const output = new URL('../.sites-runtime/vercel-tests/', import.meta.url);
await mkdir(output, { recursive: true });
await build({ entryPoints: Object.fromEntries(['database', 'auth', 'auth-policy'].map(name => [name, new URL('../deployment/vercel/' + name + '.ts', import.meta.url).pathname]).concat([['health', new URL('../app/api/health/route.ts', import.meta.url).pathname]])), outdir: output.pathname, bundle: true, platform: 'node', format: 'esm', packages: 'external', outExtension: { '.js': '.mjs' }, plugins: [{ name: 'request-headers', setup(b) { b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'headers', namespace: 'test' })); b.onResolve({ filter: /^@\/lib\/server$/ }, () => ({ path: 'server', namespace: 'test' })); b.onLoad({ filter: /.*/, namespace: 'test' }, args => ({ contents: args.path === 'headers' ? 'export const headers = async () => globalThis.vercelTestHeaders;' : 'export const database = () => globalThis.vercelTestDatabase;' })); } }] });
const { adaptLibsql } = await import(new URL('database.mjs', output));
const { accessFor, safeCallback, oauthIdentity, validIdentityId } = await import(new URL('auth-policy.mjs', output));
const { runtimeIdentity, handleAuthRequest, runtimeAuthentication, configuration } = await import(new URL('auth.mjs', output));
const { GET: health } = await import(new URL('health.mjs', output));

test('backend readiness rejects a database missing the final migration', async () => {
  const client = createClient({ url: ':memory:' });
  try {
    globalThis.vercelTestDatabase = adaptLibsql(client);
    assert.equal((await health()).status, 503);
    await migrate(client, new URL('../drizzle/', import.meta.url));
    const healthy = await health();
    assert.equal(healthy.status, 200);
    assert.deepEqual(await healthy.json(), { status: 'ok' });
    await client.execute('ALTER TABLE custom_markets DROP COLUMN version');
    assert.equal((await health()).status, 503);
  } finally { client.close(); }
});

test('libSQL adapter preserves atomic receipts, change counts and SQLite semantics', async () => {
  const client = createClient({ url: ':memory:' });
  try {
    const db = adaptLibsql(client);
    await client.executeMultiple('CREATE TABLE receipts(id TEXT PRIMARY KEY); CREATE TABLE wallet(id TEXT PRIMARY KEY, balance INTEGER); CREATE TABLE audit(id INTEGER PRIMARY KEY); INSERT INTO wallet VALUES (\'alice\',100);');
    await assert.rejects(db.batch([db.prepare('INSERT INTO receipts VALUES (?)').bind('failed'), db.prepare('UPDATE wallet SET balance=10'), db.prepare('INSERT INTO missing VALUES (1)')]));
    assert.equal(await db.prepare('SELECT id FROM receipts').first(), null);
    assert.equal((await db.prepare('SELECT balance FROM wallet').first()).balance, 100);
    const result = await db.batch([db.prepare('UPDATE wallet SET balance=90 WHERE id=?').bind('alice'), db.prepare('INSERT INTO audit DEFAULT VALUES')]);
    assert.deepEqual(result.map(r => r.meta.changes), [1, 1]);
    await db.batch([db.prepare('UPDATE wallet SET balance=0 WHERE id=?').bind('missing'), db.prepare('INSERT INTO audit SELECT 2 WHERE changes()>0')]);
    assert.equal((await db.prepare('SELECT COUNT(*) n FROM audit').first()).n, 1);
    await db.batch([db.prepare('UPDATE wallet SET balance=80 WHERE id=?').bind('alice'), db.prepare('INSERT INTO audit SELECT 2 WHERE changes()>0')]);
    assert.equal((await db.prepare('SELECT COUNT(*) n FROM audit').first()).n, 2);
    assert.deepEqual((await db.prepare("SELECT value FROM json_each(?) WHERE julianday('now') > 0").bind('[1,2]').all()).results, [{ value: 1 }, { value: 2 }]);
    const once = () => db.batch([db.prepare('INSERT INTO receipts VALUES (?)').bind('once'), db.prepare('UPDATE wallet SET balance=balance-10')]);
    const race = await Promise.allSettled([once(), once()]);
    assert.equal(race.filter(r => r.status === 'fulfilled').length, 1);
    assert.equal((await db.prepare('SELECT balance FROM wallet').first()).balance, 70);
    await assert.rejects(db.batch([adaptLibsql(createClient({ url: ':memory:' })).prepare('SELECT 1')]));
    assert.throws(() => db.prepare('SELECT ?').bind(undefined));
  } finally { client.close(); }
});

test('all six migration files apply once and altered migrations fail closed', async () => {
  const client = createClient({ url: ':memory:' });
  const directory = await mkdtemp(tmpdir() + '/yebehu-migration-');
  try {
    assert.equal(await migrate(client, new URL('../drizzle/', import.meta.url)), 6);
    assert.equal(await migrate(client, new URL('../drizzle/', import.meta.url)), 0);
    assert.equal((await client.execute('SELECT COUNT(*) n FROM yebehu_schema_migrations')).rows[0].n, 6);
    await client.execute("UPDATE yebehu_schema_migrations SET checksum='tampered' WHERE name=(SELECT MIN(name) FROM yebehu_schema_migrations)");
    await assert.rejects(migrate(client, new URL('../drizzle/', import.meta.url)), /changed/);
    const isolated = createClient({ url: ':memory:' });
    try {
      await writeFile(directory + '/0000_broken.sql', 'CREATE TABLE partial(id TEXT);\n--> statement-breakpoint\nINSERT INTO missing VALUES(1);');
      await assert.rejects(migrate(isolated, pathToFileURL(directory + '/')));
      assert.equal((await isolated.execute("SELECT name FROM sqlite_master WHERE name='partial'")).rows.length, 0);
    } finally { isolated.close(); }
  } finally { client.close(); await rm(directory, { recursive: true, force: true }); }
});

test('Vercel authenticates encrypted cookies and ignores forged Sites headers', async () => {
  const keys = ['AUTH_SECRET', 'AUTH_GOOGLE_ID', 'AUTH_GOOGLE_SECRET', 'APP_ACCESS_MODE', 'ADMIN_USER_IDS', 'ALLOWED_USER_IDS', 'ALLOWED_EMAILS'];
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  try {
    Object.assign(process.env, { AUTH_SECRET: 'isolated-test-secret-not-a-deployed-key-123456789', AUTH_GOOGLE_ID: 'test-client', AUTH_GOOGLE_SECRET: 'test-client-secret', APP_ACCESS_MODE: 'private', ADMIN_USER_IDS: 'google:alice', ALLOWED_USER_IDS: '', ALLOWED_EMAILS: '' });
    globalThis.vercelTestHeaders = new Headers({ 'oai-authenticated-user-id': 'google:alice', 'oai-authenticated-user-email': 'admin@example.test' });
    assert.equal(await runtimeIdentity(), null);
    const cookieName = '__Secure-yebehu.session-token';
    const token = await encode({ token: { sub: 'google:alice', name: 'Alice Forecaster', email: 'alice@example.test', emailVerified: true }, secret: process.env.AUTH_SECRET, salt: cookieName, maxAge: 60 });
    globalThis.vercelTestHeaders = new Headers({ cookie: cookieName + '=' + token });
    assert.deepEqual(await runtimeIdentity(), { id: 'google:alice', name: 'Alice', fullName: 'Alice Forecaster', email: 'alice@example.test', emailVerified: true, admin: true });
    process.env.ADMIN_USER_IDS = '';
    assert.equal(await runtimeIdentity(), null, 'access removal takes effect without waiting for token expiry');
    process.env.APP_ACCESS_MODE = 'public';
    assert.equal((await runtimeIdentity()).admin, false);
    globalThis.vercelTestHeaders = new Headers({ cookie: cookieName + '=forged' });
    assert.equal(await runtimeIdentity(), null);
    const expired = await encode({ token: { sub: 'google:alice' }, secret: process.env.AUTH_SECRET, salt: cookieName, maxAge: -60 });
    globalThis.vercelTestHeaders = new Headers({ cookie: cookieName + '=' + expired });
    assert.equal(await runtimeIdentity(), null);
    delete process.env.AUTH_SECRET;
    assert.equal(await runtimeIdentity(), null);
    assert.equal((await handleAuthRequest(new Request('https://example.test/api/auth/signin'))).status, 503);
  } finally { for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } }
});

test('private membership, admin grants and callback URLs cannot be spoofed', () => {
  const member = { id: 'google:42', email: 'owner@example.test', fullName: 'Member', emailVerified: false };
  assert.equal(accessFor(member, { ALLOWED_EMAILS: member.email }).allowed, false);
  assert.deepEqual(accessFor({ ...member, emailVerified: true }, { ALLOWED_EMAILS: member.email }), { allowed: true, admin: false });
  assert.deepEqual(accessFor(member, { ADMIN_USER_IDS: 'google:42' }), { allowed: true, admin: true });
  assert.equal(accessFor(member, {}).allowed, false);
  assert.equal(safeCallback('https://evil.test', 'https://yebehu.test'), 'https://yebehu.test/');
  assert.equal(safeCallback('//evil.test', 'https://yebehu.test'), 'https://yebehu.test/');
  assert.equal(safeCallback('/research?market=ghana', 'https://yebehu.test'), 'https://yebehu.test/research?market=ghana');
  for (const path of ['/signin', '/signin?callbackUrl=/signin', '/api/auth', '/api/auth/signin']) assert.equal(safeCallback(path, 'https://yebehu.test'), 'https://yebehu.test/');
});

test('Microsoft accounts use tenant-scoped subjects and cannot authorize through email claims', () => {
  const tid = '9188040d-6c67-4c5b-b112-36a304b66dad';
  const account = { provider: 'microsoft-entra-id', providerAccountId: 'outlook-subject' };
  const user = { email: 'owner@outlook.com', name: 'Outlook Member' };
  const identity = oauthIdentity(account, { tid, sub: 'outlook-subject', email_verified: true }, user);
  assert.equal(identity.id, 'microsoft-entra-id:' + tid + ':outlook-subject');
  assert.equal(identity.emailVerified, false);
  assert.equal(accessFor(identity, { ALLOWED_EMAILS: user.email }).allowed, false);
  assert.deepEqual(accessFor(identity, { ALLOWED_USER_IDS: identity.id }), { allowed: true, admin: false });
  assert.deepEqual(accessFor(identity, { ADMIN_USER_IDS: identity.id }), { allowed: true, admin: true });
  assert.equal(oauthIdentity(account, { tid: 'invalid', sub: 'outlook-subject' }, user), null);
  assert.equal(oauthIdentity(account, { tid, sub: 'different-subject' }, user), null);
  assert.equal(oauthIdentity({ provider: 'unknown', providerAccountId: '42' }, {}, user), null);
  assert.equal(validIdentityId('microsoft-entra-id:outlook-subject'), false);
  const google = { provider: 'google', providerAccountId: '42' };
  assert.equal(oauthIdentity(google, { email_verified: true }, { email: 'owner@outlook.com' }).emailVerified, false);
  assert.equal(oauthIdentity(google, { email_verified: true }, { email: 'owner@gmail.com' }).emailVerified, true);
  assert.equal(oauthIdentity(google, { email_verified: true, hd: 'company.example' }, { email: 'owner@company.example' }).emailVerified, true);
  assert.equal(oauthIdentity(google, { email_verified: false, hd: 'company.example' }, { email: 'owner@company.example' }).emailVerified, false);
});

test('Microsoft-only sign-in exposes safe provider options, rejects forged CSRF and validates encrypted sessions', async () => {
  const keys = ['AUTH_SECRET', 'AUTH_GOOGLE_ID', 'AUTH_GOOGLE_SECRET', 'AUTH_GITHUB_ID', 'AUTH_GITHUB_SECRET', 'AUTH_MICROSOFT_ENTRA_ID_ID', 'AUTH_MICROSOFT_ENTRA_ID_SECRET', 'AUTH_MICROSOFT_ENTRA_ID_ISSUER', 'APP_ACCESS_MODE', 'ADMIN_USER_IDS', 'ALLOWED_USER_IDS', 'ALLOWED_EMAILS'];
  const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  try {
    keys.forEach(key => delete process.env[key]);
    Object.assign(process.env, { AUTH_SECRET: 'isolated-microsoft-test-secret-1234567890', AUTH_MICROSOFT_ENTRA_ID_ID: 'isolated-client-id', AUTH_MICROSOFT_ENTRA_ID_SECRET: 'isolated-client-secret', APP_ACCESS_MODE: 'public' });
    const config = configuration();
    const microsoft = config.providers[0];
    assert.equal(microsoft.id, 'microsoft-entra-id');
    assert.equal(microsoft.options.authorization.params.scope, 'openid profile email');
    assert.equal(microsoft.options.issuer, 'https://login.microsoftonline.com/common/v2.0');
    const options = runtimeAuthentication();
    assert.equal(options.providers[0].name, 'Microsoft');
    assert.equal(JSON.stringify(options).includes('isolated-client'), false);
    const providers = await handleAuthRequest(new Request('https://yebehu.vercel.app/api/auth/providers'));
    assert.equal(providers.status, 200);
    assert.equal((await providers.json())['microsoft-entra-id'].name, 'Microsoft');
    const csrf = await handleAuthRequest(new Request('https://yebehu.vercel.app/api/auth/csrf'));
    assert.ok((await csrf.json()).csrfToken);
    assert.match(csrf.headers.get('set-cookie'), /HttpOnly/i);
    const rejected = await handleAuthRequest(new Request('https://yebehu.vercel.app/api/auth/signin/microsoft-entra-id', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'csrfToken=forged&callbackUrl=https%3A%2F%2Fevil.example' }));
    assert.equal(rejected.status, 302);
    assert.ok(rejected.headers.get('location').startsWith('https://yebehu.vercel.app/signin'));
    assert.ok(!rejected.headers.get('location').includes('login.microsoftonline.com'));
    const tid = '9188040d-6c67-4c5b-b112-36a304b66dad';
    const account = { provider: 'microsoft-entra-id', providerAccountId: 'outlook-subject' };
    const profile = { tid, sub: 'outlook-subject', email_verified: true };
    const user = { name: 'Outlook Member', email: 'owner@outlook.com' };
    const mapped = await config.callbacks.jwt({ token: {}, account, profile, user });
    assert.equal(mapped.emailVerified, false);
    assert.equal(mapped.sub, 'microsoft-entra-id:' + tid + ':outlook-subject');
    const unchanged = await config.callbacks.jwt({ token: mapped, trigger: 'update', session: { sub: 'google:administrator', emailVerified: true } });
    assert.deepEqual(unchanged, mapped);
    const cookieName = '__Secure-yebehu.session-token';
    const encoded = await encode({ token: mapped, secret: process.env.AUTH_SECRET, salt: cookieName, maxAge: 60 });
    globalThis.vercelTestHeaders = new Headers({ cookie: cookieName + '=' + encoded });
    assert.equal((await runtimeIdentity()).id, mapped.sub);
    process.env.APP_ACCESS_MODE = 'private';
    process.env.ALLOWED_EMAILS = user.email;
    assert.equal(await runtimeIdentity(), null);
    process.env.ALLOWED_USER_IDS = mapped.sub;
    assert.equal((await runtimeIdentity()).admin, false);
    process.env.ADMIN_USER_IDS = mapped.sub;
    assert.equal((await runtimeIdentity()).admin, true);
  } finally { for (const key of keys) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } }
});
