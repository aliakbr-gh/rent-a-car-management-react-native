import type { Sql, SqlValue } from '../db/database';
import { AppError } from '../utils/errors';

/** Inserts when `id` is missing, updates otherwise. Column names always come from our code. */
export async function save(
  tx: Sql,
  table: string,
  id: number | undefined,
  values: Record<string, SqlValue>,
): Promise<number> {
  const columns = Object.keys(values);
  const params = Object.values(values);
  if (id == null) {
    const holes = columns.map(() => '?').join(',');
    return (await tx.run(`INSERT INTO ${table} (${columns.join(',')}) VALUES (${holes})`, params))
      .insertId;
  }
  const sets = columns.map(c => `${c} = ?`).join(', ');
  const { changes } = await tx.run(`UPDATE ${table} SET ${sets} WHERE id = ?`, [...params, id]);
  if (!changes) {
    throw new AppError('notFound');
  }
  return id;
}

export async function mustGet<T>(tx: Sql, sql: string, params: SqlValue[]): Promise<T> {
  const row = await tx.get<T>(sql, params);
  if (!row) {
    throw new AppError('notFound');
  }
  return row;
}

/** Deletes a record nothing depends on; `usedBy` queries say what would be orphaned. */
export async function removeUnused(tx: Sql, table: string, id: number, usedBy: string[]) {
  for (const query of usedBy) {
    if (await tx.get(query, [id])) {
      throw new AppError('inUse');
    }
  }
  await tx.run(`DELETE FROM ${table} WHERE id = ?`, [id]);
}

/** Lets a typed % or _ be found instead of matching everything. */
export const like = (text: string): string =>
  `%${text.trim().replace(/[\\%_]/g, c => `\\${c}`)}%`;
