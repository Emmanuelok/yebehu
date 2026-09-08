import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';

export async function migrate(client, directory) {
  await client.execute('CREATE TABLE IF NOT EXISTS yebehu_schema_migrations (name TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)');
  const files = (await readdir(directory)).filter(name => /^\d{4}_.+\.sql$/.test(name)).sort();
  const applied = new Map((await client.execute('SELECT name,checksum FROM yebehu_schema_migrations')).rows.map(row => [row.name, row.checksum]));
  for (const name of applied.keys()) if (!files.includes(name)) throw new Error('Applied migration is missing from source: ' + name);
  let count = 0;
  for (const name of files) {
    const sql = await readFile(new URL(name, directory), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    if (applied.has(name)) {
      if (applied.get(name) !== checksum) throw new Error('Applied migration changed: ' + name);
      continue;
    }
    const statements = sql.split('--> statement-breakpoint').map(value => value.trim()).filter(Boolean);
    try {
      // DDL and its unique receipt commit together; parallel runs cannot double-apply.
      await client.batch([...statements, { sql: 'INSERT INTO yebehu_schema_migrations(name,checksum,applied_at) VALUES(?,?,?)', args: [name, checksum, new Date().toISOString()] }], 'write');
      count++;
    } catch (error) {
      const winner = (await client.execute({ sql: 'SELECT checksum FROM yebehu_schema_migrations WHERE name=?', args: [name] })).rows[0];
      if (winner?.checksum !== checksum) throw error;
    }
  }
  return count;
}
