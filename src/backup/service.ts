import * as fs from '@dr.pogodin/react-native-fs';
import {
  errorCodes,
  isErrorWithCode,
  keepLocalCopy,
  pick,
  saveDocuments,
} from '@react-native-documents/picker';
import type { Database } from '../db/database';
import { saveSettings, type Settings } from '../features/settings';
import RentDocs from '../native/NativeRentDocs';
import { AppError } from '../utils/errors';
import type { DriveClient } from './drive';
import { backupFileName, createSnapshot, readSnapshot, restoreSnapshot } from './snapshot';

const SAFETY_COPY = `${fs.DocumentDirectoryPath}/before-restore.json`;
const MIME = 'application/json';

const cancelled = (error: unknown) =>
  isErrorWithCode(error) && error.code === errorCodes.OPERATION_CANCELED;

async function writeBackup(db: Database) {
  if (!RentDocs) {
    throw new AppError('documentsUnavailable');
  }
  const now = new Date();
  const name = backupFileName(now);
  return { now, name, path: await RentDocs.writeShared(name, await createSnapshot(db, now)) };
}

/** Lets the person choose where the backup goes. False when they close the dialog. */
export async function saveBackupFile(db: Database): Promise<boolean> {
  const { now, name, path } = await writeBackup(db);
  try {
    const [saved] = await saveDocuments({
      sourceUris: [`file://${path}`], copy: true, mimeType: MIME, fileName: name,
    });
    if (saved.error) {
      throw new Error(saved.error);
    }
  } catch (error) {
    if (cancelled(error)) {
      return false;
    }
    throw error;
  }
  await saveSettings(db, { lastFileBackup: now.toISOString() });
  return true;
}

export async function shareBackup(db: Database): Promise<void> {
  const { path } = await writeBackup(db);
  await RentDocs!.shareFile(path, MIME, '');
}

/** Reads a chosen file without changing anything. Null when the person closes the dialog. */
export async function pickBackup(): Promise<string | null> {
  try {
    const [file] = await pick();
    const [copy] = await keepLocalCopy({
      files: [{ uri: file.uri, fileName: 'restore.json' }],
      destination: 'cachesDirectory',
    });
    if (copy.status !== 'success') {
      throw new AppError('backupDamaged');
    }
    const path = decodeURIComponent(copy.localUri.replace('file://', ''));
    const text = await fs.readFile(path, 'utf8');
    await fs.unlink(path).catch(() => undefined);
    return text;
  } catch (error) {
    if (cancelled(error)) {
      return null;
    }
    throw error;
  }
}

/** Keeps the present data aside, then replaces it. The backup is checked before either. */
export async function restoreBackup(db: Database, text: string) {
  readSnapshot(text);
  await fs.writeFile(SAFETY_COPY, await createSnapshot(db, new Date()), 'utf8');
  return restoreSnapshot(db, text);
}

export const hasSafetyCopy = () => fs.exists(SAFETY_COPY);
export const readSafetyCopy = () => fs.readFile(SAFETY_COPY, 'utf8');

export async function backupToDrive(db: Database, drive: DriveClient): Promise<void> {
  const now = new Date();
  await drive.upload(backupFileName(now), await createSnapshot(db, now));
  await saveSettings(db, { lastDriveBackup: now.toISOString() });
}

const DAY_MS = 86_400_000;
export const driveBackupDue = (
  settings: Pick<Settings, 'driveAutoBackup' | 'lastDriveBackup'>,
  now: Date,
) =>
  settings.driveAutoBackup === 'on' &&
  !(now.getTime() - Date.parse(settings.lastDriveBackup) < DAY_MS);
