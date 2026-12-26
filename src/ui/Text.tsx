import React, { type ReactNode } from 'react';
import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { useApp } from '../app/AppContext';
import { colors, URDU_FONT } from './theme';

const VARIANTS = {
  title: { fontSize: 20, fontWeight: '700' },
  heading: { fontSize: 16, fontWeight: '700' },
  body: { fontSize: 16 },
  strong: { fontSize: 16, fontWeight: '600' },
  small: { fontSize: 14 },
} as const;

interface Props extends TextProps {
  v?: keyof typeof VARIANTS;
  color?: string;
  center?: boolean;
}

const ARABIC = /[\u0600-\u06FF]/;
/** The Nastaliq font has digits but no Latin letters, so "LEB-88" would come out in two fonts. */
const needsUrduFont = (children: ReactNode): boolean =>
  React.Children.toArray(children).some(c => typeof c !== 'string' || ARABIC.test(c));

export function Txt({ v = 'body', color = colors.text, center, style, ...rest }: Props) {
  const { rtl } = useApp();
  const urdu = rtl && needsUrduFont(rest.children);
  const base: TextStyle & { fontSize: number } = VARIANTS[v];
  // Nastaliq climbs diagonally: it needs about twice its size in height, and looks larger.
  const size = urdu ? base.fontSize - 1.5 : base.fontSize;
  const textStyle: TextStyle = {
    fontSize: size,
    fontWeight: urdu && base.fontWeight ? '700' : base.fontWeight,
    fontFamily: urdu ? URDU_FONT : undefined,
    color,
    lineHeight: Math.round(size * (rtl ? 2.1 : 1.35)),
    textAlign: center ? 'center' : 'auto',
    writingDirection: rtl ? 'rtl' : 'ltr',
  };
  return <RNText {...rest} style={[textStyle, style]} />;
}
