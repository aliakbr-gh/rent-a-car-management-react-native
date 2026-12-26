import { screen, waitFor } from '@testing-library/react-native';
import type { Database } from '../src/db/database';
import { getBooking, listBookings } from '../src/features/bookings';
import { savePartner } from '../src/features/partners';
import { addCar, addCustomer, reserve } from './helpers/fixtures';
import { createTestDb } from './helpers/testDb';
import { choose, press, renderApp, tab, type } from './helpers/ui';

let db: Database;
beforeEach(async () => { db = await createTestDb(); });

it('adds a shared car from an empty app', async () => {
  await savePartner(db, { name: 'Bilal' });
  await renderApp(db);
  await press('Add a car');
  await type('Registration number', 'lea-55');
  await type('Make', 'Suzuki');
  await type('Model', 'Alto');
  await type('Rent per day', '4,000');
  await choose('Shared with partners');
  await press(/^Partner: /);
  await press('Bilal');
  await type('Share %', '40');
  expect(await screen.findByText('My share: 60%')).toBeTruthy();
  await press('Save');
  await waitFor(async () => {
    expect(await db.get('SELECT reg_no, daily_rate FROM cars')).toEqual({ reg_no: 'LEA-55', daily_rate: 4000 });
  });
  expect(await db.get('SELECT percent FROM car_shares')).toEqual({ percent: 40 });
});

it('books a car for a new customer without losing the form', async () => {
  await addCar(db);
  await renderApp(db);
  await press('New booking');
  await press(/^Car: /);
  await press(/Toyota Corolla/);
  await press(/^Customer: /);
  await type('Search', '0333-5556667');
  await press('New customer');
  // The number searched for is already filled in.
  await waitFor(() => expect(screen.getByLabelText('Mobile number').props.value).toBe('0333-5556667'));
  await type('Name', 'Sana');
  await press('Save');
  expect(await screen.findByRole('button', { name: /^Customer: Sana/ })).toBeTruthy();
  await type('Advance received', '2000');
  await press('Save');
  expect(await screen.findByText('RB-0001')).toBeTruthy();
  expect(await listBookings(db)).toMatchObject([
    { customer_name: 'Sana', rate: 5000, days: 1, total: 5000, paid: 2000, status: 'reserved' },
  ]);
});

it('hands over, takes back and bills a car', async () => {
  const id = await reserve(db, await addCar(db), await addCustomer(db));
  await renderApp(db);
  await tab('Bookings');
  await press(/Ahmed · Toyota Corolla/);
  await press('Hand over');
  await type('Km at hand-over', '1000');
  await press('Save');
  await press('Return car');
  await type('Km at return', '900');
  await press('Save');
  expect(await screen.findByText('Km at return cannot be less than 1000.')).toBeTruthy();
  await type('Km at return', '1300');
  await type('Damage charge', '700');
  await press('Save');
  await waitFor(async () => expect((await getBooking(db, id)).status).toBe('returned'));
  expect(await getBooking(db, id)).toMatchObject({ end_km: 1300, damage_charge: 700 });
});
