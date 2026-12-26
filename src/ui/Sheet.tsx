import React, { type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '../app/AppContext';
import { IconButton } from './Button';
import { X } from './icons';
import { Txt } from './Text';
import { colors, radius, space } from './theme';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

/** A panel from the bottom of the screen. Rendered only while open. */
export function Sheet({ title, onClose, children }: Props) {
  const { t, rtl } = useApp();
  const insets = useSafeAreaInsets();
  return (
    <Modal
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior="padding"
        style={[styles.fill, { direction: rtl ? 'rtl' : 'ltr' }]}>
        <Pressable accessibilityLabel={t('common.close')} style={styles.scrim} onPress={onClose} />
        <View style={[styles.panel, { paddingBottom: insets.bottom + space.l }]}>
          <View style={styles.header}>
            <Txt v="title" accessibilityRole="header" style={styles.title}>
              {title}
            </Txt>
            <IconButton icon={X} label={t('common.close')} onPress={onClose} />
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  panel: {
    maxHeight: '85%',
    backgroundColor: colors.surface,
    borderTopStartRadius: radius.l,
    borderTopEndRadius: radius.l,
    paddingHorizontal: space.l,
    paddingTop: space.s,
  },
  header: { flexDirection: 'row', alignItems: 'center' },
  title: { flex: 1 },
});
