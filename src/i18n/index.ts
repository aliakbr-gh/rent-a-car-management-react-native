import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { en } from './en';
import { ur } from './ur';

export type Language = 'en' | 'ur';
export type Translate = (key: string, params?: Record<string, string | number>) => string;

export const i18n = i18next.createInstance();
i18n.use(initReactI18next).init({
  lng: 'en',
  fallbackLng: 'en',
  initAsync: false,
  resources: { en: { translation: en }, ur: { translation: ur } },
  interpolation: { escapeValue: false },
});
