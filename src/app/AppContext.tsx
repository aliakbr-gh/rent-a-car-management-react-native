import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, View } from 'react-native';
import type { Database } from '../db/database';
import { DEFAULT_SETTINGS, loadSettings, type Settings } from '../features/settings';
import { i18n, type Translate } from '../i18n';
import { createFormatter, type Formatter } from '../i18n/format';

interface AppValue {
  db: Database;
  settings: Settings;
  t: Translate;
  f: Formatter;
  rtl: boolean;
}

export const AppContext = createContext<AppValue | null>(null);

export function useApp(): AppValue {
  const value = useContext(AppContext);
  if (!value) {
    throw new Error('useApp needs AppProvider');
  }
  return value;
}

export function AppProvider({ db, children }: { db: Database; children: ReactNode }) {
  const [settings, setSettings] = useState<Settings | null>(null);

  useEffect(() => {
    let live = true;
    const load = () =>
      loadSettings(db).then(
        next => {
          if (live) {
            // Same content keeps the same object, so ordinary writes do not re-render the app.
            setSettings(old => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
          }
        },
        () => live && setSettings(old => old ?? DEFAULT_SETTINGS),
      );
    load();
    const unsubscribe = db.subscribe(load);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [db]);

  const value = useMemo(() => {
    if (!settings) {
      return null;
    }
    const t = i18n.getFixedT(settings.language) as unknown as Translate;
    return {
      db,
      settings,
      t,
      f: createFormatter(t, settings.language, settings.currency),
      rtl: settings.language === 'ur',
    };
  }, [db, settings]);

  if (!value) {
    return null;
  }
  return (
    <AppContext.Provider value={value}>
      <View style={[styles.root, value.rtl ? styles.rtl : styles.ltr]}>{children}</View>
    </AppContext.Provider>
  );
}

/**
 * Runs a query and runs it again after every write. The previous result stays on screen meanwhile.
 * `deps` lists what the query reads from the component, as with useEffect.
 */
export function useQuery<T>(
  query: (db: Database) => Promise<T>,
  deps: readonly unknown[] = [],
): { data: T | undefined; failed: boolean; reload: () => void } {
  const { db } = useApp();
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const latest = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(query, deps);

  const reload = useCallback(() => {
    const ticket = ++latest.current;
    run(db).then(
      result => {
        if (ticket === latest.current) {
          setData(result);
          setFailed(false);
        }
      },
      () => ticket === latest.current && setFailed(true),
    );
  }, [db, run]);

  useEffect(() => {
    reload();
    const unsubscribe = db.subscribe(reload);
    return () => {
      unsubscribe();
      // Bumps the shared ticket on purpose: any answer still on its way is now stale.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      latest.current++;
    };
  }, [db, reload]);

  return { data, failed, reload };
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  rtl: { direction: 'rtl' },
  ltr: { direction: 'ltr' },
});
