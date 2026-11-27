import { type Vars, msg } from '../../shared/i18n/index.ts';
// Свободные слоты, создание брони и смена статусов.
import { all, audit, get, run, transaction } from '../db.ts';
import { daysBetween, minutesToTime, nowInTimeZone, timeToMinutes, weekdayIndex } from '../../shared/time.ts';
import type {
  AdminBooking,
  Availability,
  Booking,
  BookingItem,
  BookingSource,
  BookingStatus,
  PaymentRecord,
} from '../../shared/types.ts';
import { ADMIN_STATUS_TRANSITIONS } from '../../shared/types.ts';
import { HttpError, notFound } from './http.ts';
import { type RestaurantRow, parseClosedWeekdays } from './restaurants.ts';
import { bookingCode, randomToken } from './security.ts';

/** Сколько минут гость держит столик, пока оплачивает. */
export const PAYMENT_HOLD_MINUTES = 15;

/** Брони, которые занимают столик. Неоплаченная держит место только до конца удержания. */
const BLOCKING_SQL = `(status = 'confirmed' OR (status = 'pending_payment' AND hold_expires_at > ?))`;

interface BlockingRow {
  table_id: number;
  start_min: number;
  end_min: number;
}

export interface DateCheck {
  ok: boolean;
  /** Исходная строка для перевода */
  reason?: string;
  vars?: Vars;
}

export function checkDate(r: RestaurantRow, date: string, ignoreWindow = false): DateCheck {
  const today = nowInTimeZone(r.timezone).date;
  const offset = daysBetween(today, date);
  if (!ignoreWindow) {
    if (offset < 0) return { ok: false, reason: msg('Эта дата уже прошла') };
    if (offset > r.booking_window_days) {
      return { ok: false, reason: msg('Бронь открыта не дальше чем на {n} дн. вперёд'), vars: { n: r.booking_window_days } };
    }
  }
  if (parseClosedWeekdays(r.closed_weekdays).includes(weekdayIndex(date))) {
    return { ok: false, reason: msg('В этот день ресторан не работает') };
  }
  return { ok: true };
}

/** Все времена начала брони в этот день, без учёта занятости. */
export function slotStarts(r: RestaurantRow, date: string, ignoreLead = false): number[] {
  const open = timeToMinutes(r.open_time);
  const close = timeToMinutes(r.close_time);
  const lastStart = close - r.booking_minutes;
  const now = nowInTimeZone(r.timezone);
  const earliest = !ignoreLead && date === now.date ? now.minutes + r.min_lead_minutes : -1;
  const starts: number[] = [];
  for (let m = open; m <= lastStart; m += r.slot_minutes) {
    if (m >= earliest) starts.push(m);
  }
  return starts;
}

function blockingFor(restaurantId: number, date: string, excludeBookingId = 0): BlockingRow[] {
  return all<BlockingRow>(
    `SELECT table_id, start_min, end_min FROM bookings
     WHERE restaurant_id = ? AND date = ? AND table_id IS NOT NULL AND id != ? AND ${BLOCKING_SQL}`,
    restaurantId, date, excludeBookingId, new Date().toISOString(),
  );
}

function fittingTableIds(restaurantId: number, guests: number): number[] {
  return all<{ id: number }>(
    `SELECT id FROM dining_tables
     WHERE restaurant_id = ? AND active = 1 AND seats_min <= ? AND seats_max >= ?
     ORDER BY seats_max, label`,
    restaurantId, guests, guests,
  ).map((t) => t.id);
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function availability(r: RestaurantRow, date: string, guests: number): Availability {
  const dateCheck = checkDate(r, date);
  if (!dateCheck.ok) return { date, guests, closed: true, slots: [] };
  const tables = fittingTableIds(r.id, guests);
  const blocking = blockingFor(r.id, date);
  const slots = slotStarts(r, date).map((start) => {
    const end = start + r.booking_minutes;
    const freeTableIds = tables.filter(
      (id) => !blocking.some((b) => b.table_id === id && overlaps(start, end, b.start_min, b.end_min)),
    );
    return { time: minutesToTime(start), startMin: start, freeTableIds };
  });
  return { date, guests, closed: false, slots };
}

export interface NewBookingInput {
  date: string;
  time: string;
  guests: number;
  tableId: number;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  comment: string;
  items: { dishId: number; qty: number }[];
}

interface DishPriceRow {
  id: number;
  name: string;
  price: number;
  available: number;
}

/**
 * Создаёт бронь в одной транзакции: проверяет дату, время, вместимость и занятость столика.
 * Онлайн-бронь с суммой к оплате получает статус pending_payment и удерживает столик 15 минут.
 */
export function createBooking(r: RestaurantRow, input: NewBookingInput, source: BookingSource, userId: number | null): BookingRowFull {
  return transaction(() => {
    const isAdmin = source === 'admin';
    const dateCheck = checkDate(r, input.date, isAdmin);
    if (!dateCheck.ok) throw new HttpError(409, 'date_unavailable', dateCheck.reason!, undefined, dateCheck.vars);

    const start = timeToMinutes(input.time);
    if (!slotStarts(r, input.date, isAdmin).includes(start)) {
      throw new HttpError(409, 'time_unavailable', msg('Это время недоступно для брони'), { time: msg('Выберите другое время') });
    }
    const end = start + r.booking_minutes;

    const table = get<{ id: number; label: string; seats_min: number; seats_max: number }>(
      'SELECT id, label, seats_min, seats_max FROM dining_tables WHERE id = ? AND restaurant_id = ? AND active = 1',
      input.tableId, r.id,
    );
    if (!table) throw new HttpError(409, 'table_unavailable', msg('Столик не найден'), { tableId: msg('Выберите другой столик') });
    if (input.guests < table.seats_min || input.guests > table.seats_max) {
      throw new HttpError(409, 'table_capacity', msg('Столик {label} рассчитан на {min}–{max} гостей'), {
        tableId: msg('Столик не подходит по количеству гостей'),
      }, { label: table.label, min: table.seats_min, max: table.seats_max });
    }
    const busy = blockingFor(r.id, input.date).some(
      (b) => b.table_id === table.id && overlaps(start, end, b.start_min, b.end_min),
    );
    if (busy) {
      throw new HttpError(409, 'table_taken', msg('Этот столик только что заняли. Выберите другой.'), { tableId: msg('Столик занят') });
    }

    // Цены берём из базы, а не от клиента
    const items: BookingItem[] = [];
    const merged = new Map<number, number>();
    for (const it of input.items) merged.set(it.dishId, (merged.get(it.dishId) ?? 0) + it.qty);
    for (const [dishId, qty] of merged) {
      const dish = get<DishPriceRow>(
        'SELECT id, name, price, available FROM dishes WHERE id = ? AND restaurant_id = ?',
        dishId, r.id,
      );
      if (!dish || dish.available !== 1) {
        throw new HttpError(409, 'dish_unavailable', msg('Одно из блюд больше недоступно. Обновите заказ.'), { items: msg('Блюдо недоступно') });
      }
      items.push({ dishId: dish.id, name: dish.name, price: dish.price, qty });
    }
    const itemsTotal = items.reduce((sum, it) => sum + it.price * it.qty, 0);
    const depositTotal = isAdmin ? 0 : r.deposit_per_guest * input.guests;
    const total = itemsTotal + depositTotal;

    // Брони из админки (по телефону) оплачиваются на месте и подтверждаются сразу
    const needsPayment = !isAdmin && total > 0;
    const status: BookingStatus = needsPayment ? 'pending_payment' : 'confirmed';
    const holdExpiresAt = needsPayment ? new Date(Date.now() + PAYMENT_HOLD_MINUTES * 60_000).toISOString() : null;

    let code = bookingCode();
    while (get('SELECT 1 FROM bookings WHERE code = ?', code)) code = bookingCode();

    const { lastId } = run(
      `INSERT INTO bookings (restaurant_id, table_id, table_label, code, access_token, date, start_min, end_min, guests,
         customer_name, customer_phone, customer_email, comment, status, source, items_total, deposit_total, total, hold_expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      r.id, table.id, table.label, code, randomToken(24), input.date, start, end, input.guests,
      input.customerName, input.customerPhone, input.customerEmail, input.comment, status, source,
      itemsTotal, depositTotal, total, holdExpiresAt,
    );
    for (const it of items) {
      run('INSERT INTO booking_items (booking_id, dish_id, name, price, qty) VALUES (?, ?, ?, ?, ?)', lastId, it.dishId, it.name, it.price, it.qty);
    }
    if (isAdmin) audit(r.id, userId, 'booking.create', 'booking', lastId, { code, date: input.date, time: input.time });
    return bookingRow(lastId)!;
  });
}

export interface BookingRowFull {
  id: number;
  restaurant_id: number;
  table_id: number | null;
  table_label: string;
  code: string;
  access_token: string;
  date: string;
  start_min: number;
  end_min: number;
  guests: number;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  comment: string;
  status: BookingStatus;
  source: BookingSource;
  items_total: number;
  deposit_total: number;
  total: number;
  hold_expires_at: string | null;
  created_at: string;
  updated_at: string;
}

export function bookingRow(id: number): BookingRowFull | undefined {
  return get<BookingRowFull>('SELECT * FROM bookings WHERE id = ?', id);
}

export function bookingByToken(token: string): BookingRowFull {
  const b = get<BookingRowFull>('SELECT * FROM bookings WHERE access_token = ?', token);
  if (!b) throw notFound(msg('Бронь не найдена'));
  return b;
}

export function toBooking(b: BookingRowFull): Booking {
  const items = all<{ dish_id: number | null; name: string; price: number; qty: number }>(
    'SELECT dish_id, name, price, qty FROM booking_items WHERE booking_id = ? ORDER BY id',
    b.id,
  ).map((i) => ({ dishId: i.dish_id, name: i.name, price: i.price, qty: i.qty }));
  return {
    id: b.id,
    code: b.code,
    date: b.date,
    startTime: minutesToTime(b.start_min),
    endTime: minutesToTime(b.end_min),
    guests: b.guests,
    tableId: b.table_id,
    tableLabel: b.table_label,
    customerName: b.customer_name,
    customerPhone: b.customer_phone,
    customerEmail: b.customer_email,
    comment: b.comment,
    status: b.status,
    source: b.source,
    itemsTotal: b.items_total,
    depositTotal: b.deposit_total,
    total: b.total,
    holdExpiresAt: b.hold_expires_at,
    createdAt: b.created_at,
    items,
  };
}

export function toAdminBooking(b: BookingRowFull): AdminBooking {
  const payments = all<{
    id: number; amount: number; status: 'succeeded' | 'failed'; provider: string;
    card_brand: string | null; card_last4: string | null; failure_reason: string | null; created_at: string;
  }>('SELECT * FROM payments WHERE booking_id = ? ORDER BY id DESC', b.id).map(
    (p): PaymentRecord => ({
      id: p.id,
      amount: p.amount,
      status: p.status,
      provider: p.provider,
      cardBrand: p.card_brand,
      cardLast4: p.card_last4,
      failureReason: p.failure_reason,
      createdAt: p.created_at,
    }),
  );
  return { ...toBooking(b), payments };
}

/** Помечает просроченные неоплаченные брони. Вызывается периодически и перед выборками. */
export function expireStaleHolds(): number {
  return run(
    `UPDATE bookings SET status = 'expired', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
     WHERE status = 'pending_payment' AND hold_expires_at <= ?`,
    new Date().toISOString(),
  ).changes;
}

export function changeStatus(restaurantId: number, bookingId: number, next: BookingStatus, userId: number): BookingRowFull {
  return transaction(() => {
    expireStaleHolds();
    const b = get<BookingRowFull>('SELECT * FROM bookings WHERE id = ? AND restaurant_id = ?', bookingId, restaurantId);
    if (!b) throw notFound(msg('Бронь не найдена'));
    if (!ADMIN_STATUS_TRANSITIONS[b.status].includes(next)) {
      throw new HttpError(409, 'bad_transition', msg('Этот статус сейчас нельзя установить'));
    }
    run(
      `UPDATE bookings SET status = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
      next, b.id,
    );
    audit(restaurantId, userId, 'booking.status', 'booking', b.id, { from: b.status, to: next, code: b.code });
    return bookingRow(b.id)!;
  });
}

export function todayFor(r: RestaurantRow): string {
  return nowInTimeZone(r.timezone).date;
}

