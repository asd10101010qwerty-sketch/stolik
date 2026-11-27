// Суммы хранятся в минимальных единицах валюты (тийины, копейки, центы) целыми числами.

export const CURRENCIES = ['UZS', 'KZT', 'RUB', 'USD', 'EUR'] as const;
export type Currency = (typeof CURRENCIES)[number];

/** Валюты, где копейки в меню не показывают. */
const WHOLE_UNIT_CURRENCIES = new Set<string>(['UZS', 'KZT']);

const cache = new Map<string, Intl.NumberFormat>();

export function formatMoney(minor: number, currency: string, locale = 'ru-RU'): string {
  const key = `${locale}|${currency}`;
  let fmt = cache.get(key);
  if (!fmt) {
    const whole = WHOLE_UNIT_CURRENCIES.has(currency);
    fmt = new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      currencyDisplay: 'code',
      minimumFractionDigits: whole ? 0 : 2,
      maximumFractionDigits: whole ? 0 : 2,
    });
    cache.set(key, fmt);
  }
  return fmt.format(minor / 100);
}

export function toMinor(major: number): number {
  return Math.round(major * 100);
}

export function toMajor(minor: number): number {
  return minor / 100;
}
