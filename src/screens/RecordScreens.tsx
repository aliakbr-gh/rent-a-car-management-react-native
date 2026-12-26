import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useApp, useQuery } from '../app/AppContext';
import { useNav, useParams } from '../app/routes';
import { carResults } from '../features/analysis';
import { bookingNo, listBookings } from '../features/bookings';
import { carName, getCar, getShares } from '../features/cars';
import { getCustomer, whatsappOf } from '../features/customers';
import { customerLedger, partnerLedger, type Ledger } from '../features/ledgers';
import { deletePartnerEntry, getPartner } from '../features/partners';
import { Button, IconButton } from '../ui/Button';
import { useAction, useFeedback } from '../ui/Feedback';
import { FileText, Message, Pencil, Plus, Trash } from '../ui/icons';
import { Badge, Empty, Facts, Row, Screen, Section, Stats } from '../ui/Layout';
import { colors, space } from '../ui/theme';
import { BookingRow, CarBadge, ContactButtons } from './shared';

const RECENT = 20;

export function CarScreen() {
  const { t, f } = useApp();
  const { id } = useParams<'Car'>();
  const nav = useNav();
  const { data, failed } = useQuery(async db => {
    const [car, shares, [result], bookings] = await Promise.all([
      getCar(db, id), getShares(db, id), carResults(db, { from: '1900-01-01', to: '2999-12-31' }, undefined, id),
      listBookings(db, { carId: id, limit: RECENT }),
    ]);
    return { car, shares, result, bookings };
  }, [id]);
  if (!data) {
    return <Screen title="">{failed && <Empty text={t('common.loadFailed')} />}</Screen>;
  }
  const { car, shares, result, bookings } = data;
  const recovered = car.purchase_price ? Math.round((result.profit / car.purchase_price) * 100) : null;
  return (
    <Screen
      title={carName(car)}
      actions={<IconButton icon={Pencil} label={t('common.edit')} onPress={() => nav.navigate('Form', { form: 'car', id })} />}
      footer={
        <>
          <Button flex icon={Plus} label={t('home.newBooking')} disabled={car.status !== 'active'}
            onPress={() => nav.navigate('Form', { form: 'booking', carId: id })} />
          <Button flex kind="secondary" label={t('car.addExpense')}
            onPress={() => nav.navigate('Form', { form: 'expense', carId: id })} />
        </>
      }>
      <View style={styles.badges}>
        <CarBadge car={car} />
        <Badge label={car.partner_percent ? t('car.shared', { n: f.number(car.partner_percent) }) : t('car.mine')} />
      </View>
      <Section title={t('car.result')}>
        <Stats
          items={[
            { label: t('car.income'), value: f.money(result.income) },
            { label: t('car.expenses'), value: f.money(result.expenses) },
            ...(result.partners ? [{ label: t('car.partnersShare'), value: f.money(result.partners) }] : []),
            { label: t('car.profit'), value: f.money(result.profit), tone: result.profit < 0 ? 'bad' as const : 'good' as const },
            { label: t('car.use'), value: f.number(result.daysOut) },
            ...(recovered == null ? [] : [{ label: t('car.recovered'), value: f.percent(recovered) }]),
          ]}
        />
      </Section>
      {shares.length > 0 && (
        <Section title={t('car.partners')}>
          <View style={styles.rows}>
            {shares.map(s => (
              <Row key={s.partner_id} title={s.name} value={f.percent(s.percent)}
                onPress={() => nav.navigate('Partner', { id: s.partner_id })} />
            ))}
          </View>
        </Section>
      )}
      <Section title={t('car.details')}>
        <Facts
          items={[
            [t('fields.reg_no'), f.ltr(car.reg_no)],
            [t('fields.year'), car.year != null && String(car.year)],
            [t('fields.color'), car.color],
            [t('fields.fuel'), t(`options.fuel.${car.fuel}`)],
            [t('fields.transmission'), t(`options.transmission.${car.transmission}`)],
            [t('fields.daily_rate'), f.money(car.daily_rate)],
            [t('fields.km_limit'), car.km_limit != null && f.number(car.km_limit)],
            [t('fields.odometer'), f.number(car.odometer)],
            [t('fields.share_basis'), shares.length > 0 && t(`options.basis.${car.share_basis}`)],
            [t('fields.insurance_expiry'), car.insurance_expiry && f.date(car.insurance_expiry)],
            [t('fields.token_expiry'), car.token_expiry && f.date(car.token_expiry)],
            [t('fields.service_date'), car.service_date && f.date(car.service_date)],
            [t('fields.service_km'), car.service_km != null && f.number(car.service_km)],
            [t('fields.notes'), car.notes],
          ]}
        />
      </Section>
      <Section title={t('booking.busyList')}>
        <View style={styles.rows}>{bookings.map(b => <BookingRow key={b.id} booking={b} />)}</View>
        {!bookings.length && <Empty text={t('booking.noBookings')} />}
      </Section>
    </Screen>
  );
}

function LedgerRows({ ledger, onDelete }: { ledger: Ledger; onDelete?: (id: number) => void }) {
  const { t, f } = useApp();
  const nav = useNav();
  return (
    <View style={styles.rows}>
      {[...ledger.lines].reverse().slice(0, RECENT).map(l => (
        <Row
          key={`${l.kind}${l.id}`}
          title={t(`entry.${l.kind}`)}
          subtitle={[
            f.date(l.date), l.booking_id && f.ltr(bookingNo(l.booking_id)), l.car, l.notes,
            `${t('booking.balance')}: ${f.money(l.balance)}`,
          ].filter(Boolean).join(' · ')}
          value={f.money(l.debit || l.credit)}
          onPress={l.booking_id ? () => nav.navigate('Booking', { id: l.booking_id! }) : undefined}
          action={
            onDelete && (l.kind === 'payout' || l.kind === 'adjustment') ? (
              <IconButton icon={Trash} color={colors.danger} label={t('common.delete')} onPress={() => onDelete(l.id)} />
            ) : undefined
          }
        />
      ))}
    </View>
  );
}

export function CustomerScreen() {
  const { t, f, settings } = useApp();
  const { id } = useParams<'Customer'>();
  const nav = useNav();
  const { data, failed } = useQuery(async db => {
    const [customer, bookings, ledger] = await Promise.all([
      getCustomer(db, id), listBookings(db, { customerId: id, limit: RECENT }), customerLedger(db, id),
    ]);
    return { customer: customer, bookings, ledger };
  }, [id]);
  if (!data) {
    return <Screen title="">{failed && <Empty text={t('common.loadFailed')} />}</Screen>;
  }
  const { customer: c, bookings, ledger } = data;
  return (
    <Screen
      title={c.name}
      actions={
        <>
          <IconButton icon={Pencil} label={t('common.edit')} onPress={() => nav.navigate('Form', { form: 'customer', id })} />
          <IconButton icon={Message} label={t('booking.message')} onPress={() => nav.navigate('Message', { customerId: id })} />
          <IconButton icon={FileText} color={colors.primary} label={t('reports.customer')}
            onPress={() => nav.navigate('Report', { kind: 'customer', id })} />
        </>
      }
      footer={
        <>
          <Button flex icon={Plus} label={t('home.newBooking')} disabled={!!c.blocked}
            onPress={() => nav.navigate('Form', { form: 'booking', customerId: id })} />
          <Button flex kind="secondary" label={t('booking.pay')}
            onPress={() => nav.navigate('Form', { form: 'payment', customerId: id })} />
        </>
      }>
      {!!c.blocked && <View style={styles.badges}><Badge label={t('customer.blocked')} tone="bad" /></View>}
      <Stats
        items={[
          {
            label: t(c.balance < 0 ? 'customer.advance' : 'customer.owes'), value: f.money(Math.abs(c.balance)),
            tone: c.balance > 0 ? 'bad' : 'good',
          },
          { label: t('customer.trips'), value: f.number(c.trips) },
        ]}
      />
      <Row title={f.phone(c.phone_key, settings.countryCode)} subtitle={t('fields.phone')}
        action={<ContactButtons phone={c.phone_key} whatsapp={whatsappOf(c)} />} />
      <Facts
        items={[
          [t('fields.whatsapp'), f.phone(whatsappOf(c), settings.countryCode)],
          [t('fields.cnic'), c.cnic && f.ltr(c.cnic)],
          [t('fields.address'), c.address],
          [t('fields.license_no'), c.license_no && f.ltr(c.license_no)],
          [t('fields.license_expiry'), c.license_expiry && f.date(c.license_expiry)],
          [t('fields.guarantor_name'), c.guarantor_name],
          [t('fields.guarantor_phone'), c.guarantor_phone && f.ltr(c.guarantor_phone)],
          [t('fields.notes'), c.notes],
        ]}
      />
      <Section title={t('booking.history')}>
        <View style={styles.rows}>{bookings.map(b => <BookingRow key={b.id} booking={b} />)}</View>
        {!bookings.length && <Empty text={t('booking.noBookings')} />}
      </Section>
      {ledger.lines.length > 0 && (
        <Section title={t('customer.ledger')}><LedgerRows ledger={ledger} /></Section>
      )}
    </Screen>
  );
}

export function PartnerScreen() {
  const { db, t, f, settings } = useApp();
  const { id } = useParams<'Partner'>();
  const nav = useNav();
  const { confirm } = useFeedback();
  const { run } = useAction();
  const { data, failed } = useQuery(async sql => {
    const [partner, ledger] = await Promise.all([getPartner(sql, id), partnerLedger(sql, id)]);
    return { partner, ledger };
  }, [id]);
  if (!data) {
    return <Screen title="">{failed && <Empty text={t('common.loadFailed')} />}</Screen>;
  }
  const { partner: p, ledger } = data;
  const remove = async (entry: number) => {
    if (await confirm({ message: t('common.deleteThis'), action: t('common.delete'), danger: true })) {
      await run(() => deletePartnerEntry(db, entry), t('common.deleted'));
    }
  };
  return (
    <Screen
      title={p.name}
      actions={
        <>
          <IconButton icon={Pencil} label={t('common.edit')} onPress={() => nav.navigate('Form', { form: 'partner', id })} />
          <IconButton icon={FileText} color={colors.primary} label={t('reports.partner')}
            onPress={() => nav.navigate('Report', { kind: 'partner', id })} />
        </>
      }
      footer={
        <Button flex label={t('screens.partnerEntry')} onPress={() => nav.navigate('Form', { form: 'partnerEntry', partnerId: id })} />
      }>
      <Stats
        items={[
          {
            label: t(p.balance < 0 ? 'partner.owes' : 'partner.owed'), value: f.money(Math.abs(p.balance)),
            tone: p.balance > 0 ? 'warn' : 'good',
          },
          { label: t('tabs.cars'), value: f.number(p.cars) },
        ]}
      />
      {!!p.phone_key && (
        <Row title={f.phone(p.phone_key, settings.countryCode)} subtitle={t('fields.phone')}
          action={<ContactButtons phone={p.phone_key} whatsapp={whatsappOf(p)} />} />
      )}
      <Section title={t('customer.ledger')}>
        <LedgerRows ledger={ledger} onDelete={remove} />
        {!ledger.lines.length && <Empty text={t('partner.noEntries')} />}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', gap: space.s },
  rows: { gap: space.s },
});
