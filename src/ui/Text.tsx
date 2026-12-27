import React, { type ReactNode } from 'react';
import { Text as RNText, type TextProps, type TextStyle } from 'react-native';
import { useApp } from '../app/AppContext';
import { colors, URDU_FONT, URDU_SCALE } from './theme';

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

const URDU_WORDS = /([\u0600-\u06FF\u200C]+(?: +[\u0600-\u06FF\u200C]+)*)/;

/** Puts only the Urdu words in Nastaliq, so names like "Toyota LEB-88" and figures keep one look. */
function urduRuns(children: ReactNode, style: TextStyle): ReactNode {
  return React.Children.toArray(children).map(child =>
    typeof child !== 'string'
      ? child
      : child.split(URDU_WORDS).map((part, i) =>
          // split() puts what the pattern captured at the odd places.
          i % 2 ? <RNText key={i} style={style}>{part}</RNText> : part,
        ),
  );
}

export function Txt({ v = 'body', color = colors.text, center, style, children, ...rest }: Props) {
  const { rtl } = useApp();
  const base: TextStyle & { fontSize: number } = VARIANTS[v];
  const textStyle: TextStyle = {
    ...base,
    color,
    // Nastaliq climbs diagonally: it needs about twice its size in height.
    lineHeight: Math.round(base.fontSize * (rtl ? 2.1 : 1.35)),
    textAlign: center ? 'center' : 'auto',
    writingDirection: rtl ? 'rtl' : 'ltr',
  };
  const urdu: TextStyle = {
    fontFamily: URDU_FONT,
    fontSize: Math.round(base.fontSize * URDU_SCALE),
    fontWeight: base.fontWeight && '700',
  };
  return (
    <RNText {...rest} style={[textStyle, style]}>
      {rtl ? urduRuns(children, urdu) : children}
    </RNText>
  );
}
