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
await build({ entryPoints: ['database', 'auth', 'auth-policy'].map(name => new URL('../deployment/vercel/' + name + '.ts', import.meta.url).pathname), outdir: output.pathname, bundle: true, platform: 'node', format: 'esm', packages: 'external', outExtension: { '.js': '.mjs' }, plugins: [{ name: 'request-headers', setup(b) { b.onResolve({ filter: /^next\/headers$/ }, () => ({ path: 'headers', namespace: 'test' })); b.onLoad({ filter: /.*/, namespace: 'test' }, () => ({ contents: 'export const headers = async () => globalThis.vercelTestHeaders;' })); } }] });
const { adaptLibsql } = await import(new URL('database.mjs', output));
const { accessFor, safeCallback } = await import(new URL('auth-policy.mjs', output));
const { runtimeIdentity, handleAuthRequest } = await import(new URL('auth.mjs', output));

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
});
