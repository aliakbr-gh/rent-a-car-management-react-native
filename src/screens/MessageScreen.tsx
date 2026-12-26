import React, { useState } from 'react';
import { useApp, useQuery } from '../app/AppContext';
import { useParams } from '../app/routes';
import { docContext } from '../docs/context';
import { messageText, smsUrl, templatesFor, whatsappUrl, type Template } from '../docs/messages';
import { getBooking } from '../features/bookings';
import { getCustomer, whatsappOf } from '../features/customers';
import { Button } from '../ui/Button';
import { ChipsField, TextField } from '../ui/Fields';
import { Message, Phone } from '../ui/icons';
import { Empty, Screen } from '../ui/Layout';
import { useOpen } from './shared';

export function MessageScreen() {
  const { t, settings } = useApp();
  const { customerId, bookingId } = useParams<'Message'>();
  const open = useOpen();
  const [language, setLanguage] = useState(settings.language);
  const [chosen, setChosen] = useState<Template>();
  /** What the person typed over the template; choosing another template drops it. */
  const [edited, setEdited] = useState<string | null>(null);
  const { data, failed } = useQuery(async db => ({
    customer: await getCustomer(db, customerId),
    booking: bookingId ? await getBooking(db, bookingId) : null,
  }), [customerId, bookingId]);
  if (!data) {
    return <Screen title={t('screens.message')}>{failed && <Empty text={t('common.loadFailed')} />}</Screen>;
  }
  const { customer, booking } = data;
  const templates = templatesFor(booking, customer.balance);
  const template = chosen ?? templates[0];
  const text = edited ?? messageText(template, customer, booking, docContext(settings, language));
  return (
    <Screen
      title={t('screens.message')}
      footer={
        <>
          <Button flex icon={Message} label={t('customer.whatsapp')} disabled={!text.trim()}
            onPress={() => open(whatsappUrl(whatsappOf(customer), text), t('slip.noWhatsapp'))} />
          <Button flex kind="secondary" icon={Phone} label={t('slip.sms')} disabled={!text.trim()}
            onPress={() => open(smsUrl(customer.phone_key, text))} />
        </>
      }>
      <ChipsField label={t('language.title')} value={language}
        onChange={next => { setLanguage(next); setEdited(null); }}
        options={(['en', 'ur'] as const).map(value => ({ value, label: t(`language.${value}`) }))} />
      <ChipsField label={t('message.template')} value={template}
        onChange={next => { setChosen(next); setEdited(null); }}
        options={templates.map(value => ({ value, label: t(`message.${value}`) }))} />
      <TextField label={t('message.text')} multiline value={text} onChange={setEdited} />
    </Screen>
  );
}
