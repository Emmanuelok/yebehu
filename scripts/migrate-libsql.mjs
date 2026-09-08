import { createClient } from '@libsql/client/web';
import { migrate } from './migration-engine.mjs';
const url = process.env.TURSO_DATABASE_URL, authToken = process.env.TURSO_AUTH_TOKEN;
if (!url || !authToken || !/^(libsql|https):\/\//.test(url)) throw new Error('Configure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN for the intended remote database.');
const client = createClient({ url, authToken });
try { console.log('Applied ' + await migrate(client, new URL('../drizzle/', import.meta.url)) + ' new migrations.'); }
finally { client.close(); }
