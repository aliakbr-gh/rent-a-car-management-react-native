import { bookingNo, type Booking } from '../features/bookings';
import type { Customer } from '../features/customers';
import type { DocContext } from './context';

export type Template = 'confirm' | 'reminder' | 'overdue' | 'due' | 'thanks';

/** The messages that make sense for what is known; most need a booking. */
export function templatesFor(booking: Booking | null, balance: number): Template[] {
  const list: Template[] = [];
  if (booking?.status === 'reserved') {
    list.push('confirm');
  }
  if (booking?.status === 'active') {
    list.push('reminder', 'overdue');
  }
  if (balance > 0) {
    list.push('due');
  }
  return [...list, 'thanks'];
}

export function messageText(
  template: Template,
  customer: Pick<Customer, 'name' | 'balance'>,
  booking: Booking | null,
  { t, f, settings }: DocContext,
): string {
  const text = t(`message.${template}Text`, {
    name: customer.name,
    balance: f.money(customer.balance),
    number: booking ? f.ltr(bookingNo(booking.id)) : '',
    car: booking ? `${booking.make} ${booking.model} ${f.ltr(booking.reg_no)}` : '',
    from: booking ? f.moment(booking.start_at) : '',
    to: booking ? f.moment(booking.end_at) : '',
    total: booking ? f.money(booking.total) : '',
  });
  const sender = [settings.businessName, settings.businessPhone && f.ltr(settings.businessPhone)];
  return [text, sender.filter(Boolean).join('\n')].filter(Boolean).join('\n\n');
}

export const whatsappUrl = (key: string, text: string) =>
  `https://wa.me/${key}?text=${encodeURIComponent(text)}`;
export const smsUrl = (key: string, text: string) =>
  `sms:+${key}?body=${encodeURIComponent(text)}`;
export const telUrl = (key: string) => `tel:+${key}`;
