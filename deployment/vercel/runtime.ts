import { createClient } from '@libsql/client/web';
import { adaptLibsql } from './database';
import type { Database } from '../../lib/server';
export { runtimeIdentity, handleAuthRequest, runtimeAuthentication } from './auth';

let database: Database | undefined;
export function runtimeDatabase(): Database {
  if (database) return database;
  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;
  if (!url || !authToken || !/^(libsql|https):\/\//.test(url)) throw new Error('Forecast service is temporarily unavailable.');
  database = adaptLibsql(createClient({ url, authToken, intMode: 'number' }));
  return database;
}
