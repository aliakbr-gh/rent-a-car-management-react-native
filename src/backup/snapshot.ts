import type { Sql, SqlValue } from '../db/database';
import { SCHEMA_VERSION } from '../db/migrations';
import { toMoment } from '../utils/dates';
import { AppError } from '../utils/errors';

const FORMAT = 'rent-a-car-backup';

/** Parents before children, so rows can be inserted in this order and removed in reverse. */
export const TABLES = [
  'settings',
  'partners',
  'cars',
  'car_shares',
  'customers',
  'bookings',
  'payments',
  'expenses',
  'partner_entries',
  'cash_entries',
] as const;
type Table = (typeof TABLES)[number];

/** Columns once, then rows as arrays: far smaller than repeating every column name. */
interface TableData {
  columns: string[];
  rows: SqlValue[][];
}
export interface Snapshot {
  format: typeof FORMAT;
  schema: number;
  createdAt: string;
  checksum: string;
  tables: Partial<Record<Table, TableData>>;
}

/** FNV-1a. Finds damage and cut-off files; it is not protection against tampering. */
function checksum(text: string): string {
  /* eslint-disable no-bitwise */
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  }
  return `${text.length}-${(hash >>> 0).toString(16)}`;
  /* eslint-enable no-bitwise */
}

const columnsOf = async (db: Sql, table: Table) =>
  (await db.all<{ name: string }>(`PRAGMA table_info(${table})`)).map(c => c.name);

export function createSnapshot(db: Sql, now: Date): Promise<string> {
  // One transaction, so the copy cannot mix data from before and after another write.
  return db.transaction(async tx => {
    const tables: Snapshot['tables'] = {};
    for (const table of TABLES) {
      const columns = await columnsOf(tx, table);
      const rows = await tx.all<Record<string, SqlValue>>(`SELECT * FROM ${table}`);
      tables[table] = { columns, rows: rows.map(r => columns.map(c => r[c])) };
    }
    const snapshot: Snapshot = {
      format: FORMAT,
      schema: SCHEMA_VERSION,
      createdAt: now.toISOString(),
      checksum: checksum(JSON.stringify(tables)),
      tables,
    };
    return JSON.stringify(snapshot);
  });
}

export interface SnapshotInfo {
  createdAt: string;
  cars: number;
  customers: number;
  bookings: number;
}

/** Checks a file completely before anything is touched. */
export function readSnapshot(text: string): { snapshot: Snapshot; info: SnapshotInfo } {
  let snapshot: Snapshot;
  try {
    snapshot = JSON.parse(text);
  } catch {
    throw new AppError('backupDamaged');
  }
  if (snapshot?.format !== FORMAT || typeof snapshot.tables !== 'object' || !snapshot.tables) {
    throw new AppError('notABackup');
  }
  if (snapshot.schema > SCHEMA_VERSION) {
    throw new AppError('backupTooNew');
  }
  if (snapshot.checksum !== checksum(JSON.stringify(snapshot.tables))) {
    throw new AppError('backupDamaged');
  }
  const count = (table: Table) => snapshot.tables[table]?.rows.length ?? 0;
  return {
    snapshot,
    info: {
      createdAt: snapshot.createdAt,
      cars: count('cars'),
      customers: count('customers'),
      bookings: count('bookings'),
    },
  };
}

const MAX_PARAMS = 900;

/**
 * Replaces all data with the snapshot, or changes nothing. A backup from an older schema fits
 * because later versions only add columns, which then take their defaults.
 */
export async function restoreSnapshot(db: Sql, text: string): Promise<SnapshotInfo> {
  const { snapshot, info } = readSnapshot(text);
  try {
    await db.transaction(async tx => {
      // Check references once everything is in, whatever the order of the rows.
      await tx.run('PRAGMA defer_foreign_keys = ON');
      for (const table of [...TABLES].reverse()) {
        await tx.run(`DELETE FROM ${table}`);
      }
      for (const table of TABLES) {
        const data = snapshot.tables[table];
        if (!data?.rows.length) {
          continue;
        }
        // Column names come from our own schema; names in the file are only matched, never run.
        const columns = (await columnsOf(tx, table)).filter(c => data.columns.includes(c));
        const positions = columns.map(c => data.columns.indexOf(c));
        const perBatch = Math.floor(MAX_PARAMS / columns.length);
        const tuple = `(${columns.map(() => '?').join(',')})`;
        for (let i = 0; i < data.rows.length; i += perBatch) {
          const batch = data.rows.slice(i, i + perBatch);
          await tx.run(
            `INSERT INTO ${table} (${columns.join(',')}) VALUES ${batch.map(() => tuple).join(',')}`,
            batch.flatMap(row => positions.map(p => row[p])),
          );
        }
      }
    });
  } catch {
    throw new AppError('restoreFailed');
  }
  return info;
}

export function backupFileName(now: Date): string {
  const stamp = toMoment(now).replace(/[-:]/g, '').replace('T', '-');
  return `rent-a-car-${stamp}.json`;
}
