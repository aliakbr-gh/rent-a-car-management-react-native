import type { Settings } from '../features/settings';
import type { Language, Translate } from '../i18n';
import { createFormatter, translator, type Formatter } from '../i18n/format';

/** What a document needs to be written in one language, which may differ from the app's. */
export interface DocContext {
  t: Translate;
  f: Formatter;
  language: Language;
  settings: Settings;
}

export function docContext(settings: Settings, language: Language = settings.language): DocContext {
  const t = translator(language);
  return { t, f: createFormatter(t, language, settings.currency), language, settings };
}
