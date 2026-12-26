import React from 'react';
import { useApp } from '../app/AppContext';
import { useNav } from '../app/routes';
import { openUrl } from '../docs/deliver';
import { telUrl, whatsappUrl } from '../docs/messages';
import { bookingNo, type Booking } from '../features/bookings';
import type { Car } from '../features/cars';
import { IconButton } from '../ui/Button';
import { useFeedback } from '../ui/Feedback';
import { Message, Phone } from '../ui/icons';
import { Badge, Row, type Tone } from '../ui/Layout';
import { colors } from '../ui/theme';
import { nowMoment } from '../utils/dates';

const TONES: Record<Booking['status'], Tone> = {
  reserved: 'info', active: 'good', returned: 'plain', cancelled: 'plain',
};

export function StatusBadge({ booking }: { booking: Pick<Booking, 'status' | 'end_at'> }) {
  const { t } = useApp();
  const late = booking.status === 'active' && booking.end_at < nowMoment();
  return (
    <Badge
      label={t(late ? 'status.overdue' : `status.${booking.status}`)}
      tone={late ? 'bad' : TONES[booking.status]}
    />
  );
}

export function BookingRow({ booking: b }: { booking: Booking }) {
  const { f } = useApp();
  const nav = useNav();
  return (
    <Row
      title={`${b.customer_name} · ${b.make} ${b.model}`}
      subtitle={`${f.ltr(bookingNo(b.id))} · ${f.ltr(b.reg_no)}\n${f.moment(b.start_at)} – ${f.moment(b.returned_at ?? b.end_at)}`}
      badge={<StatusBadge booking={b} />}
      onPress={() => nav.navigate('Booking', { id: b.id })}
    />
  );
}

export function CarBadge({ car }: { car: Pick<Car, 'status' | 'active_booking'> }) {
  const { t } = useApp();
  if (car.active_booking) {
    return <Badge label={t('car.out')} tone="info" />;
  }
  if (car.status === 'active') {
    return <Badge label={t('car.free')} tone="good" />;
  }
  return <Badge label={t(car.status === 'maintenance' ? 'car.workshop' : 'car.retired')} tone="warn" />;
}

/** Opens a link and says so when no app can. */
export function useOpen() {
  const { t } = useApp();
  const { toast } = useFeedback();
  return async (url: string, failure = t('slip.noApp')) => {
    if (!(await openUrl(url))) {
      toast(failure, true);
    }
  };
}

export function ContactButtons({ phone, whatsapp }: { phone: string | null; whatsapp: string }) {
  const { t } = useApp();
  const open = useOpen();
  return (
    <>
      {!!phone && (
        <IconButton icon={Phone} label={t('common.call')} color={colors.primary} onPress={() => open(telUrl(phone))} />
      )}
      {!!whatsapp && (
        <IconButton
          icon={Message}
          label={t('customer.whatsapp')}
          color={colors.success}
          onPress={() => open(whatsappUrl(whatsapp, ''), t('slip.noWhatsapp'))}
        />
      )}
    </>
  );
}
