import React from 'react';
import { View } from 'react-native';
import { useApp } from '../app/AppContext';
import { useNav } from '../app/routes';
import { saveSettings } from '../features/settings';
import { ChipsField } from '../ui/Fields';
import { Bell, ChartColumn, Database, Handshake, Receipt, Settings, Wallet } from '../ui/icons';
import { Row, Screen } from '../ui/Layout';
import { space } from '../ui/theme';

export function MoreScreen() {
  const { db, t, settings } = useApp();
  const nav = useNav();
  return (
    <Screen root title={t('tabs.more')}>
      <View style={{ gap: space.s }}>
        <Row icon={ChartColumn} title={t('screens.reports')} onPress={() => nav.navigate('Reports')} />
        <Row icon={Handshake} title={t('screens.partners')} onPress={() => nav.navigate('Partners')} />
        <Row icon={Receipt} title={t('screens.expenses')} onPress={() => nav.navigate('Expenses')} />
        <Row icon={Wallet} title={t('screens.cash')} onPress={() => nav.navigate('Cash')} />
        <Row icon={Bell} title={t('screens.alerts')} onPress={() => nav.navigate('Alerts')} />
        <Row icon={Database} title={t('screens.backup')} onPress={() => nav.navigate('Backup')} />
        <Row icon={Settings} title={t('settings.business')} onPress={() => nav.navigate('Form', { form: 'settings' })} />
      </View>
      <ChipsField
        label={t('language.title')}
        value={settings.language}
        options={(['en', 'ur'] as const).map(value => ({ value, label: t(`language.${value}`) }))}
        onChange={language => saveSettings(db, { language })}
      />
    </Screen>
  );
}
