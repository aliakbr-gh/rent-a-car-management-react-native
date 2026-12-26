import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useApp, useQuery } from '../app/AppContext';
import { useNav, useParams } from '../app/routes';
import { docContext } from '../docs/context';
import { a4, printDocument, sharePdf } from '../docs/deliver';
import { reportHtml } from '../docs/html';
import { buildReport, hasPeriod, type ReportKind, type ReportTable } from '../docs/reports';
import { Button, IconButton } from '../ui/Button';
import { useAction } from '../ui/Feedback';
import { Chips, MonthBar } from '../ui/Fields';
import { Banknote, CalendarCheck, Car, ChartColumn, ChevronLeft, ChevronRight, Handshake, Printer, Receipt, Share, Users, Wallet } from '../ui/icons';
import { Card, Empty, List, Note, Row, Screen, Stats } from '../ui/Layout';
import { Txt } from '../ui/Text';
import { colors, space } from '../ui/theme';
import { monthOf, monthRange, today } from '../utils/dates';

const REPORTS = [
  ['business', ChartColumn], ['cars', Car], ['bookings', CalendarCheck], ['dues', Users], ['partners', Handshake],
  ['expenses', Receipt], ['cash', Wallet],
] as const;

export function ReportsScreen() {
  const { t } = useApp();
  const nav = useNav();
  return (
    <Screen title={t('screens.reports')}>
      <View style={styles.rows}>
        {REPORTS.map(([kind, icon]) => (
          <Row key={kind} icon={icon ?? Banknote} title={t(`reports.${kind}`)} subtitle={t(`reports.${kind}Hint`)}
            onPress={() => nav.navigate('Report', { kind })} />
        ))}
      </View>
    </Screen>
  );
}

type Span = 'month' | 'year' | 'allTime';
const SPANS: Span[] = ['month', 'year', 'allTime'];

type Line = { key: string; table: ReportTable; cells?: string[]; part: 'title' | 'row' | 'total' };

export function ReportScreen() {
  const { t, rtl, settings } = useApp();
  const { kind, id } = useParams<'Report'>();
  const { run, busy } = useAction();
  const statement = kind === 'customer' || kind === 'partner';
  const [span, setSpan] = useState<Span>(statement ? 'allTime' : 'month');
  const [month, setMonth] = useState(monthOf(today()));
  const year = Number(month.slice(0, 4));
  const range =
    span === 'month' ? monthRange(month)
    : span === 'year' ? { from: `${year}-01-01`, to: `${year}-12-31` }
    : { from: '1900-01-01', to: '2999-12-31' };
  const { data: report, failed } = useQuery(
    db => buildReport(db, { kind: kind as ReportKind, id, ...range }, docContext(settings)),
    [kind, id, range.from, range.to, settings],
  );
  const title = t(`reports.${kind}`);
  if (!report) {
    return <Screen title={title}>{failed && <Empty text={t('common.loadFailed')} />}</Screen>;
  }
  const pdf = () => a4(reportHtml(report, settings.language), report.fileName);
  const lines: Line[] = report.tables.flatMap((table, i): Line[] => [
    { key: `t${i}`, table, part: 'title' },
    ...table.rows.map((r): Line => ({ key: `${i}-${r.key}`, table, cells: r.cells, part: 'row' })),
    ...(table.total && table.rows.length ? [{ key: `s${i}`, table, cells: table.total, part: 'total' } as const] : []),
  ]);
  const step = (by: number) => setMonth(`${year + by}${month.slice(4)}`);
  return (
    <Screen
      fixed
      title={title}
      footer={
        <>
          <Button flex icon={Share} label={t('slip.sharePdf')} busy={busy} onPress={() => run(() => sharePdf(pdf()))} />
          <Button flex kind="secondary" icon={Printer} label={t('slip.print')} disabled={busy}
            onPress={() => run(() => printDocument(pdf()))} />
        </>
      }>
      <List
        data={lines}
        keyOf={l => l.key}
        render={l => <ReportLine line={l} empty={report.empty} />}
        empty={report.empty}
        header={
          <View style={styles.header}>
            {hasPeriod(kind) && (
              <Chips value={span} onChange={setSpan} options={SPANS.map(value => ({ value, label: t(`reports.${value}`) }))} />
            )}
            {hasPeriod(kind) && span === 'month' && <MonthBar month={month} onChange={setMonth} />}
            {hasPeriod(kind) && span === 'year' && (
              <View style={styles.year}>
                <IconButton icon={rtl ? ChevronRight : ChevronLeft} label={String(year - 1)} onPress={() => step(-1)} />
                <Txt v="heading" center style={styles.fill}>{year}</Txt>
                <IconButton icon={rtl ? ChevronLeft : ChevronRight} label={String(year + 1)} onPress={() => step(1)} />
              </View>
            )}
            <Txt color={colors.muted}>{report.subtitle}</Txt>
            <Stats items={report.facts} />
            {(kind === 'business' || kind === 'cars') && <Note text={t('hints.incomeRule')} />}
          </View>
        }
      />
    </Screen>
  );
}

/** A table row laid out for a narrow screen: first and last cells on top, the rest below. */
function ReportLine({ line: { table, cells, part }, empty }: { line: Line; empty: string }) {
  if (!cells) {
    return (
      <View style={styles.title}>
        <Txt v="heading" accessibilityRole="header">{table.title}</Txt>
        {!table.rows.length && <Empty text={empty} />}
      </View>
    );
  }
  const last = cells.length - 1;
  const middle = cells.slice(1, last).flatMap((cell, i) => {
    const column = table.columns[i + 1];
    return cell ? [column.numeric ? `${column.label}: ${cell}` : cell] : [];
  });
  return (
    <Card style={part === 'total' ? { ...styles.card, ...styles.total } : styles.card}>
      <View style={styles.top}>
        <Txt v="strong" style={styles.fill}>{cells[0]}</Txt>
        <Txt v="strong">{cells[last]}</Txt>
      </View>
      {middle.length > 0 && <Txt v="small" color={colors.muted}>{middle.join(' · ')}</Txt>}
    </Card>
  );
}

const styles = StyleSheet.create({
  rows: { gap: space.s },
  fill: { flex: 1 },
  header: { gap: space.m, marginBottom: space.s },
  year: { flexDirection: 'row', alignItems: 'center' },
  title: { paddingTop: space.m },
  card: { paddingVertical: space.m, gap: 2 },
  total: { backgroundColor: colors.primarySoft },
  top: { flexDirection: 'row', gap: space.m },
});
