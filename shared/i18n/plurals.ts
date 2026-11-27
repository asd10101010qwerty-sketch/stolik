// Формы слов с числом. Ключи форм — категории Intl.PluralRules для языка.
type Forms = { one?: string; few?: string; many?: string; other: string };

export const PLURALS = {
  guests: {
    ru: { one: '{n} гость', few: '{n} гостя', many: '{n} гостей', other: '{n} гостя' },
    uz: { other: '{n} mehmon' },
    en: { one: '{n} guest', other: '{n} guests' },
  },
  days: {
    ru: { one: '{n} день', few: '{n} дня', many: '{n} дней', other: '{n} дня' },
    uz: { other: '{n} kun' },
    en: { one: '{n} day', other: '{n} days' },
  },
  seats: {
    ru: { one: '{n} место', few: '{n} места', many: '{n} мест', other: '{n} места' },
    uz: { other: '{n} oʻrin' },
    en: { one: '{n} seat', other: '{n} seats' },
  },
  /** «для 3 гостей» — родительный падеж */
  forGuests: {
    ru: { one: 'для {n} гостя', few: 'для {n} гостей', many: 'для {n} гостей', other: 'для {n} гостя' },
    uz: { other: '{n} mehmon uchun' },
    en: { one: 'for {n} guest', other: 'for {n} guests' },
  },
} satisfies Record<string, Record<'ru' | 'uz' | 'en', Forms>>;

export type PluralKey = keyof typeof PLURALS;
