import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AppContext, useApp, useQuery } from '../app/AppContext';
import { useParams } from '../app/routes';
import { docContext } from '../docs/context';
import { printDocument, sharePdf, type Printable } from '../docs/deliver';
import { slipHtml } from '../docs/html';
import { smsUrl, whatsappUrl } from '../docs/messages';
import { bookingSlip, receiptSlip, slipText, type Slip } from '../docs/slip';
import { getBooking } from '../features/bookings';
import { whatsappOf } from '../features/customers';
import { bookingPayments } from '../features/payments';
import { saveSettings } from '../features/settings';
import { Button } from '../ui/Button';
import { useAction, useFeedback } from '../ui/Feedback';
import { ChipsField } from '../ui/Fields';
import { FileText, Message, Printer, Share } from '../ui/icons';
import { Empty, Screen } from '../ui/Layout';
import { Txt } from '../ui/Text';
import { colors, space } from '../ui/theme';
import { useOpen } from './shared';

export function SlipScreen() {
  const app = useApp();
  const { db, t, settings } = app;
  const { bookingId, paymentId } = useParams<'Slip'>();
  const { run, busy } = useAction();
  const { toast } = useFeedback();
  const open = useOpen();
  const [language, setLanguage] = useState(settings.language);
  const { data, failed } = useQuery(async sql => ({
    booking: await getBooking(sql, bookingId),
    payment: paymentId ? (await bookingPayments(sql, bookingId)).find(p => p.id === paymentId) : undefined,
  }), [bookingId, paymentId]);
  if (!data) {
    return <Screen title={t('screens.slip')}>{failed && <Empty text={t('common.loadFailed')} />}</Screen>;
  }
  const ctx = docContext(settings, language);
  const slip = data.payment ? receiptSlip(data.booking, data.payment, ctx) : bookingSlip(data.booking, ctx);
  const width = Number(settings.slipWidth);
  const document = (): Printable => ({
    html: slipHtml(slip, language, width), fileName: slip.fileName, widthMm: width, heightMm: 0,
  });
  const whatsapp = whatsappOf(data.booking);
  return (
    <Screen title={t('screens.slip')}>
      <ChipsField label={t('slip.language')} value={language} onChange={setLanguage}
        options={(['en', 'ur'] as const).map(value => ({ value, label: t(`language.${value}`) }))} />
      <ChipsField label={t('slip.width')} value={settings.slipWidth} onChange={slipWidth => saveSettings(db, { slipWidth })}
        options={(['58', '80'] as const).map(value => ({ value, label: `${value} mm` }))} />
      <AppContext.Provider value={{ ...app, t: ctx.t, f: ctx.f, rtl: language === 'ur' }}>
        <Paper slip={slip} />
      </AppContext.Provider>
      <View style={styles.buttons}>
        <Button icon={FileText} label={t('slip.whatsappPdf')} busy={busy}
          onPress={() => run(async () => {
            if (!(await sharePdf(document(), whatsapp))) {
              toast(t('slip.noWhatsapp'), true);
            }
          })} />
        <Button kind="secondary" icon={Message} label={t('slip.whatsappText')}
          onPress={() => open(whatsappUrl(whatsapp, slipText(slip)), t('slip.noWhatsapp'))} />
        <Button kind="secondary" icon={Message} label={t('slip.sms')}
          onPress={() => open(smsUrl(data.booking.phone_key, slipText(slip, false)))} />
        <Button kind="secondary" icon={Share} label={t('slip.sharePdf')} disabled={busy}
          onPress={() => run(() => sharePdf(document()))} />
        <Button kind="secondary" icon={Printer} label={t('slip.print')} disabled={busy}
          onPress={() => run(() => printDocument(document()))} />
      </View>
    </Screen>
  );
}

/** What the printed slip will say, on screen. */
function Paper({ slip }: { slip: Slip }) {
  const { rtl } = useApp();
  return (
    <View style={[styles.paper, { direction: rtl ? 'rtl' : 'ltr' }]}>
      <Txt v="title" center>{slip.business}</Txt>
      {slip.contact.map(line => <Txt key={line} v="small" center>{line}</Txt>)}
      <Txt v="strong" center style={styles.title}>{slip.title} {slip.number}</Txt>
      {slip.sections.map((section, i) => (
        <View key={i} style={styles.section}>
          {section.map(line => (
            <View key={line.label} style={styles.line}>
              <Txt v={line.strong ? 'heading' : 'small'}>{line.label}</Txt>
              <Txt v={line.strong ? 'heading' : 'small'} style={styles.value}>{line.value}</Txt>
            </View>
          ))}
        </View>
      ))}
      <View style={styles.highlight}>
        <Txt v="heading" center color={colors.onPrimary}>{slip.highlight.label}: {slip.highlight.value}</Txt>
      </View>
      {slip.terms.map((term, i) => <Txt key={i} v="small">{i + 1}. {term}</Txt>)}
      <Txt v="small" center>{slip.thanks}</Txt>
    </View>
  );
}

const styles = StyleSheet.create({
  buttons: { gap: space.s },
  paper: { backgroundColor: colors.surface, padding: space.l, gap: space.s, borderWidth: 1, borderColor: colors.border },
  title: { borderWidth: 1, borderColor: colors.text, padding: space.xs },
  section: { borderTopWidth: 1, borderColor: colors.muted, borderStyle: 'dashed', paddingTop: space.s },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: space.m },
  value: { flexShrink: 1 },
  highlight: { backgroundColor: colors.text, padding: space.s },
});
