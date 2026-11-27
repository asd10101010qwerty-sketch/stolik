import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Languages } from 'lucide-react';
import {
  DEFAULT_LANG, INTL_LOCALE, LANG_NAMES, LANG_SHORT, LANGS, type Lang, type PluralKey, type Vars,
  isLang, pickLang, translate, translatePlural,
} from '@shared/i18n/index.ts';
import { setFormatLocale } from './format.ts';
import { setApiLang } from './api.ts';

const STORAGE_KEY = 'stolik-lang';

function initialLang(): Lang {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isLang(stored)) return stored;
  } catch {
    /* localStorage недоступен — берём язык браузера */
  }
  return typeof navigator !== 'undefined' ? pickLang(navigator.languages ?? [navigator.language]) : DEFAULT_LANG;
}

/** Применяет язык к модулям вне React (форматирование, заголовок X-Lang) и к <html lang>. */
function applyLang(lang: Lang): void {
  setFormatLocale(INTL_LOCALE[lang]);
  setApiLang(lang);
  document.documentElement.lang = lang;
}

// Сразу при загрузке модуля, чтобы первый же рендер и запросы шли на нужном языке
const startLang = initialLang();
applyLang(startLang);

export interface I18n {
  lang: Lang;
  locale: string;
  setLang: (lang: Lang) => void;
  /** Перевод строки: t('Свободно {n} из {total}', { n, total }) */
  t: (source: string, vars?: Vars) => string;
  /** Число со словом: tn('guests', 3) → «3 гостя» */
  tn: (key: PluralKey, n: number, vars?: Vars) => string;
}

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(startLang);

  const setLang = useCallback((next: Lang) => {
    applyLang(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      /* язык просто не запомнится */
    }
    setLangState(next);
  }, []);

  useEffect(() => applyLang(lang), [lang]);

  const value = useMemo<I18n>(() => ({
    lang,
    locale: INTL_LOCALE[lang],
    setLang,
    t: (source, vars) => translate(lang, source, vars),
    tn: (key, n, vars) => translatePlural(lang, key, n, vars),
  }), [lang, setLang]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}

/** Переключатель языка: короткие коды, полное название — в подсказке и для скринридера. */
export function LanguageSwitcher({ compact }: { compact?: boolean }) {
  const { lang, setLang, t } = useI18n();
  return (
    <div className={`lang-switch ${compact ? 'lang-switch--compact' : ''}`} role="group" aria-label={t('Язык')}>
      <Languages aria-hidden="true" className="lang-switch__icon" />
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          aria-pressed={lang === l}
          aria-label={LANG_NAMES[l]}
          title={LANG_NAMES[l]}
          onClick={() => setLang(l)}
        >
          {LANG_SHORT[l]}
        </button>
      ))}
    </div>
  );
}
