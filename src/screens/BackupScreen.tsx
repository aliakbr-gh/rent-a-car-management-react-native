import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useApp } from '../app/AppContext';
import type { DriveFile } from '../backup/drive';
import { connectDrive, connectedAccount, disconnectDrive, drive } from '../backup/google';
import {
  backupToDrive, hasSafetyCopy, pickBackup, readSafetyCopy, restoreBackup, saveBackupFile, shareBackup,
} from '../backup/service';
import { readSnapshot } from '../backup/snapshot';
import { saveSettings } from '../features/settings';
import { Button, IconButton } from '../ui/Button';
import { useAction, useFeedback } from '../ui/Feedback';
import { ChipsField } from '../ui/Fields';
import { Cloud, Database, Share, Trash, Undo } from '../ui/icons';
import { Card, Empty, Row, Screen, Section } from '../ui/Layout';
import { Txt } from '../ui/Text';
import { colors, space } from '../ui/theme';
import { toMoment } from '../utils/dates';

export function BackupScreen() {
  const { db, t, f, settings } = useApp();
  const { confirm, toast } = useFeedback();
  const { run, busy } = useAction();
  const [email, setEmail] = useState<string | null>(null);
  const [copies, setCopies] = useState<DriveFile[]>();
  const [safety, setSafety] = useState(false);
  const when = (iso: string) => f.moment(toMoment(new Date(iso)));
  const last = (iso: string) => (iso ? t('backup.last', { date: when(iso) }) : t('backup.never'));

  const refresh = useCallback(async () => setCopies(await drive.list()), []);
  useEffect(() => {
    hasSafetyCopy().then(setSafety, () => undefined);
    connectedAccount().then(setEmail, () => undefined);
  }, []);
  useEffect(() => {
    if (email) {
      run(refresh);
    }
    // Loads once per account; later changes call refresh themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [email]);

  const restore = async (read: () => Promise<string | null>) => {
    let text: string | null = null;
    if (!(await run(async () => {
      text = await read();
      if (text != null) {
        readSnapshot(text);
      }
    })) || text == null) {
      return;
    }
    const { info } = readSnapshot(text);
    const yes = await confirm({
      message: t('backup.restoreAsk', {
        date: when(info.createdAt), cars: f.number(info.cars), customers: f.number(info.customers), bookings: f.number(info.bookings),
      }),
      action: t('backup.restoreAction'),
      danger: true,
    });
    if (yes && (await run(() => restoreBackup(db, text!), t('backup.restored')))) {
      setSafety(true);
    }
  };

  return (
    <Screen title={t('screens.backup')}>
      <Section title={t('backup.file')}>
        <Card>
          <Txt>{t('backup.fileHint')}</Txt>
          <Txt v="small" color={colors.muted}>{last(settings.lastFileBackup)}</Txt>
          <Button icon={Database} label={t('backup.make')} busy={busy}
            onPress={() => run(async () => {
              if (await saveBackupFile(db)) {
                toast(t('backup.done'));
              }
            })} />
          <Button kind="secondary" icon={Share} label={t('backup.share')} disabled={busy} onPress={() => run(() => shareBackup(db))} />
          <Button kind="secondary" icon={Undo} label={t('backup.restore')} disabled={busy} onPress={() => restore(pickBackup)} />
          <Txt v="small" color={colors.muted}>{t('backup.restoreHint')}</Txt>
          {safety && (
            <Button kind="dangerSoft" label={t('backup.undoRestore')} disabled={busy} onPress={() => restore(readSafetyCopy)} />
          )}
        </Card>
      </Section>
      <Section title={t('backup.drive')}>
        <Card>
          <Txt>{t('backup.driveHint')}</Txt>
          <Txt v="small" color={colors.muted}>{last(settings.lastDriveBackup)}</Txt>
          {!email ? (
            <Button icon={Cloud} label={t('backup.signIn')} busy={busy}
              onPress={() => run(async () => setEmail(await connectDrive()))} />
          ) : (
            <>
              <Txt v="small">{t('backup.signedIn', { email: f.ltr(email) })}</Txt>
              <Button icon={Cloud} label={t('backup.upload')} busy={busy}
                onPress={() => run(async () => {
                  await backupToDrive(db, drive);
                  await refresh();
                }, t('backup.done'))} />
              <ChipsField label={t('backup.auto')} value={settings.driveAutoBackup}
                options={(['on', 'off'] as const).map(value => ({ value, label: t(`backup.${value}`) }))}
                onChange={driveAutoBackup => saveSettings(db, { driveAutoBackup })} />
              <Button kind="secondary" label={t('backup.signOut')} disabled={busy}
                onPress={() => run(async () => {
                  await disconnectDrive();
                  setEmail(null);
                  setCopies(undefined);
                })} />
            </>
          )}
        </Card>
      </Section>
      {!!email && copies && (
        <Section title={t('backup.copies')}>
          <View style={{ gap: space.s }}>
            {copies.map(file => (
              <Row
                key={file.id}
                title={when(file.createdTime)}
                subtitle={f.ltr(`${Math.max(1, Math.round(file.size / 1024))} KB`)}
                onPress={() => restore(() => drive.download(file.id))}
                action={
                  <IconButton icon={Trash} color={colors.danger} label={t('common.delete')}
                    onPress={async () => {
                      if (await confirm({ message: t('backup.deleteAsk'), action: t('common.delete'), danger: true })) {
                        await run(async () => {
                          await drive.remove(file.id);
                          await refresh();
                        }, t('common.deleted'));
                      }
                    }} />
                }
              />
            ))}
          </View>
          {!copies.length && <Empty text={t('backup.noCopies')} />}
        </Section>
      )}
    </Screen>
  );
}
