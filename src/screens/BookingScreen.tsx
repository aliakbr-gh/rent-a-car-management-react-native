import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useApp, useQuery } from '../app/AppContext';
import { useNav, useParams } from '../app/routes';
import { billItems } from '../docs/slip';
import { bookingNo, cancelBooking, deleteBooking, getBooking, undoReturn } from '../features/bookings';
import { whatsappOf } from '../features/customers';
import { bookingPayments, deletePayment } from '../features/payments';
import { Button, IconButton } from '../ui/Button';
import { useAction, useFeedback } from '../ui/Feedback';
import { Key, Message, Pencil, Plus, Receipt, Trash, Undo } from '../ui/icons';
import { Empty, Facts, Row, Screen, Section, Stats } from '../ui/Layout';
import { colors, space } from '../ui/theme';
import { round2 } from '../utils/numbers';
import { ContactButtons, StatusBadge } from './shared';

export function BookingScreen() {
  const { db, t, f, settings } = useApp();
  const { id } = useParams<'Booking'>();
  const nav = useNav();
  const { confirm } = useFeedback();
  const { run, busy } = useAction();
  const { data, failed } = useQuery(
    async sql => ({ b: await getBooking(sql, id), payments: await bookingPayments(sql, id) }), [id]);
  if (!data) {
    return <Screen title={bookingNo(id)}>{failed && <Empty text={t('common.loadFailed')} />}</Screen>;
  }
  const { b, payments } = data;
  const balance = round2(b.total - b.paid);
  const form = (name: 'booking' | 'handOver' | 'returnCar') => () =>
    nav.navigate('Form', { form: name, id });
  const ask = async (message: string, action: string, work: () => Promise<unknown>) =>
    (await confirm({ message, action, danger: true })) && run(work);

  return (
    <Screen
      title={f.ltr(bookingNo(id))}
      actions={
        <>
          {(b.status === 'reserved' || b.status === 'active') && (
            <IconButton icon={Pencil} label={t('common.edit')} onPress={form('booking')} />
          )}
          <IconButton icon={Message} label={t('booking.message')}
            onPress={() => nav.navigate('Message', { customerId: b.customer_id, bookingId: id })} />
          <IconButton icon={Receipt} label={t('booking.slip')} color={colors.primary}
            onPress={() => nav.navigate('Slip', { bookingId: id })} />
        </>
      }
      footer={
        <>
          {b.status === 'reserved' && <Button flex icon={Key} label={t('booking.handOver')} onPress={form('handOver')} />}
          {b.status === 'active' && <Button flex icon={Undo} label={t('booking.returnCar')} onPress={form('returnCar')} />}
          <Button
            flex
            kind={b.status === 'returned' && balance > 0 ? 'primary' : 'secondary'}
            icon={Plus}
            label={t('booking.pay')}
            onPress={() => nav.navigate('Form', { form: 'payment', bookingId: id })}
          />
        </>
      }>
      <View style={styles.badges}><StatusBadge booking={b} /></View>
      <Stats
        items={[
          { label: t('common.total'), value: f.money(b.total) },
          {
            label: t(balance < 0 ? 'booking.credit' : 'booking.due'), value: f.money(Math.abs(balance)),
            tone: balance > 0 ? 'bad' : 'good',
          },
        ]}
      />
      <Row
        title={b.customer_name}
        subtitle={f.phone(b.phone_key, settings.countryCode)}
        onPress={() => nav.navigate('Customer', { id: b.customer_id })}
        action={<ContactButtons phone={b.phone_key} whatsapp={whatsappOf(b)} />}
      />
      <Row title={`${b.make} ${b.model}`} subtitle={f.ltr(b.reg_no)} onPress={() => nav.navigate('Car', { id: b.car_id })} />
      <Section title={t('booking.trip')}>
        <Facts
          items={[
            [t('slip.from'), f.moment(b.start_at)],
            [t('slip.to'), f.moment(b.end_at)],
            [t('slip.returned'), b.returned_at && f.moment(b.returned_at)],
            [t('fields.destination'), b.destination],
            [t('fields.driver_name'), b.driver_name],
            [t('slip.kmLimit'), b.km_limit != null && f.number(b.km_limit)],
            [t('slip.kmOut'), b.start_km != null && f.number(b.start_km)],
            [t('slip.kmIn'), b.end_km != null && f.number(b.end_km)],
            [t('fields.fuel_out'), b.fuel_out != null && t(`options.tank.${b.fuel_out}`)],
            [t('fields.fuel_in'), b.fuel_in != null && t(`options.tank.${b.fuel_in}`)],
            [t('fields.damage_note'), b.damage_note],
            [t('fields.notes'), b.notes],
          ]}
        />
      </Section>
      <Section title={t('booking.bill')}>
        <Facts
          items={[
            ...billItems(b, { t, f }),
            [t('common.total'), f.money(b.total)],
            [t('booking.paid'), f.money(b.paid)],
            [t('booking.depositHeld'), b.deposit !== 0 && f.money(b.deposit)],
          ]}
        />
      </Section>
      <Section title={t('booking.payments')}>
        <View style={styles.rows}>
          {payments.map(p => (
            <Row
              key={p.id}
              title={t(`entry.${p.type}`)}
              subtitle={[f.date(p.date), p.type !== 'deposit_used' && t(`method.${p.method}`), p.notes].filter(Boolean).join(' · ')}
              value={f.money(p.amount)}
              onPress={() => nav.navigate('Slip', { bookingId: id, paymentId: p.id })}
              action={
                <IconButton icon={Trash} color={colors.danger} label={`${t('common.delete')}: ${f.money(p.amount)}`}
                  onPress={() => ask(t('common.deleteThis'), t('common.delete'), () => deletePayment(db, p.id))} />
              }
            />
          ))}
        </View>
        {!payments.length && <Empty text={t('customer.noPayment')} />}
      </Section>
      {b.status === 'reserved' && (
        <Button kind="dangerSoft" label={t('booking.cancel')} disabled={busy}
          onPress={() => ask(t('booking.cancelAsk'), t('booking.cancel'), () => cancelBooking(db, id))} />
      )}
      {b.status === 'returned' && (
        <Button kind="secondary" label={t('booking.undo')} disabled={busy}
          onPress={() => ask(t('booking.undoAsk'), t('booking.undo'), () => undoReturn(db, id))} />
      )}
      {b.status === 'cancelled' && !payments.length && (
        <Button kind="dangerSoft" label={t('common.delete')} disabled={busy}
          onPress={async () => {
            if (await ask(t('common.deleteThis'), t('common.delete'), () => deleteBooking(db, id))) {
              nav.goBack();
            }
          }} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row' },
  rows: { gap: space.s },
});
