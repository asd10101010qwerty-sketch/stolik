// Ресторан: чтение настроек, подписка и преобразование строк БД в DTO.
import { msg } from '../../shared/i18n/index.ts';
import { all, get } from '../db.ts';
import type { DiningTable, Dish, MenuCategory, RestaurantSettings, Subscription, TableShape } from '../../shared/types.ts';
import { notFound } from './http.ts';

export const TRIAL_DAYS = 30;

export interface RestaurantRow {
  id: number;
  slug: string;
  name: string;
  description: string;
  address: string;
  phone: string;
  currency: string;
  timezone: string;
  open_time: string;
  close_time: string;
  closed_weekdays: string;
  slot_minutes: number;
  booking_minutes: number;
  deposit_per_guest: number;
  booking_window_days: number;
  min_lead_minutes: number;
  accepting_bookings: number;
  trial_ends_at: string;
  paid_until: string | null;
  created_at: string;
}

export function restaurantById(id: number): RestaurantRow {
  const r = get<RestaurantRow>('SELECT * FROM restaurants WHERE id = ?', id);
  if (!r) throw notFound(msg('Ресторан не найден'));
  return r;
}

export function restaurantBySlug(slug: string): RestaurantRow {
  const r = get<RestaurantRow>('SELECT * FROM restaurants WHERE slug = ?', slug);
  if (!r) throw notFound(msg('Ресторан не найден'));
  return r;
}

export function parseClosedWeekdays(value: string): number[] {
  return value
    .split(',')
    .filter(Boolean)
    .map(Number)
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
}

export function maxGuestsFor(restaurantId: number): number {
  const row = get<{ m: number | null }>(
    'SELECT MAX(seats_max) AS m FROM dining_tables WHERE restaurant_id = ? AND active = 1',
    restaurantId,
  );
  return row?.m ?? 0;
}

export function toSettings(r: RestaurantRow): RestaurantSettings {
  return {
    name: r.name,
    slug: r.slug,
    description: r.description,
    address: r.address,
    phone: r.phone,
    currency: r.currency,
    timezone: r.timezone,
    openTime: r.open_time,
    closeTime: r.close_time,
    closedWeekdays: parseClosedWeekdays(r.closed_weekdays),
    slotMinutes: r.slot_minutes,
    bookingMinutes: r.booking_minutes,
    depositPerGuest: r.deposit_per_guest,
    bookingWindowDays: r.booking_window_days,
    minLeadMinutes: r.min_lead_minutes,
    maxGuests: maxGuestsFor(r.id),
    acceptingBookings: r.accepting_bookings === 1,
  };
}

const DAY_MS = 86_400_000;

/** Подписка: 30 дней бесплатно с регистрации, дальше — оплаченный период (paid_until). */
export function subscriptionOf(r: Pick<RestaurantRow, 'trial_ends_at' | 'paid_until'>, now = Date.now()): Subscription {
  const trialEnd = Date.parse(r.trial_ends_at);
  const paidEnd = r.paid_until ? Date.parse(r.paid_until) : 0;
  if (trialEnd > now) {
    return { state: 'trial', trialEndsAt: r.trial_ends_at, paidUntil: r.paid_until, daysLeft: Math.ceil((trialEnd - now) / DAY_MS) };
  }
  if (paidEnd > now) {
    return { state: 'active', trialEndsAt: r.trial_ends_at, paidUntil: r.paid_until, daysLeft: Math.ceil((paidEnd - now) / DAY_MS) };
  }
  return { state: 'expired', trialEndsAt: r.trial_ends_at, paidUntil: r.paid_until, daysLeft: 0 };
}

export function isSubscriptionActive(r: RestaurantRow): boolean {
  return subscriptionOf(r).state !== 'expired';
}

interface TableRow {
  id: number;
  label: string;
  seats_min: number;
  seats_max: number;
  zone: string;
  shape: TableShape;
  x: number;
  y: number;
  active: number;
}

export function toTable(t: TableRow): DiningTable {
  return {
    id: t.id,
    label: t.label,
    seatsMin: t.seats_min,
    seatsMax: t.seats_max,
    zone: t.zone,
    shape: t.shape,
    x: t.x,
    y: t.y,
    active: t.active === 1,
  };
}

export function tablesOf(restaurantId: number, onlyActive: boolean): DiningTable[] {
  const rows = all<TableRow>(
    `SELECT * FROM dining_tables WHERE restaurant_id = ? ${onlyActive ? 'AND active = 1' : ''} ORDER BY label COLLATE NOCASE`,
    restaurantId,
  );
  return rows.map(toTable);
}

interface DishRow {
  id: number;
  category_id: number | null;
  name: string;
  description: string;
  price: number;
  image_url: string | null;
  available: number;
  sort: number;
}

export function toDish(d: DishRow): Dish {
  return {
    id: d.id,
    categoryId: d.category_id,
    name: d.name,
    description: d.description,
    price: d.price,
    imageUrl: d.image_url,
    available: d.available === 1,
    sort: d.sort,
  };
}

export function menuOf(restaurantId: number, onlyAvailable: boolean): { categories: MenuCategory[]; dishes: Dish[] } {
  const categories = all<MenuCategory>(
    'SELECT id, name, sort FROM menu_categories WHERE restaurant_id = ? ORDER BY sort, id',
    restaurantId,
  );
  const dishes = all<DishRow>(
    `SELECT * FROM dishes WHERE restaurant_id = ? ${onlyAvailable ? 'AND available = 1' : ''} ORDER BY sort, id`,
    restaurantId,
  ).map(toDish);
  return { categories, dishes };
}
