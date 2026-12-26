import React from 'react';
import { View } from 'react-native';
import { useApp, useQuery } from '../app/AppContext';
import { useNav } from '../app/routes';
import { dashboard, listAlerts, monthlyTrend } from '../features/analysis';
import { listCars } from '../features/cars';
import { saveSettings } from '../features/settings';
import { Button } from '../ui/Button';
import { BarChart } from '../ui/Chart';
import { Chips } from '../ui/Fields';
import { Card, Empty, Screen, Section, Stats } from '../ui/Layout';
import { Txt } from '../ui/Text';
import { colors, space } from '../ui/theme';
import { Plus } from '../ui/icons';
import { monthOf, today } from '../utils/dates';
import { AlertRow } from './AlertsScreen';

export function HomeScreen() {
  const { db, t, f, settings } = useApp();
  const nav = useNav();
  const { data } = useQuery(async sql => {
    const [now, alerts, trend, cars] = await Promise.all([
      dashboard(sql), listAlerts(sql), monthlyTrend(sql, monthOf(today())), listCars(sql),
    ]);
    return { now, alerts, trend, hasCars: cars.length > 0 };
  });
  if (!data) {
    return <Screen root title={settings.businessName || t('appName')}>{null}</Screen>;
  }
  const { now, alerts, trend } = data;
  const month = trend[trend.length - 1];
  const report = (kind: 'business' | 'dues' | 'partners') => () => nav.navigate('Report', { kind });
  return (
    <Screen root title={settings.businessName || t('appName')}>
      {!data.hasCars && (
        <Card>
          <Chips
            value={settings.language}
            options={(['en', 'ur'] as const).map(value => ({ value, label: t(`language.${value}`) }))}
            onChange={language => saveSettings(db, { language })}
          />
          <Txt>{t('home.welcome')}</Txt>
          <Button icon={Plus} label={t('home.addCar')} onPress={() => nav.navigate('Form', { form: 'car' })} />
        </Card>
      )}
      <Button icon={Plus} label={t('home.newBooking')} onPress={() => nav.navigate('Form', { form: 'booking' })} />
      <Stats
        items={[
          { label: t('home.out'), value: f.number(now.out), tone: 'info' },
          { label: t('home.free'), value: f.number(now.free), tone: 'good' },
          { label: t('home.reserved'), value: f.number(now.reservedNext) },
          { label: t('home.workshop'), value: f.number(now.workshop) },
          { label: t('home.monthIncome'), value: f.money(month.income), onPress: report('business') },
          {
            label: t('home.monthProfit'), value: f.money(month.profit), tone: month.profit < 0 ? 'bad' : 'good',
            onPress: report('business'),
          },
          { label: t('home.receivable'), value: f.money(now.receivable), tone: now.receivable ? 'warn' : undefined, onPress: report('dues') },
          { label: t('home.partnersOwed'), value: f.money(now.partnersOwed), onPress: report('partners') },
        ]}
      />
      <Section
        title={t('home.attention')}
        action={alerts.length > 4 && (
          <Txt v="strong" color={colors.primary} accessibilityRole="button" onPress={() => nav.navigate('Alerts')}>
            {t('common.seeAll')}
          </Txt>
        )}>
        <View style={{ gap: space.s }}>
          {alerts.slice(0, 4).map(alert => (
            <AlertRow key={`${alert.kind}${alert.bookingId ?? alert.carId}`} alert={alert} />
          ))}
        </View>
        {!alerts.length && <Empty text={t('home.allClear')} />}
      </Section>
      <Section title={t('home.trend')}>
        <BarChart
          bars={trend.map(m => ({
            key: m.month, label: t(`months.${Number(m.month.slice(5))}`), values: [m.income, m.costs],
          }))}
          series={[
            { label: t('home.income'), color: colors.primary },
            { label: t('home.costs'), color: colors.accent },
          ]}
        />
      </Section>
    </Screen>
  );
}
