import type { Client, InValue } from '@libsql/client';
import type { Database, Statement } from '../../lib/server';

function parameter(value: unknown): InValue {
  if (value === null || typeof value === 'string' || typeof value === 'bigint') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof ArrayBuffer || value instanceof Uint8Array) return value;
  throw new TypeError('Unsupported database parameter.');
}

class LibsqlStatement implements Statement {
  constructor(readonly client: Client, readonly sql: string, readonly args: InValue[] = []) {}
  bind(...args: unknown[]) { return new LibsqlStatement(this.client, this.sql, args.map(parameter)); }
  async all<T = Record<string, unknown>>() {
    const result = await this.client.execute({ sql: this.sql, args: this.args });
    return { results: result.rows.map(row => Object.fromEntries(result.columns.map(key => [key, row[key]]))) as T[] };
  }
  async first<T = Record<string, unknown>>() { return (await this.all<T>()).results[0] ?? null; }
  async run() {
    const result = await this.client.execute({ sql: this.sql, args: this.args });
    return { meta: { changes: result.rowsAffected } };
  }
}

/** One ordered, atomic write transaction, including connection-local changes(). */
export function adaptLibsql(client: Client): Database {
  return {
    prepare: sql => new LibsqlStatement(client, sql),
    async batch(statements) {
      if (!statements.length) return [];
      const queries = statements.map(statement => {
        if (!(statement instanceof LibsqlStatement) || statement.client !== client) throw new TypeError('Batch statements must belong to this database.');
        return { sql: statement.sql, args: statement.args };
      });
      const results = await client.batch(queries, 'write');
      return results.map(result => ({ meta: { changes: result.rowsAffected } }));
    },
  };
}
