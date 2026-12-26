import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { ReportKind } from '../docs/reports';
import type { FormName } from '../screens/forms';

export type FormParams = {
  form: FormName;
  /** The record to edit, or the booking to hand over or return. */
  id?: number;
  carId?: number;
  customerId?: number;
  bookingId?: number;
  partnerId?: number;
  /** What was searched for before choosing to add a new customer. */
  search?: string;
};

export type Routes = {
  Tabs: undefined;
  Form: FormParams;
  Booking: { id: number };
  Slip: { bookingId: number; paymentId?: number };
  Message: { customerId: number; bookingId?: number };
  Car: { id: number };
  Customer: { id: number };
  Partners: undefined;
  Partner: { id: number };
  Expenses: undefined;
  Cash: undefined;
  Alerts: undefined;
  Reports: undefined;
  Report: { kind: ReportKind; id?: number };
  Backup: undefined;
};

export const useNav = () => useNavigation<NativeStackNavigationProp<Routes>>();
export const useParams = <K extends keyof Routes>() => useRoute<RouteProp<Routes, K>>().params as NonNullable<Routes[K]>;
