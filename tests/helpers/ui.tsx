import { fireEvent, render, screen } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider } from '../../src/app/AppContext';
import { Navigation } from '../../src/app/Navigation';
import type { Database } from '../../src/db/database';
import { FeedbackProvider } from '../../src/ui/Feedback';

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

/** The whole app over a test database. */
export const renderApp = (db: Database) =>
  render(
    <SafeAreaProvider initialMetrics={metrics}>
      <AppProvider db={db}>
        <FeedbackProvider>
          <Navigation />
        </FeedbackProvider>
      </AppProvider>
    </SafeAreaProvider>,
  );

/** The last match is the screen on top. */
export const press = async (name: string | RegExp) => {
  await fireEvent.press((await screen.findAllByRole('button', { name })).at(-1)!);
};
export const choose = async (name: string) => {
  await fireEvent.press((await screen.findAllByRole('radio', { name })).at(-1)!);
};
export const tab = async (name: string) => {
  await fireEvent.press((await screen.findAllByLabelText(new RegExp(name))).at(-1)!);
};
export const type = async (label: string, value: string) => {
  await fireEvent.changeText((await screen.findAllByLabelText(label)).at(-1)!, value);
};
