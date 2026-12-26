import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet } from 'react-native';
import type { LucideIcon } from './icons';
import { Txt } from './Text';
import { colors, radius, space, TOUCH } from './theme';

const KINDS = {
  primary: { background: colors.primary, text: colors.onPrimary },
  secondary: { background: colors.primarySoft, text: colors.primary },
  danger: { background: colors.danger, text: colors.onPrimary },
  dangerSoft: { background: colors.dangerSoft, text: colors.danger },
} as const;

interface ButtonProps {
  label: string;
  onPress: () => void;
  kind?: keyof typeof KINDS;
  icon?: LucideIcon;
  busy?: boolean;
  disabled?: boolean;
  flex?: boolean;
}

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon: Icon,
  busy,
  disabled,
  flex,
}: ButtonProps) {
  const { background, text } = KINDS[kind];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!busy }}
      disabled={off}
      onPress={() => {
        onPress();
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background },
        flex && styles.flex,
        pressed && styles.pressed,
        off && styles.off,
      ]}>
      {busy ? <ActivityIndicator color={text} /> : Icon && <Icon size={20} color={text} />}
      <Txt v="strong" color={text} center style={styles.label}>
        {label}
      </Txt>
    </Pressable>
  );
}

interface IconButtonProps {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  color?: string;
}

export function IconButton({ icon: Icon, label, onPress, color = colors.text }: IconButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={() => {
        onPress();
      }}
      style={({ pressed }) => [styles.icon, pressed && styles.pressed]}>
      <Icon size={22} color={color} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH,
    borderRadius: radius.m,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.s,
  },
  label: { flexShrink: 1 },
  flex: { flex: 1 },
  icon: { width: TOUCH, height: TOUCH, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  off: { opacity: 0.5 },
});
