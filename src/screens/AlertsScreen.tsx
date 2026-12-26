import React from 'react';
import { useApp, useQuery } from '../app/AppContext';
import { useNav } from '../app/routes';
import { listAlerts, type Alert } from '../features/analysis';
import { Bell, Calendar, Car, Clock, Key, Settings } from '../ui/icons';
import { List, Row, Screen } from '../ui/Layout';
import { colors } from '../ui/theme';

const ICONS = {
  overdue: Clock, returnToday: Clock, pickup: Key, insurance: Calendar, token: Calendar, serviceDate: Settings, serviceKm: Car,
};

export function AlertRow({ alert }: { alert: Alert }) {
  const { t, f } = useApp();
  const nav = useNav();
  const due =
    alert.due == null
      ? t(alert.km! < 0 ? 'alerts.kmOver' : 'alerts.kmLeft', { n: f.number(Math.abs(alert.km!)) })
      : alert.due.length > 10 ? f.moment(alert.due) : f.date(alert.due);
  return (
    <Row
      icon={ICONS[alert.kind] ?? Bell}
      iconColor={alert.late ? colors.danger : colors.warning}
      title={t(`alerts.${alert.kind}`)}
      subtitle={[alert.car, alert.customer, due].filter(Boolean).join(' · ')}
      onPress={() =>
        alert.bookingId
          ? nav.navigate('Booking', { id: alert.bookingId })
          : nav.navigate('Car', { id: alert.carId })
      }
    />
  );
}

export function AlertsScreen() {
  const { t } = useApp();
  const { data } = useQuery(listAlertsNow);
  return (
    <Screen fixed title={t('screens.alerts')}>
      <List
        data={data}
        keyOf={a => `${a.kind}${a.bookingId ?? a.carId}`}
        render={alert => <AlertRow alert={alert} />}
        empty={t('home.allClear')}
      />
    </Screen>
  );
}
const listAlertsNow = (db: Parameters<typeof listAlerts>[0]) => listAlerts(db);
