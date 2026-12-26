import { open } from '@op-engineering/op-sqlite';
import type { RawDriver } from './database';

export async function openDriver(): Promise<RawDriver> {
  const db = open({ name: 'rent-a-car.sqlite' });
  await db.execute('PRAGMA journal_mode = WAL');
  return {
    execute: async (sql, params) => {
      const result = await db.execute(sql, params);
      return {
        rows: result.rows as never,
        insertId: result.insertId,
        changes: result.rowsAffected,
      };
    },
    close: async () => db.close(),
  };
}
