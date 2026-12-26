import { useFocusEffect, usePreventRemove } from '@react-navigation/native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from '../app/AppContext';
import { useNav, useParams } from '../app/routes';
import { Button } from '../ui/Button';
import { useAction, useFeedback } from '../ui/Feedback';
import { ChipsField, DateField, MomentField, SelectField, TextField } from '../ui/Fields';
import { Empty, Facts, Screen } from '../ui/Layout';
import { loadForm, type FieldSpec, type FormName, type FormSpec, type Value, type Values } from './forms';

/** The record just added from inside another form, so that form can select it. */
let justCreated: { form: FormName; id: number } | null = null;

export function FormScreen() {
  const { db, t, f, settings } = useApp();
  const params = useParams<'Form'>();
  const navigation = useNav();
  const { confirm } = useFeedback();
  const { run, busy } = useAction();
  const [form, setForm] = useState<FormSpec>();
  const [values, setValues] = useState<Values>({});
  const [dirty, setDirty] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Set once it is fine to go; a function, so React must not call it. */
  const [leave, setLeave] = useState<{ go: () => void }>();
  const opened = useRef(false);
  const waitingFor = useRef<{ field: string; form: FormName } | null>(null);

  usePreventRemove(dirty && !leave, async ({ data }) => {
    const yes = await confirm({
      message: t('common.discardChanges'), action: t('common.discard'), danger: true,
    });
    if (yes) {
      navigation.dispatch(data.action);
    }
  });
  useEffect(() => leave?.go(), [leave]);

  const change = useCallback((spec: FormSpec, name: string, value: Value) => {
    setValues(old => {
      const next = { ...old, [name]: value };
      return { ...next, ...spec.derive?.(name, next) };
    });
    setDirty(true);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      loadForm(params.form, { db, t, f, settings, params }).then(
        loaded => {
          if (!live) {
            return;
          }
          setForm(loaded);
          if (!opened.current) {
            opened.current = true;
            setValues(loaded.values);
          } else if (waitingFor.current && justCreated?.form === waitingFor.current.form) {
            change(loaded, waitingFor.current.field, justCreated.id);
          }
          // Coming back only refreshes the choices: typed values are never replaced.
          waitingFor.current = null;
          justCreated = null;
        },
        () => live && !opened.current && setFailed(true),
      );
      return () => {
        live = false;
      };
      // Settings may change under an open form only by saving it.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  if (!form) {
    return <Screen title="">{failed && <Empty text={t('common.loadFailed')} />}</Screen>;
  }

  const save = async () => {
    const result: { id?: number } = {};
    const ok = await run(async () => {
      result.id = (await form.save(values)) || undefined;
    }, t('common.saved'));
    if (ok) {
      const saved = result.id;
      if (saved && params.id == null) {
        justCreated = { form: params.form, id: saved };
      }
      const next = saved ? form.next?.(saved) : undefined;
      setLeave({
        go: () => (next ? navigation.replace(next.name, next.params) : navigation.goBack()),
      });
    }
  };
  const remove = async () => {
    if (
      (await confirm({ message: t('common.deleteThis'), action: t('common.delete'), danger: true })) &&
      (await run(form.remove!, t('common.deleted')))
    ) {
      // The page of the record that is gone lies underneath, so go past it.
      const hasPage = ['car', 'customer', 'partner'].includes(params.form);
      setLeave({ go: () => (hasPage ? navigation.pop(2) : navigation.goBack()) });
    }
  };
  const summary = form.summary?.(values) ?? [];

  return (
    <Screen
      title={form.title}
      footer={
        <>
          {form.remove && (
            <Button kind="dangerSoft" label={t('common.delete')} onPress={remove} disabled={busy} />
          )}
          <Button flex label={t('common.save')} onPress={save} busy={busy} />
        </>
      }>
      {form.fields
        .filter(field => !field.when || field.when(values))
        .map(field => (
          <FormField
            key={field.name}
            field={field}
            values={values}
            onChange={value => change(form, field.name, value)}
            onCreate={search => {
              waitingFor.current = { field: field.name, form: field.create!.form };
              navigation.push('Form', { form: field.create!.form, search });
            }}
          />
        ))}
      {summary.length > 0 && <Facts items={summary} />}
    </Screen>
  );
}

interface FormFieldProps {
  field: FieldSpec;
  values: Values;
  onChange: (value: Value) => void;
  onCreate: (search: string) => void;
}

function FormField({ field, values, onChange, onCreate }: FormFieldProps) {
  const { t } = useApp();
  const value = values[field.name] ?? null;
  const options = typeof field.options === 'function' ? field.options(values) : field.options ?? [];
  const common = {
    label: t(`fields.${field.label ?? field.name}`),
    hint: typeof field.hint === 'function' ? field.hint(values) : field.hint,
    required: field.required,
    onChange,
  };
  switch (field.type) {
    case 'chips':
      return <ChipsField {...common} options={options} value={value} />;
    case 'select':
      return (
        <SelectField
          {...common}
          options={options}
          value={value}
          emptyText={field.emptyText}
          create={field.create && { label: field.create.label, onPress: onCreate }}
        />
      );
    case 'date':
      return <DateField {...common} value={value as string | null} />;
    case 'moment':
      return <MomentField {...common} value={String(value)} />;
    default:
      return (
        <TextField
          {...common}
          value={value == null ? '' : String(value)}
          numeric={field.type === 'number' || field.type === 'signed'}
          signed={field.type === 'signed'}
          multiline={field.type === 'note'}
          phone={field.type === 'phone'}
        />
      );
  }
}
