import { Database } from '../src/db/database';
import { migrate, MIGRATIONS, SCHEMA_VERSION } from '../src/db/migrations';
import { createTestDb, memoryDriver } from './helpers/testDb';

const put = (db: { run: Database['run'] }, key: string) =>
  db.run('INSERT INTO settings (key, value) VALUES (?, ?)', [key, 'x']);
const keys = async (db: Database) =>
  (await db.all<{ key: string }>('SELECT key FROM settings ORDER BY key')).map(r => r.key);

it('migrates once and can run again safely', async () => {
  const db = await createTestDb();
  await put(db, 'a');
  await migrate(db);
  expect(await keys(db)).toEqual(['a']);
  expect(await db.get('PRAGMA user_version')).toEqual({ user_version: SCHEMA_VERSION });
});

it('refuses a database from a newer app', async () => {
  const db = await createTestDb();
  await db.run(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
  await expect(migrate(db)).rejects.toThrow('databaseTooNew');
});

it('leaves the old version in place when an upgrade fails', async () => {
  const db = new Database(memoryDriver());
  await migrate(db);
  await expect(migrate(db, [...MIGRATIONS, ['CREATE TABLE extra (id)', 'NOT SQL']])).rejects.toThrow();
  expect(await db.get('PRAGMA user_version')).toEqual({ user_version: SCHEMA_VERSION });
  expect(await db.get("SELECT name FROM sqlite_master WHERE name = 'extra'")).toBeNull();
});

it('rolls a failed transaction back and keeps working', async () => {
  const db = await createTestDb();
  await expect(db.transaction(async tx => {
    await tx.run("INSERT INTO settings VALUES ('a','x')");
    throw new Error('stop');
  })).rejects.toThrow('stop');
  await put(db, 'b');
  expect(await keys(db)).toEqual(['b']);
});

it('keeps other statements out of an open transaction', async () => {
  const db = await createTestDb();
  const slow = db.transaction(async tx => {
    await tx.run("INSERT INTO settings VALUES ('a','x')");
    await new Promise<void>(resolve => { setTimeout(resolve, 10); });
    throw new Error('stop');
  }).catch(() => undefined);
  const other = put(db, 'b');
  await Promise.all([slow, other]);
  expect(await keys(db)).toEqual(['b']);
});

it('tells subscribers about committed writes only', async () => {
  const db = await createTestDb();
  const heard = jest.fn();
  const stop = db.subscribe(heard);
  await put(db, 'a');
  await db.all('SELECT 1');
  await db.transaction(async () => { throw new Error('stop'); }).catch(() => undefined);
  expect(heard).toHaveBeenCalledTimes(1);
  stop();
  await put(db, 'b');
  expect(heard).toHaveBeenCalledTimes(1);
});
