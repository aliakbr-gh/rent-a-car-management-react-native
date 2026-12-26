import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import { Database, type RawDriver, type Row } from '../../src/db/database';
import { migrate } from '../../src/db/migrations';

// Jest's resolver does not know `node:sqlite`, so ask Node for it directly.
const { DatabaseSync } = process.getBuiltinModule('node:sqlite') as {
  DatabaseSync: typeof DatabaseSyncType;
};

/** A real in-memory SQLite engine behind the same interface the phone uses. */
export function memoryDriver(): RawDriver {
  const db = new DatabaseSync(':memory:');
  return {
    execute: async (sql, params = []) => {
      const statement = db.prepare(sql);
      if (statement.columns().length > 0) {
        // Plain copies: node:sqlite rows have no prototype, which breaks toEqual.
        const rows = statement.all(...params).map(row => ({ ...row })) as Row[];
        return { rows, changes: 0 };
      }
      const result = statement.run(...params);
      return {
        rows: [],
        insertId: Number(result.lastInsertRowid),
        changes: Number(result.changes),
      };
    },
    close: async () => db.close(),
  };
}

export async function createTestDb(): Promise<Database> {
  const db = new Database(memoryDriver());
  await migrate(db);
  return db;
}
