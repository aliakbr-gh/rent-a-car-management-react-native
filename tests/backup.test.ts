import { DriveClient } from '../src/backup/drive';
import * as s from '../src/backup/snapshot';
import type { Database } from '../src/db/database';
import { listCars } from '../src/features/cars';
import { saveExpense } from '../src/features/expenses';
import { saveCashEntry } from '../src/features/ledgers';
import { savePartner } from '../src/features/partners';
import { saveSettings } from '../src/features/settings';
import { addCar, addCustomer, complete, reserve } from './helpers/fixtures';
import { createTestDb } from './helpers/testDb';

const NOW = new Date('2026-06-15T10:30:00Z');

/** At least one row in every table. */
async function fill(db: Database) {
  const partner_id = await savePartner(db, { name: 'شراکت دار' });
  const car = await addCar(db, { shares: [{ partner_id, percent: 50 }] });
  const customer = await addCustomer(db, "O'Neil; DROP");
  await complete(db, await reserve(db, car, customer), { received: 100 });
  await saveExpense(db, { date: '2026-06-04', carId: car, category: 'oil', amount: 9.5 });
  await saveCashEntry(db, { date: '2026-06-01', type: 'opening', amount: 10 });
  await saveSettings(db, { language: 'ur' });
}
const dump = (db: Database) =>
  Promise.all(s.TABLES.map(async t => [t, await db.all(`SELECT * FROM ${t} ORDER BY rowid`)] as const));

describe('snapshot', () => {
  it('covers every table in the schema', async () => {
    const db = await createTestDb();
    const rows = await db.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
    );
    expect(rows.map(r => r.name).sort()).toEqual([...s.TABLES].sort());
  });

  it('restores an identical copy over other data', async () => {
    const source = await createTestDb();
    await fill(source);
    const before = await dump(source);
    expect(before.filter(([, rows]) => rows.length === 0)).toEqual([]);
    const target = await createTestDb();
    await addCar(target, { reg_no: 'OLD' });
    const info = await s.restoreSnapshot(target, await s.createSnapshot(source, NOW));
    expect(info).toEqual({ cars: 1, customers: 1, bookings: 1, createdAt: NOW.toISOString() });
    expect(await dump(target)).toEqual(before);
    await s.restoreSnapshot(target, await s.createSnapshot(target, NOW));
    expect(await dump(target)).toEqual(before);
    await addCar(target, { reg_no: 'NEW' });
    expect(await listCars(target)).toHaveLength(2);
  });

  it('handles more rows than fit in one statement', async () => {
    const source = await createTestDb();
    await source.transaction(async tx => {
      for (let i = 0; i < 2500; i++) {
        await tx.run("INSERT INTO cash_entries (date, type, amount) VALUES ('2026-01-01','capital',?)", [i + 1]);
      }
    });
    const target = await createTestDb();
    await s.restoreSnapshot(target, await s.createSnapshot(source, NOW));
    expect(await target.get('SELECT COUNT(*) n FROM cash_entries')).toEqual({ n: 2500 });
  });

  it('refuses bad files and keeps the current data', async () => {
    const db = await createTestDb();
    await fill(db);
    const before = await dump(db);
    const good = await s.createSnapshot(db, NOW);
    const newer = JSON.stringify({ ...JSON.parse(good), schema: 999 });
    const cases: [string, string][] = [
      ['', 'backupDamaged'],
      [good.slice(0, -20), 'backupDamaged'],
      [good.replace('Corolla', 'Corolle'), 'backupDamaged'],
      ['{"a":1}', 'notABackup'],
      ['null', 'notABackup'],
      [newer, 'backupTooNew'],
    ];
    for (const [text, code] of cases) {
      await expect(s.restoreSnapshot(db, text)).rejects.toMatchObject({ code });
    }
    expect(await dump(db)).toEqual(before);
  });

  it('rolls back when references are broken, even with a valid checksum', async () => {
    const source = await createTestDb();
    await source.run('PRAGMA foreign_keys = OFF');
    await source.run("INSERT INTO car_shares (car_id, partner_id, percent) VALUES (77, 88, 10)");
    const target = await createTestDb();
    await fill(target);
    const before = await dump(target);
    await expect(s.restoreSnapshot(target, await s.createSnapshot(source, NOW))).rejects.toThrow('restoreFailed');
    expect(await dump(target)).toEqual(before);
  });

  it('names files by time', () => {
    expect(s.backupFileName(new Date(2026, 5, 15, 10, 30))).toBe('rent-a-car-20260615-1030.json');
  });
});

describe('Google Drive', () => {
  const setup = (...responses: (Response | Error)[]) => {
    const http = jest.fn(async (_url: string, _init?: RequestInit) => {
      const next = responses.shift()!;
      if (next instanceof Error) {
        throw next;
      }
      return next;
    });
    const tokens = { getToken: jest.fn(async () => 'tok'), invalidate: jest.fn(async () => undefined) };
    return { http, tokens, drive: new DriveClient(tokens, http as unknown as typeof fetch) };
  };
  const file = { id: '1', name: 'a.json', createdTime: 'now', size: '12' };

  it('uploads in two steps with the content untouched', async () => {
    const { drive, http } = setup(
      new Response('', { headers: { location: 'https://upload/session' } }),
      Response.json(file),
    );
    expect(await drive.upload('a.json', '{"نام":1}')).toEqual({ ...file, size: 12 });
    expect(http.mock.calls[0][0]).toContain('uploadType=resumable');
    expect(JSON.parse(http.mock.calls[0][1]!.body as string)).toMatchObject({ name: 'a.json', appProperties: { app: 'rent-a-car-backup' } });
    expect(http.mock.calls[1]).toMatchObject(['https://upload/session', { method: 'PUT', body: '{"نام":1}' }]);
  });

  it('lists, downloads and deletes', async () => {
    const { drive, http } = setup(Response.json({ files: [file] }), new Response('data'), new Response(null, { status: 204 }));
    expect(await drive.list()).toEqual([{ ...file, size: 12 }]);
    expect(await drive.download('1')).toBe('data');
    await drive.remove('1');
    expect(http.mock.calls[2]).toMatchObject([expect.stringMatching(/files\/1$/), { method: 'DELETE' }]);
    expect((http.mock.calls[0][1]!.headers as Record<string, string>).Authorization).toBe('Bearer tok');
  });

  it('renews an expired token once', async () => {
    const ok = setup(new Response('', { status: 401 }), new Response('data'));
    expect(await ok.drive.download('1')).toBe('data');
    expect(ok.tokens.invalidate).toHaveBeenCalledTimes(1);
    const bad = setup(new Response('', { status: 401 }), new Response('', { status: 401 }));
    await expect(bad.drive.download('1')).rejects.toThrow('driveSignInAgain');
  });

  it('explains failures', async () => {
    const code = async (r: Response | Error) =>
      setup(r).drive.list().then(() => null, e => e.code);
    expect(await code(new TypeError('Network request failed'))).toBe('noInternet');
    expect(await code(new Response('storageQuotaExceeded', { status: 403 }))).toBe('driveFull');
    expect(await code(new Response('accessNotConfigured', { status: 403 }))).toBe('driveNoAccess');
    expect(await code(new Response('', { status: 500 }))).toBe('driveFailed');
  });
});
