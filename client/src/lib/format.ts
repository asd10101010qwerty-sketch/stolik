import { formatMoney as formatMoneyIn } from '@shared/money.ts';
import type { BookingStatus } from '@shared/types.ts';

// Текущая локаль задаётся I18nProvider. Компоненты перерисовываются при смене языка через контекст.
let locale = 'ru-RU';
const cache = new Map<string, Intl.DateTimeFormat>();

export function setFormatLocale(next: string): void {
  locale = next;
}

function dtf(options: Intl.DateTimeFormatOptions, utc = true): Intl.DateTimeFormat {
  const key = `${locale}|${utc}|${JSON.stringify(options)}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale, utc ? { ...options, timeZone: 'UTC' } : options);
    cache.set(key, f);
  }
  return f;
}

const utc = (date: string) => new Date(`${date}T00:00:00Z`);
/** Убираем «г.» и точки сокращений, которые Intl добавляет в некоторых языках. */
const tidy = (s: string) => s.replace(/\s?\u0433\.$/, '').replace(/\.$/, '');

// В ICU браузеров нет полноценных данных для узбекского: Intl выдаёт «M12 1, Tue».
// Поэтому для uz названия месяцев и дней недели заданы вручную (официальная латиница).
const UZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const UZ_MONTHS_SHORT = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
/** 0 — воскресенье, как Date.getUTCDay() */
const UZ_WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
const UZ_WEEKDAYS_SHORT = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
const isUz = () => locale.startsWith('uz');
/** Числа и суммы для uz — с пробелами между разрядами, как принято в Узбекистане. */
const numberLocale = () => (isUz() ? 'ru-RU' : locale);

export function formatMoney(minor: number, currency: string): string {
  return formatMoneyIn(minor, currency, numberLocale());
}

/** «пятница, 4 декабря» / «Friday 4 December» / «juma, 4-dekabr» */
export function formatDateLong(date: string): string {
  if (isUz()) {
    const d = utc(date);
    return `${UZ_WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()}-${UZ_MONTHS[d.getUTCMonth()]}`;
  }
  return tidy(dtf({ weekday: 'long', day: 'numeric', month: 'long' }).format(utc(date)));
}

export function formatDate(date: string): string {
  if (isUz()) {
    const d = utc(date);
    return `${d.getUTCDate()}-${UZ_MONTHS[d.getUTCMonth()]}`;
  }
  return tidy(dtf({ day: 'numeric', month: 'long' }).format(utc(date)));
}

export function formatDateFull(date: Date): string {
  if (isUz()) return `${date.getFullYear()}-yil ${date.getDate()}-${UZ_MONTHS[date.getMonth()]}`;
  return tidy(dtf({ day: 'numeric', month: 'long', year: 'numeric' }, false).format(date));
}

export function formatWeekdayShort(date: string): string {
  if (isUz()) return UZ_WEEKDAYS_SHORT[utc(date).getUTCDay()]!;
  return tidy(dtf({ weekday: 'short' }).format(utc(date)));
}

/** Короткое название дня недели по индексу 0 — понедельник … 6 — воскресенье. */
export function weekdayShortByIndex(index: number): string {
  if (isUz()) return UZ_WEEKDAYS_SHORT[(index + 1) % 7]!;
  // 2024-01-01 — понедельник
  return tidy(dtf({ weekday: 'short' }).format(new Date(Date.UTC(2024, 0, 1 + index))));
}

export function formatMonthShort(date: string): string {
  if (isUz()) return UZ_MONTHS_SHORT[utc(date).getUTCMonth()]!;
  return tidy(dtf({ month: 'short' }).format(utc(date)));
}

export function formatDayNumber(date: string): string {
  return String(utc(date).getUTCDate());
}

export function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (isUz()) {
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return `${d.getDate()}-${UZ_MONTHS_SHORT[d.getMonth()]}, ${hm}`;
  }
  return dtf({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, false).format(d);
}

export function formatCompact(n: number): string {
  if (isUz()) {
    const one = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');
    if (Math.abs(n) >= 1e9) return `${one(n / 1e9)} mlrd`;
    if (Math.abs(n) >= 1e6) return `${one(n / 1e6)} mln`;
    if (Math.abs(n) >= 1e3) return `${one(n / 1e3)} ming`;
    return String(n);
  }
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

export const STATUS_TONE: Record<BookingStatus, 'success' | 'warning' | 'danger' | 'info' | 'muted'> = {
  pending_payment: 'warning',
  confirmed: 'success',
  completed: 'info',
  no_show: 'danger',
  cancelled: 'muted',
  expired: 'muted',
};

/** Ввод суммы в основных единицах → минимальные единицы. */
export function parseMoneyInput(value: string): number | null {
  const normalized = value.replace(/\s/g, '').replace(',', '.');
  if (normalized === '') return 0;
  const n = Number(normalized);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function moneyInputValue(minor: number): string {
  const major = minor / 100;
  return Number.isInteger(major) ? String(major) : major.toFixed(2);
}
