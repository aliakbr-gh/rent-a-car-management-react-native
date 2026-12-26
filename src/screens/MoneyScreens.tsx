import React, { useState } from 'react';
import { useApp, useQuery } from '../app/AppContext';
import { useNav } from '../app/routes';
import { listExpenses } from '../features/expenses';
import { cashBook, deleteCashEntry } from '../features/ledgers';
import { IconButton } from '../ui/Button';
import { useAction, useFeedback } from '../ui/Feedback';
import { MonthBar } from '../ui/Fields';
import { FileText, Plus, Trash } from '../ui/icons';
import { List, Row, Screen, Stats } from '../ui/Layout';
import { colors } from '../ui/theme';
import { monthOf, monthRange, today } from '../utils/dates';
import { round2 } from '../utils/numbers';

export function ExpensesScreen() {
  const { t, f } = useApp();
  const nav = useNav();
  const [month, setMonth] = useState(monthOf(today()));
  const { data } = useQuery(db => listExpenses(db, monthRange(month)), [month]);
  return (
    <Screen
      fixed
      title={t('screens.expenses')}
      actions={
        <IconButton icon={Plus} color={colors.primary} label={t('screens.expenseNew')}
          onPress={() => nav.navigate('Form', { form: 'expense' })} />
      }>
      <List
        data={data}
        keyOf={e => e.id}
        header={
          <>
            <MonthBar month={month} onChange={setMonth} />
            <Stats items={[{ label: t('common.total'), value: f.money(round2((data ?? []).reduce((n, e) => n + e.amount, 0))) }]} />
          </>
        }
        render={e => (
          <Row
            title={t(`category.${e.category}`)}
            subtitle={[f.date(e.date), e.reg_no ? f.ltr(e.reg_no) : t('money.business'), e.vendor].filter(Boolean).join(' · ')}
            value={f.money(e.amount)}
            onPress={() => nav.navigate('Form', { form: 'expense', id: e.id })}
          />
        )}
        empty={t('money.noExpenses')}
      />
    </Screen>
  );
}

export function CashScreen() {
  const { db, t, f } = useApp();
  const nav = useNav();
  const { confirm } = useFeedback();
  const { run } = useAction();
  const [month, setMonth] = useState(monthOf(today()));
  const { data } = useQuery(sql => cashBook(sql, monthRange(month)), [month]);
  const remove = async (id: number) => {
    if (await confirm({ message: t('common.deleteThis'), action: t('common.delete'), danger: true })) {
      await run(() => deleteCashEntry(db, id), t('common.deleted'));
    }
  };
  return (
    <Screen
      fixed
      title={t('screens.cash')}
      actions={
        <>
          <IconButton icon={FileText} label={t('reports.pdf')} onPress={() => nav.navigate('Report', { kind: 'cash' })} />
          <IconButton icon={Plus} color={colors.primary} label={t('screens.cashNew')}
            onPress={() => nav.navigate('Form', { form: 'cash' })} />
        </>
      }>
      <List
        data={data?.lines}
        keyOf={l => `${l.source}${l.id}`}
        header={
          <>
            <MonthBar month={month} onChange={setMonth} />
            {data && (
              <Stats
                items={[
                  { label: t('money.opening'), value: f.money(data.opening) },
                  { label: t('money.closing'), value: f.money(data.closing), tone: data.closing < 0 ? 'bad' : 'good' },
                  { label: t('money.received'), value: f.money(data.received) },
                  { label: t('money.paid'), value: f.money(data.paid) },
                ]}
              />
            )}
          </>
        }
        render={l => (
          <Row
            title={t(l.source === 'expense' ? `category.${l.kind}` : `entry.${l.kind}`)}
            subtitle={[f.date(l.date), l.party, t(`method.${l.method}`), l.notes].filter(Boolean).join(' · ')}
            value={f.money(l.amount)}
            valueColor={l.amount < 0 ? colors.danger : colors.success}
            action={
              l.source === 'cash' ? (
                <IconButton icon={Trash} color={colors.danger} label={t('common.delete')} onPress={() => remove(l.id)} />
              ) : undefined
            }
          />
        )}
        empty={t('money.noCash')}
      />
    </Screen>
  );
}
