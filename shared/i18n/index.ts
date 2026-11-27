// Локализация. Ключ перевода — исходная русская строка (как в gettext): так код остаётся читаемым,
// а тест scripts/check-i18n.ts проверяет, что у каждой строки из кода есть перевод на все языки.
import { en } from './en.ts';
import { uz } from './uz.ts';
import { PLURALS, type PluralKey } from './plurals.ts';

export const LANGS = ['ru', 'uz', 'en'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'ru';

/** Локаль для Intl (даты, числа, валюта). */
export const INTL_LOCALE: Record<Lang, string> = { ru: 'ru-RU', uz: 'uz-Latn-UZ', en: 'en-GB' };
export const LANG_NAMES: Record<Lang, string> = { ru: 'Русский', uz: 'Oʻzbekcha', en: 'English' };
export const LANG_SHORT: Record<Lang, string> = { ru: 'RU', uz: 'UZ', en: 'EN' };

const DICTS: Record<Exclude<Lang, 'ru'>, Record<string, string>> = { en, uz };

export type Vars = Record<string, string | number>;

/** Маркер строки для перевода, когда перевод делается позже (константы, сообщения сервера). */
export const msg = (source: string): string => source;

export function isLang(value: unknown): value is Lang {
  return typeof value === 'string' && (LANGS as readonly string[]).includes(value);
}

/** Определяет язык по заголовку Accept-Language или navigator.language. */
export function pickLang(preferences: readonly string[]): Lang {
  for (const p of preferences) {
    const base = p.toLowerCase().split(/[-_;]/)[0]?.trim();
    if (isLang(base)) return base;
  }
  return DEFAULT_LANG;
}

function interpolate(template: string, vars?: Vars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (m, key: string) => (key in vars ? String(vars[key]) : m));
}

export function translate(lang: Lang, source: string, vars?: Vars): string {
  const text = lang === 'ru' ? source : DICTS[lang][source] ?? source;
  return interpolate(text, vars);
}

/** Число со словом в правильной форме: «3 гостя», «3 guests», «3 mehmon». */
export function translatePlural(lang: Lang, key: PluralKey, n: number, vars?: Vars): string {
  const forms = PLURALS[key][lang];
  const rule = new Intl.PluralRules(INTL_LOCALE[lang]).select(n) as keyof typeof forms;
  const template = forms[rule] ?? forms.other;
  return interpolate(template, { n, ...vars });
}

// ——— Сообщения с параметрами, которые проходят через строку (сообщения zod на сервере) ———
const SEP = '\u0001';

/** Сообщение с параметрами, упакованное в одну строку: msgv('Не длиннее {max} символов', { max }). */
export const msgv = (source: string, vars: Vars): string => `${source}${SEP}${JSON.stringify(vars)}`;

export function translatePacked(lang: Lang, packed: string): string {
  const idx = packed.indexOf(SEP);
  if (idx < 0) return translate(lang, packed);
  let vars: Vars | undefined;
  try {
    vars = JSON.parse(packed.slice(idx + 1)) as Vars;
  } catch {
    vars = undefined;
  }
  return translate(lang, packed.slice(0, idx), vars);
}

export type { PluralKey };
