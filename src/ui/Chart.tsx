import React from 'react';
import { StyleSheet, View } from 'react-native';
import { formatNumber } from '../utils/numbers';
import { Card } from './Layout';
import { Txt } from './Text';
import { colors, space } from './theme';

export interface Bar {
  key: string;
  label: string;
  values: number[];
}

interface Props {
  bars: Bar[];
  /** One entry per value in a bar. A legend appears when there is more than one. */
  series: { label: string; color: string }[];
}

const HEIGHT = 120;

const short = (n: number) =>
  n >= 1_000_000 ? `${formatNumber(n / 1_000_000, 1)}M`
  : n >= 10_000 ? `${formatNumber(n / 1000, 0)}k`
  : formatNumber(n, n < 100 ? 1 : 0);

/** A small bar chart. Few bars carry their values; many bars show only first and last labels. */
export function BarChart({ bars, series }: Props) {
  const max = Math.max(...bars.flatMap(b => b.values), 0);
  const dense = bars.length > 10;
  const summary = bars.map(b => `${b.label}: ${b.values.map(short).join(', ')}`).join('; ');
  return (
    <Card>
      <View accessible accessibilityRole="image" accessibilityLabel={summary}>
        <View style={[styles.plot, dense && styles.dense]}>
          {bars.map(bar => (
            <View key={bar.key} style={styles.slot}>
              <View style={[styles.group, !dense && styles.groupGap]}>
                {bar.values.map((value, i) => (
                  <View key={series[i].label} style={styles.column}>
                    {!dense && series.length === 1 && value > 0 && (
                      <Txt v="small" center numberOfLines={1} color={colors.muted}>
                        {short(value)}
                      </Txt>
                    )}
                    <View
                      style={[
                        styles.bar,
                        {
                          height: max ? Math.max(value > 0 ? 2 : 0, (value / max) * HEIGHT) : 0,
                          backgroundColor: series[i].color,
                        },
                      ]}
                    />
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
        <View style={styles.axis}>
          {dense ? (
            <>
              <Txt v="small" color={colors.muted}>{bars[0]?.label}</Txt>
              <Txt v="small" color={colors.muted}>{bars[bars.length - 1]?.label}</Txt>
            </>
          ) : (
            bars.map(b => (
              <Txt key={b.key} v="small" color={colors.muted} center numberOfLines={1}
                style={styles.slot}>
                {b.label}
              </Txt>
            ))
          )}
        </View>
      </View>
      {series.length > 1 && (
        <View style={styles.legend}>
          {series.map(s => (
            <View key={s.label} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: s.color }]} />
              <Txt v="small" color={colors.muted}>{s.label}</Txt>
            </View>
          ))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  plot: { flexDirection: 'row', alignItems: 'flex-end', height: HEIGHT + 26, gap: 4 },
  dense: { gap: 2, height: HEIGHT },
  slot: { flex: 1 },
  group: { flexDirection: 'row', alignItems: 'flex-end' },
  groupGap: { gap: 2, paddingHorizontal: 2 },
  column: { flex: 1 },
  bar: { borderTopLeftRadius: 3, borderTopRightRadius: 3 },
  axis: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: colors.border,
    paddingTop: space.xs,
    gap: 4,
  },
  legend: { flexDirection: 'row', gap: space.l },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  swatch: { width: 12, height: 12, borderRadius: 3 },
});
