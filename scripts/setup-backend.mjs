import { createClient } from '@libsql/client/web';
import { pathToFileURL } from 'node:url';
import { deploymentErrors, runtimeEnvironment } from './deployment-config.mjs';
import { migrate } from './migration-engine.mjs';

const projectId = 'prj_jAawAcOKk1RIjfTrz6lE2dADEYeB';
const teamId = 'team_G8Fwt1G5TCufG58zqu18buXA';
const repository = 'Emmanuelok/yebehu';

/** Never adopt an unrelated populated database or invent migration receipts. */
export async function verifyDatabaseTarget(client) {
  const tables = (await client.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_litestream_%' AND name NOT LIKE '_libsql_%'")).rows.map(row => String(row.name));
  if (tables.length && !tables.includes('yebehu_schema_migrations')) throw new Error('The database is not empty and has no Yebehu migration history. Use a dedicated empty database or the existing tracked Yebehu database.');
  if (tables.includes('yebehu_schema_migrations')) {
    const receipts = (await client.execute('SELECT name FROM yebehu_schema_migrations')).rows;
    if (!receipts.length && tables.some(name => name !== 'yebehu_schema_migrations')) throw new Error('Untracked database tables cannot be adopted automatically.');
  }
}

/** Credentials are supplied securely by the production GitHub environment. */
export async function setupBackend(env, { request = fetch, clientFactory = createClient, log = console.log, wait = ms => new Promise(resolve => setTimeout(resolve, ms)), deploy = true } = {}) {
  const errors = deploymentErrors(env);
  if (!env.VERCEL_TOKEN) errors.push('VERCEL_TOKEN is missing');
  if (env.GITHUB_REPOSITORY !== repository || env.GITHUB_REF !== 'refs/heads/main' || !/^[0-9a-f]{40}$/.test(env.GITHUB_SHA ?? '')) errors.push('Run setup from the current main branch of Emmanuelok/yebehu');
  if (errors.length) throw new Error(errors.join('\n'));
  const api = async (path, method = 'GET', body) => {
    let response;
    try {
      response = await request('https://api.vercel.com' + path + (path.includes('?') ? '&' : '?') + 'teamId=' + teamId, {
        method, headers: { Authorization: 'Bearer ' + env.VERCEL_TOKEN, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(30000), redirect: 'error',
      });
    } catch { throw new Error('Vercel could not be reached. No credential values were logged.'); }
    if (!response.ok) throw new Error('Vercel setup request failed (' + response.status + '). Check project access; retry after correcting the configuration.');
    return response.json();
  };
  const project = await api('/v9/projects/' + projectId);
  if (project.id !== projectId || project.accountId !== teamId || project.link?.type !== 'github' || project.link.org + '/' + project.link.repo !== repository || String(project.link.repoId) !== '1361566127') throw new Error('The Vercel project does not match the intended team and GitHub repository.');
  // A delayed workflow must not deploy an older commit over newer production code.
  const verifyHead = async () => {
    const head = await request('https://api.github.com/repos/' + repository + '/git/ref/heads/main', { headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000), redirect: 'error' });
    if (!head.ok || (await head.json()).object?.sha !== env.GITHUB_SHA) throw new Error('Main has changed. Run setup again from the latest main commit.');
  };
  await verifyHead();
  const client = clientFactory({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
  try {
    await verifyDatabaseTarget(client);
    const applied = await migrate(client, new URL('../drizzle/', import.meta.url));
    await client.execute('SELECT version FROM custom_markets LIMIT 1');
    await client.execute('SELECT id FROM workspace_notifications LIMIT 1');
    log('Database connected; ' + applied + ' migrations applied. All required schema checks passed.');
  } finally { client.close(); }
  const values = runtimeEnvironment(env);
  const entries = Object.entries(values).map(([key, value]) => ({ key, value, target: ['production'], type: ['TURSO_AUTH_TOKEN', 'AUTH_SECRET', 'AUTH_GOOGLE_SECRET', 'AUTH_GITHUB_SECRET', 'AUTH_MICROSOFT_ENTRA_ID_SECRET'].includes(key) ? 'sensitive' : 'encrypted' }));
  const updated = await api('/v10/projects/' + projectId + '/env?upsert=true', 'POST', entries);
  if (!Array.isArray(updated.failed) || updated.failed.length) throw new Error('Some Vercel settings were not saved or could not be confirmed. Deployment was not started; correct project access and rerun setup.');
  log('Production database and sign-in settings saved. Preview settings were not changed.');
  if (!deploy) return { configured: true };
  await verifyHead();
  let deployment = await api('/v13/deployments', 'POST', { name: 'yebehu', project: projectId, target: 'production', gitSource: { type: 'github', repoId: '1361566127', ref: env.GITHUB_SHA } });
  const id = deployment.id;
  if (typeof id !== 'string' || !id.startsWith('dpl_')) throw new Error('Vercel did not return a deployment identifier. Inspect deployments before retrying.');
  log('Building the configured production release: ' + id);
  for (let i = 0; i < 60 && deployment.readyState !== 'READY'; i++) {
    if (['ERROR', 'CANCELED'].includes(deployment.readyState)) throw new Error('Production build did not complete. Inspect Vercel build logs; the previous release is retained.');
    await wait(10000);
    deployment = await api('/v13/deployments/' + id);
  }
  if (deployment.readyState !== 'READY') throw new Error('Deployment is still building. Inspect Vercel before running setup again.');
  if (deployment.aliasError) throw new Error('The new deployment could not receive its production domain. Inspect Vercel domain settings.');
  let alias;
  for (let i = 0; i < 12; i++) {
    alias = await api('/v4/aliases/yebehu.vercel.app');
    if (alias.projectId === projectId && (alias.deploymentId ?? alias.deployment?.id) === id) break;
    await wait(5000);
  }
  if (alias?.projectId !== projectId || (alias.deploymentId ?? alias.deployment?.id) !== id) throw new Error('The production domain does not point to this deployment. Inspect Vercel before retrying.');
  log('Vercel production deployment is ready.');
  const health = await request('https://yebehu.vercel.app/api/health', { signal: AbortSignal.timeout(30000), redirect: 'error', cache: 'no-store' });
  if (!health.ok || (await health.json()).status !== 'ok') throw new Error('Deployment built, but the production database check failed or is protected. Inspect the health endpoint and Vercel runtime logs.');
  const providers = await request('https://yebehu.vercel.app/api/auth/providers', { signal: AbortSignal.timeout(30000), redirect: 'error', cache: 'no-store' });
  if (!providers.ok) throw new Error('Production sign-in configuration is not responding. Inspect provider configuration.');
  const available = await providers.json();
  const expected = [['AUTH_GOOGLE_ID', 'google'], ['AUTH_MICROSOFT_ENTRA_ID_ID', 'microsoft-entra-id'], ['AUTH_GITHUB_ID', 'github']].filter(([key]) => env[key]).map(([, provider]) => provider).sort();
  if (JSON.stringify(Object.keys(available).sort()) !== JSON.stringify(expected)) throw new Error('Production sign-in providers do not match the configured provider set.');
  log('Production database and provider checks passed. Complete one Google and Microsoft browser sign-in to verify consent and callback registration.');
  return { configured: true, deploymentId: id };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await setupBackend(process.env); }
  catch (error) {
    // Never log raw provider responses, request objects, or database connection details.
    const message = error instanceof Error ? error.message : 'Backend setup failed';
    const secrets = ['VERCEL_TOKEN', 'TURSO_AUTH_TOKEN', 'AUTH_SECRET', 'AUTH_GOOGLE_SECRET', 'AUTH_GITHUB_SECRET', 'AUTH_MICROSOFT_ENTRA_ID_SECRET'].map(key => process.env[key]).filter(Boolean);
    console.error(secrets.reduce((text, secret) => text.replaceAll(secret, '[redacted]'), message));
    process.exitCode = 1;
  }
}
