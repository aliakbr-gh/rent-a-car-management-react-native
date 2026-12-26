import { useNavigation } from '@react-navigation/native';
import React, { type ReactElement, type ReactNode } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../app/AppContext';
import { IconButton } from './Button';
import { ChevronLeft, ChevronRight, type LucideIcon } from './icons';
import { Txt } from './Text';
import { colors, radius, space, TOUCH } from './theme';

interface ScreenProps {
  title: string;
  /** Tabs have no way back. */
  root?: boolean;
  actions?: ReactNode;
  footer?: ReactNode;
  /** For screens that bring their own list. */
  fixed?: boolean;
  children: ReactNode;
}

export function Screen({ title, root, actions, footer, fixed, children }: ScreenProps) {
  const { t, rtl } = useApp();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      behavior="padding"
      style={[styles.screen, { direction: rtl ? 'rtl' : 'ltr' }]}>
      <View style={[styles.header, { paddingTop: insets.top, minHeight: insets.top + TOUCH + 1 }]}>
        {!root && (
          <IconButton
            icon={rtl ? ChevronRight : ChevronLeft}
            label={t('common.back')}
            onPress={() => navigation.goBack()}
          />
        )}
        <Txt
          v="title"
          accessibilityRole="header"
          numberOfLines={1}
          style={[styles.headerTitle, root && styles.rootTitle]}>
          {title}
        </Txt>
        {actions}
      </View>
      {fixed ? (
        <View style={styles.fill}>{children}</View>
      ) : (
        <ScrollView
          style={styles.fill}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.content,
            { paddingBottom: space.xl + (footer || root ? 0 : insets.bottom) },
          ]}>
          {children}
        </ScrollView>
      )}
      {footer && (
        <View style={[styles.footer, { paddingBottom: space.m + insets.bottom }]}>{footer}</View>
      )}
    </KeyboardAvoidingView>
  );
}

interface ListProps<T> {
  data: T[] | undefined;
  keyOf: (item: T) => string | number;
  render: (item: T) => ReactElement;
  empty: string;
  header?: ReactElement;
}

/** A virtualised list for records that can grow long. */
export function List<T>({ data, keyOf, render, empty, header }: ListProps<T>) {
  const insets = useSafeAreaInsets();
  return (
    <FlatList
      data={data ?? []}
      keyExtractor={item => String(keyOf(item))}
      renderItem={({ item }) => render(item)}
      ListHeaderComponent={header}
      ListEmptyComponent={data ? <Empty text={empty} /> : undefined}
      ItemSeparatorComponent={Gap}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.list, { paddingBottom: space.xl + insets.bottom }]}
    />
  );
}
const Gap = () => <View style={styles.gap} />;

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <Txt v="heading" accessibilityRole="header" style={styles.fill}>
          {title}
        </Txt>
        {action}
      </View>
      {children}
    </View>
  );
}

export const Empty = ({ text }: { text: string }) => (
  <Txt color={colors.muted} center style={styles.empty}>
    {text}
  </Txt>
);

interface RowProps {
  title: string;
  subtitle?: string | null;
  /** Right-hand value, such as an amount. */
  value?: string;
  valueColor?: string;
  badge?: ReactNode;
  icon?: LucideIcon;
  iconColor?: string;
  onPress?: () => void;
  action?: ReactNode;
}

export function Row({
  title,
  subtitle,
  value,
  valueColor,
  badge,
  icon: Icon,
  iconColor = colors.primary,
  onPress,
  action,
}: RowProps) {
  const { rtl } = useApp();
  const Chevron = rtl ? ChevronLeft : ChevronRight;
  return (
    <View style={styles.row}>
      <Pressable
        accessibilityRole={onPress ? 'button' : undefined}
        disabled={!onPress}
        onPress={onPress}
        style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}>
        {Icon && (
          <View style={styles.rowIcon}>
            <Icon size={20} color={iconColor} />
          </View>
        )}
        <View style={styles.fill}>
          <Txt v="strong">{title}</Txt>
          {!!subtitle && (
            <Txt v="small" color={colors.muted}>
              {subtitle}
            </Txt>
          )}
        </View>
        {badge}
        {!!value && (
          <Txt v="strong" color={valueColor}>
            {value}
          </Txt>
        )}
        {onPress && !action && <Chevron size={18} color={colors.muted} />}
      </Pressable>
      {action}
    </View>
  );
}

const TONES = {
  good: [colors.successSoft, colors.success],
  bad: [colors.dangerSoft, colors.danger],
  warn: [colors.warningSoft, colors.warning],
  info: [colors.primarySoft, colors.primary],
  plain: [colors.background, colors.muted],
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ label, tone = 'plain' }: { label: string; tone?: Tone }) {
  const [backgroundColor, color] = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor }]}>
      <Txt v="small" color={color}>
        {label}
      </Txt>
    </View>
  );
}

export function Stats({ items }: { items: { label: string; value: string; tone?: Tone; onPress?: () => void }[] }) {
  return (
    <View style={styles.stats}>
      {items.map(({ label, value, tone, onPress }) => (
        <Pressable
          key={label}
          accessibilityRole={onPress ? 'button' : undefined}
          disabled={!onPress}
          onPress={onPress}
          style={({ pressed }) => [styles.stat, pressed && styles.pressed]}>
          <Txt v="title" color={tone ? TONES[tone][1] : colors.text}>
            {value}
          </Txt>
          <Txt v="small" color={colors.muted}>
            {label}
          </Txt>
        </Pressable>
      ))}
    </View>
  );
}

/** Label and value lines, for details and totals. Lines without a value are left out. */
export function Facts({ items }: { items: [label: string, value: string | null | undefined | false, strong?: boolean][] }) {
  return (
    <Card>
      {items
        .filter(([, value]) => value)
        .map(([label, value]) => (
          <View key={label} style={styles.fact}>
            <Txt color={colors.muted}>{label}</Txt>
            <Txt v="strong" style={styles.factValue}>
              {value}
            </Txt>
          </View>
        ))}
    </Card>
  );
}

export const Note = ({ text, tone = 'info' }: { text: string; tone?: Tone }) => (
  <View style={[styles.note, { backgroundColor: TONES[tone][0] }]}>
    <Txt v="small" color={TONES[tone][1]}>
      {text}
    </Txt>
  </View>
);

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: space.xs,
  },
  headerTitle: { flex: 1, paddingVertical: space.s },
  rootTitle: { paddingStart: space.m },
  content: { padding: space.l, gap: space.l },
  list: { padding: space.l },
  gap: { height: space.s },
  footer: {
    flexDirection: 'row',
    gap: space.m,
    padding: space.m,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.l,
    gap: space.m,
  },
  section: { gap: space.s },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  empty: { padding: space.xl },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: colors.border,
  },
  rowMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    minHeight: 60,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.s,
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.6 },
  badge: { borderRadius: radius.s, paddingHorizontal: space.s, paddingVertical: 2 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  stat: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: colors.surface,
    borderRadius: radius.m,
    borderWidth: 1,
    borderColor: colors.border,
    padding: space.m,
  },
  fact: { flexDirection: 'row', justifyContent: 'space-between', gap: space.l },
  factValue: { flexShrink: 1 },
  note: { borderRadius: radius.m, padding: space.m },
});
