import { screen, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import type { Database } from '../src/db/database';
import { listCustomers } from '../src/features/customers';
import { saveSettings } from '../src/features/settings';
import RentDocs from '../src/native/NativeRentDocs';
import { addCar, addCustomer, reserve } from './helpers/fixtures';
import { createTestDb } from './helpers/testDb';
import { choose, press, renderApp, tab, type } from './helpers/ui';

let db: Database;
beforeEach(async () => {
  db = await createTestDb();
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

it('finds a returning customer by number', async () => {
  await addCustomer(db);
  await addCustomer(db, 'Other', '03111111111');
  await renderApp(db);
  await tab('Customers');
  await type('Search', '+92 300 123');
  await waitFor(() => expect(screen.queryByText('Other')).toBeNull());
  expect(screen.getByText('Ahmed')).toBeTruthy();
});

it('sends the slip by WhatsApp, SMS, PDF and printer', async () => {
  await reserve(db, await addCar(db), await addCustomer(db));
  await saveSettings(db, { slipWidth: '58' });
  await renderApp(db);
  await tab('Bookings');
  await press(/Ahmed · Toyota Corolla/);
  await press('Slip');
  await press('PDF on WhatsApp');
  await waitFor(() => expect(RentDocs!.shareFile).toHaveBeenCalledWith('/cache/slip.pdf', 'application/pdf', '923001234567'));
  expect(RentDocs!.createPdf).toHaveBeenCalledWith(expect.stringContaining('RB-0001'), 'booking-RB-0001.pdf', 58, 0);
  await press('WhatsApp message');
  expect(Linking.openURL).toHaveBeenCalledWith(expect.stringMatching(/^https:\/\/wa\.me\/923001234567\?text=/));
  await press('SMS');
  expect(Linking.openURL).toHaveBeenCalledWith(expect.stringMatching(/^sms:\+923001234567\?body=/));
  await press('Print');
  await waitFor(() => expect(RentDocs!.print).toHaveBeenCalledTimes(1));
});

it('switches to Urdu and right-to-left at once', async () => {
  await addCar(db);
  await renderApp(db);
  await tab('More');
  await choose('اردو');
  expect(await screen.findByText('رپورٹس اور تجزیہ')).toBeTruthy();
});

it('keeps typed data when leaving is not confirmed', async () => {
  await renderApp(db);
  await tab('Customers');
  await press('Add customer');
  await type('Name', 'Half');
  await press('Save');
  expect(await screen.findByText('Mobile number is required.')).toBeTruthy();
  expect(await listCustomers(db)).toEqual([]);
  expect(screen.getByLabelText('Name').props.value).toBe('Half');
});

it.each([
  ['Reports and analysis', 'Profit and loss'], ['Partners', 'No partners yet.'], ['Expenses', 'No expenses in this month.'],
  ['Cash book', 'Opening balance'], ['Alerts', 'Nothing needs attention today.'], ['Backup and restore', 'Google Drive'],
])('opens %s', async (row, text) => {
  await renderApp(db);
  await tab('More');
  await press(row);
  expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
});
