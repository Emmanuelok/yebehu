import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '@libsql/client';
import { deploymentErrors } from '../scripts/deployment-config.mjs';
import { setupBackend, verifyDatabaseTarget } from '../scripts/setup-backend.mjs';

const env = {
  VERCEL_TOKEN: 'test-vercel-token', TURSO_DATABASE_URL: 'libsql://yebehu-test.turso.io', TURSO_AUTH_TOKEN: 'test-db-token',
  AUTH_SECRET: 'isolated-backend-setup-test-secret-12345678', AUTH_GOOGLE_ID: 'test-google', AUTH_GOOGLE_SECRET: 'test-google-secret',
  AUTH_MICROSOFT_ENTRA_ID_ID: 'test-microsoft', AUTH_MICROSOFT_ENTRA_ID_SECRET: 'test-microsoft-secret', APP_ACCESS_MODE: 'public',
  GITHUB_REPOSITORY: 'Emmanuelok/yebehu', GITHUB_REF: 'refs/heads/main', GITHUB_SHA: 'a'.repeat(40),
};
const project = { id: 'prj_jAawAcOKk1RIjfTrz6lE2dADEYeB', accountId: 'team_G8Fwt1G5TCufG58zqu18buXA', link: { type: 'github', org: 'Emmanuelok', repo: 'yebehu', repoId: 1361566127 } };
const response = data => Response.json(data);

test('setup rejects incomplete providers and unsafe membership before making any request', async () => {
  assert.deepEqual(deploymentErrors(env), []);
  assert.ok(deploymentErrors({ ...env, AUTH_GOOGLE_SECRET: '' }).some(error => error.includes('Google needs both')));
  assert.ok(deploymentErrors({ ...env, TURSO_DATABASE_URL: 'file:./local.db' }).length);
  assert.ok(deploymentErrors({ ...env, APP_ACCESS_MODE: 'private' }).some(error => error.includes('allowlist')));
  assert.ok(deploymentErrors({ ...env, AUTH_MICROSOFT_ENTRA_ID_ISSUER: 'https://evil.example/common/v2.0' }).length);
  assert.ok(deploymentErrors({ ...env, ADMIN_USER_IDS: 'owner@outlook.com' }).length);
  let calls = 0;
  await assert.rejects(setupBackend({ ...env, VERCEL_TOKEN: '' }, { request: async () => { calls++; } }), /VERCEL_TOKEN/);
  await assert.rejects(setupBackend({ ...env, GITHUB_REF: 'refs/heads/untrusted' }, { request: async () => { calls++; } }), /main/);
  assert.equal(calls, 0);
});

test('database setup refuses unrelated tables and never adopts untracked data', async () => {
  const client = createClient({ url: ':memory:' });
  try {
    await verifyDatabaseTarget(client);
    await client.execute('CREATE TABLE unrelated(id TEXT)');
    await assert.rejects(verifyDatabaseTarget(client), /not empty/);
    await client.execute('CREATE TABLE yebehu_schema_migrations(name TEXT, checksum TEXT)');
    await assert.rejects(verifyDatabaseTarget(client), /Untracked/);
    assert.equal((await client.execute("SELECT name FROM sqlite_master WHERE name='unrelated'")).rows.length, 1);
  } finally { client.close(); }
});

test('setup migrates atomically before production-only settings and verifies the Git deployment', async () => {
  const client = createClient({ url: ':memory:' });
  const requests = [], logs = [];
  const request = async (url, options = {}) => {
    requests.push({ url, options });
    if (url.includes('api.github.com')) { assert.equal(options.headers.Authorization, undefined); return response({ object: { sha: env.GITHUB_SHA } }); }
    if (url.includes('/v9/projects/')) return response(project);
    if (url.includes('/env?')) {
      assert.equal((await client.execute('SELECT COUNT(*) n FROM yebehu_schema_migrations')).rows[0].n, 6);
      assert.ok((await client.execute('PRAGMA table_info(custom_markets)')).rows.some(row => row.name === 'version'));
      const entries = JSON.parse(options.body);
      assert.ok(entries.every(entry => entry.target.length === 1 && entry.target[0] === 'production'));
      assert.equal(entries.find(entry => entry.key === 'AUTH_SECRET').value, env.AUTH_SECRET);
      assert.equal(entries.find(entry => entry.key === 'AUTH_SECRET').type, 'sensitive');
      assert.equal(entries.find(entry => entry.key === 'ADMIN_USER_IDS').value, '');
      assert.equal(entries.find(entry => entry.key === 'AUTH_GITHUB_ID').value, '');
      assert.equal(entries.find(entry => entry.key === 'AUTH_GITHUB_SECRET').value, '');
      return response({ created: entries.map(({ key }) => ({ key })), failed: [] });
    }
    if (url.includes('/v13/deployments')) { assert.deepEqual(JSON.parse(options.body).gitSource, { type: 'github', repoId: '1361566127', ref: env.GITHUB_SHA }); return response({ id: 'dpl_test', readyState: 'READY' }); }
    if (url.includes('/v4/aliases/')) return response({ projectId: project.id, deploymentId: 'dpl_test' });
    if (url.endsWith('/api/health')) { assert.equal(options.headers, undefined); return response({ status: 'ok' }); }
    if (url.endsWith('/api/auth/providers')) return response({ google: {}, 'microsoft-entra-id': {} });
    throw new Error('Unexpected request');
  };
  try {
    const result = await setupBackend(env, { request, clientFactory: () => ({ execute: (...args) => client.execute(...args), batch: (...args) => client.batch(...args), close() {} }), log: value => logs.push(value) });
    assert.equal(result.deploymentId, 'dpl_test');
    assert.ok(!logs.join(' ').includes(env.AUTH_SECRET));
    assert.ok(!logs.join(' ').includes(env.TURSO_AUTH_TOKEN));
    assert.ok(requests.filter(item => item.url.includes('api.vercel.com')).every(item => item.url.includes('teamId=' + project.accountId)));
    const replay = await setupBackend(env, { request, clientFactory: () => ({ execute: (...args) => client.execute(...args), batch: (...args) => client.batch(...args), close() {} }), log: value => logs.push(value), deploy: false });
    assert.equal(replay.configured, true);
    assert.ok(logs.some(line => line.includes('0 migrations applied')));
  } finally { client.close(); }
});

test('wrong projects, newer main commits and failed environment writes cannot trigger deployment', async () => {
  let opened = false;
  await assert.rejects(setupBackend(env, { request: async () => response({ ...project, accountId: 'other-team' }), clientFactory: () => { opened = true; } }), /does not match/);
  await assert.rejects(setupBackend(env, { request: async url => response(url.includes('api.github.com') ? { object: { sha: 'b'.repeat(40) } } : project), clientFactory: () => { opened = true; } }), /Main has changed/);
  assert.equal(opened, false);
  const client = createClient({ url: ':memory:' }); let deployed = false;
  try {
    await assert.rejects(setupBackend(env, { log() {}, clientFactory: () => client, request: async url => {
      if (url.includes('/v9/projects/')) return response(project);
      if (url.includes('api.github.com')) return response({ object: { sha: env.GITHUB_SHA } });
      if (url.includes('/env?')) return response({ failed: [{ key: 'AUTH_SECRET' }] });
      deployed = true; return response({});
    } }), /settings were not saved/);
    assert.equal(deployed, false);
  } finally { client.close(); }
});
