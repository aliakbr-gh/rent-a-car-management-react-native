import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useApp, useQuery } from '../app/AppContext';
import { useNav } from '../app/routes';
import { listBookings, type BookingStatus } from '../features/bookings';
import { carName, listCars } from '../features/cars';
import { listCustomers } from '../features/customers';
import { listPartners } from '../features/partners';
import { IconButton } from '../ui/Button';
import { Chips, Input } from '../ui/Fields';
import { Plus } from '../ui/icons';
import { Badge, List, Row, Screen } from '../ui/Layout';
import { colors, space } from '../ui/theme';
import { BookingRow, CarBadge } from './shared';

const FILTERS: (BookingStatus | 'all')[] = ['all', 'active', 'reserved', 'returned', 'cancelled'];

export function BookingsScreen() {
  const { t } = useApp();
  const nav = useNav();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<(typeof FILTERS)[number]>('all');
  const { data } = useQuery(
    db => listBookings(db, { search, status: status === 'all' ? null : status }), [search, status]);
  return (
    <Screen
      root
      fixed
      title={t('tabs.bookings')}
      actions={
        <IconButton icon={Plus} color={colors.primary} label={t('screens.bookingNew')}
          onPress={() => nav.navigate('Form', { form: 'booking' })} />
      }>
      <View style={styles.tools}>
        <Input label={t('common.search')} placeholder={t('hints.bookingSearch')} value={search} onChange={setSearch} />
        <Chips
          value={status}
          onChange={setStatus}
          options={FILTERS.map(value => ({ value, label: t(value === 'all' ? 'common.all' : `status.${value}`) }))}
        />
      </View>
      <List
        data={data}
        keyOf={b => b.id}
        render={b => <BookingRow booking={b} />}
        empty={t(search ? 'common.nothingFound' : 'booking.noBookings')}
      />
    </Screen>
  );
}

export function CarsScreen() {
  const { t, f } = useApp();
  const nav = useNav();
  const [search, setSearch] = useState('');
  const { data } = useQuery(db => listCars(db, search), [search]);
  return (
    <Screen
      root
      fixed
      title={t('tabs.cars')}
      actions={
        <IconButton icon={Plus} color={colors.primary} label={t('screens.carNew')}
          onPress={() => nav.navigate('Form', { form: 'car' })} />
      }>
      <View style={styles.tools}>
        <Input label={t('common.search')} placeholder={t('hints.carSearch')} value={search} onChange={setSearch} />
      </View>
      <List
        data={data}
        keyOf={c => c.id}
        render={c => (
          <Row
            title={`${carName(c)} · ${f.ltr(c.reg_no)}`}
            subtitle={[
              t('car.perDay', { amount: f.money(c.daily_rate) }),
              c.partner_percent ? t('car.shared', { n: f.number(c.partner_percent) }) : t('car.mine'),
            ].join(' · ')}
            badge={<CarBadge car={c} />}
            onPress={() => nav.navigate('Car', { id: c.id })}
          />
        )}
        empty={t(search ? 'common.nothingFound' : 'car.noCars')}
      />
    </Screen>
  );
}

export function CustomersScreen() {
  const { t, f, settings } = useApp();
  const nav = useNav();
  const [search, setSearch] = useState('');
  const { data } = useQuery(db => listCustomers(db, search), [search]);
  return (
    <Screen
      root
      fixed
      title={t('tabs.customers')}
      actions={
        <IconButton icon={Plus} color={colors.primary} label={t('screens.customerNew')}
          onPress={() => nav.navigate('Form', { form: 'customer', search })} />
      }>
      <View style={styles.tools}>
        <Input label={t('common.search')} placeholder={t('hints.phoneSearch')} value={search} onChange={setSearch} />
      </View>
      <List
        data={data}
        keyOf={c => c.id}
        render={c => (
          <Row
            title={c.name}
            subtitle={`${f.phone(c.phone_key, settings.countryCode)} · ${t('customer.trips')}: ${f.number(c.trips)}`}
            badge={
              c.blocked ? <Badge label={t('customer.blocked')} tone="bad" />
              : c.balance ? (
                <Badge
                  tone={c.balance > 0 ? 'warn' : 'info'}
                  label={`${t(c.balance > 0 ? 'customer.owes' : 'customer.advance')} ${f.money(Math.abs(c.balance))}`}
                />
              ) : undefined
            }
            onPress={() => nav.navigate('Customer', { id: c.id })}
          />
        )}
        empty={t(search ? 'common.nothingFound' : 'customer.noCustomers')}
      />
    </Screen>
  );
}

export function PartnersScreen() {
  const { t, f } = useApp();
  const nav = useNav();
  const { data } = useQuery(listPartners);
  return (
    <Screen
      fixed
      title={t('screens.partners')}
      actions={
        <IconButton icon={Plus} color={colors.primary} label={t('screens.partnerNew')}
          onPress={() => nav.navigate('Form', { form: 'partner' })} />
      }>
      <List
        data={data}
        keyOf={p => p.id}
        render={p => (
          <Row
            title={p.name}
            subtitle={t('partner.cars', { n: f.number(p.cars) })}
            badge={
              p.balance ? (
                <Badge
                  tone={p.balance > 0 ? 'warn' : 'info'}
                  label={`${t(p.balance > 0 ? 'partner.owed' : 'partner.owes')} ${f.money(Math.abs(p.balance))}`}
                />
              ) : undefined
            }
            onPress={() => nav.navigate('Partner', { id: p.id })}
          />
        )}
        empty={t('partner.noPartners')}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  tools: { paddingHorizontal: space.l, paddingTop: space.m, gap: space.s },
});
