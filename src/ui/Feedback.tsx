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
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../app/AppContext';
import { Button } from './Button';
import { Sheet } from './Sheet';
import { Txt } from './Text';
import { colors, radius, space } from './theme';

interface ConfirmOptions {
  message: string;
  action?: string;
  danger?: boolean;
}
interface FeedbackValue {
  toast: (message: string, isError?: boolean) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
}

const FeedbackContext = createContext<FeedbackValue | null>(null);

export function useFeedback(): FeedbackValue {
  const value = useContext(FeedbackContext);
  if (!value) {
    throw new Error('useFeedback needs FeedbackProvider');
  }
  return value;
}

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const { t } = useApp();
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);
  const [question, setQuestion] = useState<ConfirmOptions | null>(null);
  const answer = useRef<(yes: boolean) => void>(() => undefined);

  useEffect(() => {
    if (message) {
      const timer = setTimeout(() => setMessage(null), message.isError ? 6000 : 2500);
      return () => clearTimeout(timer);
    }
  }, [message]);

  const toast = useCallback(
    (text: string, isError = false) => setMessage({ text, isError }),
    [],
  );
  const confirm = useCallback((options: ConfirmOptions) => {
    setQuestion(options);
    return new Promise<boolean>(resolve => {
      answer.current = resolve;
    });
  }, []);
  const value = useMemo(() => ({ toast, confirm }), [toast, confirm]);
  const reply = (yes: boolean) => {
    setQuestion(null);
    answer.current(yes);
  };

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {question && (
        <Sheet title={t('common.confirm')} onClose={() => reply(false)}>
          <Txt style={styles.question}>{question.message}</Txt>
          <View style={styles.actions}>
            <Button
              flex
              label={question.action ?? t('common.yes')}
              kind={question.danger ? 'danger' : 'primary'}
              onPress={() => reply(true)}
            />
            <Button flex kind="secondary" label={t('common.cancel')} onPress={() => reply(false)} />
          </View>
        </Sheet>
      )}
      {message && (
        <Pressable
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          onPress={() => setMessage(null)}
          style={[
            styles.toast,
            { bottom: insets.bottom + 76 },
            message.isError && { backgroundColor: colors.danger },
          ]}>
          <Txt color={colors.onPrimary}>{message.text}</Txt>
        </Pressable>
      )}
    </FeedbackContext.Provider>
  );
}

/** Runs an action once at a time, showing its error, or `done` when it succeeds. */
export function useAction() {
  const { f } = useApp();
  const { toast } = useFeedback();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const run = useCallback(
    async (action: () => Promise<unknown>, done?: string): Promise<boolean> => {
      if (running.current) {
        return false;
      }
      running.current = true;
      setBusy(true);
      try {
        await action();
        if (done) {
          toast(done);
        }
        return true;
      } catch (error) {
        toast(f.error(error), true);
        return false;
      } finally {
        running.current = false;
        setBusy(false);
      }
    },
    [f, toast],
  );
  return { run, busy };
}

const styles = StyleSheet.create({
  question: { marginBottom: space.l },
  actions: { flexDirection: 'row', gap: space.m },
  toast: {
    position: 'absolute',
    start: space.l,
    end: space.l,
    backgroundColor: colors.text,
    borderRadius: radius.m,
    padding: space.l,
  },
});
