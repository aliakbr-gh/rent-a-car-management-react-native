import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider } from './src/app/AppContext';
import { Navigation } from './src/app/Navigation';
import { connectedAccount, drive } from './src/backup/google';
import { backupToDrive, driveBackupDue } from './src/backup/service';
import { Database } from './src/db/database';
import { openDriver } from './src/db/driver';
import { migrate } from './src/db/migrations';
import { loadSettings } from './src/features/settings';
import { en } from './src/i18n/en';
import { ur } from './src/i18n/ur';
import { FeedbackProvider } from './src/ui/Feedback';
import { colors } from './src/ui/theme';

async function openDatabase(): Promise<Database> {
  const db = new Database(await openDriver());
  await migrate(db);
  return db;
}

/** Quietly keeps the daily Drive copy. A failure is not worth interrupting anyone at the counter. */
async function dailyDriveBackup(db: Database) {
  if (driveBackupDue(await loadSettings(db), new Date()) && (await connectedAccount())) {
    await backupToDrive(db, drive);
  }
}

export default function App() {
  const [db, setDb] = useState<Database>();
  const [failed, setFailed] = useState(false);
  const start = useCallback(() => {
    setFailed(false);
    openDatabase().then(
      opened => {
        setDb(opened);
        dailyDriveBackup(opened).catch(() => undefined);
      },
      () => setFailed(true),
    );
  }, []);
  useEffect(start, [start]);

  return (
    <SafeAreaProvider>
      <StatusBar barStyle="dark-content" />
      {db && (
        <AppProvider db={db}>
          <FeedbackProvider>
            <Navigation />
          </FeedbackProvider>
        </AppProvider>
      )}
      {failed && (
        // The language setting is in the database that did not open, so say it in both.
        <View style={styles.failed}>
          <Text style={styles.text}>{en.common.startFailed}</Text>
          <Text style={styles.text}>{ur.common.startFailed}</Text>
          <Pressable accessibilityRole="button" onPress={start} style={styles.button}>
            <Text style={styles.label}>{en.common.tryAgain} / {ur.common.tryAgain}</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  failed: { flex: 1, justifyContent: 'center', padding: 24, gap: 16 },
  text: { fontSize: 18, textAlign: 'center', color: colors.text },
  button: { minHeight: 48, justifyContent: 'center', borderRadius: 12, backgroundColor: colors.primary },
  label: { fontSize: 16, textAlign: 'center', color: colors.onPrimary },
});
