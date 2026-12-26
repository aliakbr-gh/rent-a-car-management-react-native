import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import React from 'react';
import { AlertsScreen } from '../screens/AlertsScreen';
import { BackupScreen } from '../screens/BackupScreen';
import { BookingScreen } from '../screens/BookingScreen';
import { FormScreen } from '../screens/FormScreen';
import { HomeScreen } from '../screens/HomeScreen';
import { BookingsScreen, CarsScreen, CustomersScreen, PartnersScreen } from '../screens/ListScreens';
import { MessageScreen } from '../screens/MessageScreen';
import { CashScreen, ExpensesScreen } from '../screens/MoneyScreens';
import { MoreScreen } from '../screens/MoreScreen';
import { CarScreen, CustomerScreen, PartnerScreen } from '../screens/RecordScreens';
import { ReportScreen, ReportsScreen } from '../screens/ReportScreens';
import { SlipScreen } from '../screens/SlipScreen';
import { CalendarCheck, Car, House, Menu, Users, type LucideIcon } from '../ui/icons';
import { colors, URDU_FONT } from '../ui/theme';
import { useApp } from './AppContext';
import type { Routes } from './routes';

const Stack = createNativeStackNavigator<Routes>();
const Tab = createBottomTabNavigator();

const TABS = [
  ['home', HomeScreen, House],
  ['bookings', BookingsScreen, CalendarCheck],
  ['cars', CarsScreen, Car],
  ['customers', CustomersScreen, Users],
  ['more', MoreScreen, Menu],
] as const;

const icon = (Icon: LucideIcon) => ({ color }: { color: string }) => <Icon size={22} color={color} />;
const ICONS = TABS.map(([, , Icon]) => icon(Icon));

function Tabs() {
  const { t, rtl } = useApp();
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: rtl ? { fontFamily: URDU_FONT, fontSize: 11, lineHeight: 24 } : { fontSize: 12 },
      }}>
      {TABS.map(([name, component], i) => (
        <Tab.Screen key={name} name={name} component={component}
          options={{ title: t(`tabs.${name}`), tabBarIcon: ICONS[i] }} />
      ))}
    </Tab.Navigator>
  );
}

const theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    primary: colors.primary, background: colors.background, card: colors.surface, text: colors.text, border: colors.border,
  },
};

export function Navigation() {
  const { rtl } = useApp();
  return (
    <NavigationContainer theme={theme} direction={rtl ? 'rtl' : 'ltr'}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Tabs" component={Tabs} />
        <Stack.Screen name="Form" component={FormScreen} />
        <Stack.Screen name="Booking" component={BookingScreen} />
        <Stack.Screen name="Slip" component={SlipScreen} />
        <Stack.Screen name="Message" component={MessageScreen} />
        <Stack.Screen name="Car" component={CarScreen} />
        <Stack.Screen name="Customer" component={CustomerScreen} />
        <Stack.Screen name="Partners" component={PartnersScreen} />
        <Stack.Screen name="Partner" component={PartnerScreen} />
        <Stack.Screen name="Expenses" component={ExpensesScreen} />
        <Stack.Screen name="Cash" component={CashScreen} />
        <Stack.Screen name="Alerts" component={AlertsScreen} />
        <Stack.Screen name="Reports" component={ReportsScreen} />
        <Stack.Screen name="Report" component={ReportScreen} />
        <Stack.Screen name="Backup" component={BackupScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
