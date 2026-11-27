import { msg } from '../../shared/i18n/index.ts';
// Админ-панель ресторана. Все маршруты требуют входа; почти все — активной подписки.
import { Router, type Request } from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { all, audit, get, run } from '../db.ts';
import type { AdminBooking, BookingStatus, DashboardStats, Paginated } from '../../shared/types.ts';
import { addDays, daysBetween, timeToMinutes } from '../../shared/time.ts';
import {
  HttpError,
  dateString,
  idParam,
  moneyMinor,
  notFound,
  parse,
  requiredText,
  text,
  timeString,
} from '../lib/http.ts';
import { requireActiveSubscription, requireAuth, requireOwner } from '../lib/auth.ts';
import {
  type BookingRowFull,
  availability,
  bookingRow,
  changeStatus,
  createBooking,
  expireStaleHolds,
  toAdminBooking,
  toBooking,
  todayFor,
} from '../lib/bookings.ts';
import { menuOf, subscriptionOf, tablesOf, toSettings } from '../lib/restaurants.ts';
import { bookingInputSchema } from './public.ts';

export const adminRouter = Router();
adminRouter.use(requireAuth);

const rid = (req: Request) => req.restaurant!.id;
const uid = (req: Request) => req.user!.id;

// ——— Подписка (доступна и после окончания пробного периода) ———

adminRouter.get('/billing', (req, res) => {
  const r = req.restaurant!;
  res.json({ subscription: subscriptionOf(r), registeredAt: r.created_at, paymentMethodsAvailable: false });
});

adminRouter.use(requireActiveSubscription);

// ——— Настройки ресторана ———

adminRouter.get('/restaurant', (req, res) => {
  res.json(toSettings(req.restaurant!));
});

const settingsSchema = z
  .object({
    name: requiredText(120),
    description: text(600),
    address: text(200),
    phone: text(40),
    currency: z.enum(['UZS', 'KZT', 'RUB', 'USD', 'EUR']),
    timezone: z.string().refine((tz) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: tz });
        return true;
      } catch {
        return false;
      }
    }, msg('Неизвестный часовой пояс')),
    openTime: timeString,
    closeTime: timeString,
    closedWeekdays: z.array(z.number().int().min(0).max(6)).max(7),
    slotMinutes: z.union([z.literal(15), z.literal(30), z.literal(60)]),
    bookingMinutes: z.number().int().min(30, msg('Минимум 30 минут')).max(480, msg('Максимум 8 часов')),
    depositPerGuest: moneyMinor,
    bookingWindowDays: z.number().int().min(1).max(180),
    minLeadMinutes: z.number().int().min(0).max(1440),
    acceptingBookings: z.boolean(),
  })
  .superRefine((s, ctx) => {
    const open = timeToMinutes(s.openTime);
    const close = timeToMinutes(s.closeTime);
    if (close <= open) ctx.addIssue({ code: 'custom', path: ['closeTime'], message: msg('Закрытие должно быть позже открытия') });
    else if (close - open < s.bookingMinutes) {
      ctx.addIssue({ code: 'custom', path: ['bookingMinutes'], message: msg('Длительность брони больше, чем часы работы') });
    }
    if (s.closedWeekdays.length === 7) ctx.addIssue({ code: 'custom', path: ['closedWeekdays'], message: msg('Оставьте хотя бы один рабочий день') });
  });

adminRouter.put('/restaurant', requireOwner, (req, res) => {
  const s = parse(settingsSchema, req.body);
  const r = req.restaurant!;
  run(
    `UPDATE restaurants SET name = ?, description = ?, address = ?, phone = ?, currency = ?, timezone = ?,
       open_time = ?, close_time = ?, closed_weekdays = ?, slot_minutes = ?, booking_minutes = ?,
       deposit_per_guest = ?, booking_window_days = ?, min_lead_minutes = ?, accepting_bookings = ?
     WHERE id = ?`,
    s.name, s.description, s.address, s.phone, s.currency, s.timezone, s.openTime, s.closeTime,
    [...new Set(s.closedWeekdays)].sort().join(','), s.slotMinutes, s.bookingMinutes, s.depositPerGuest,
    s.bookingWindowDays, s.minLeadMinutes, s.acceptingBookings ? 1 : 0, r.id,
  );
  audit(r.id, uid(req), 'restaurant.update', 'restaurant', r.id);
  res.json(toSettings(get('SELECT * FROM restaurants WHERE id = ?', r.id) as typeof r));
});

// ——— QR-код ———

function publicBookingUrl(req: Request): string {
  // В продакшене адрес задаётся PUBLIC_URL. В разработке берём адрес Vite из заголовка прокси
  const devHost = process.env.NODE_ENV !== 'production' ? req.get('x-forwarded-host') : undefined;
  const base = (process.env.PUBLIC_URL ?? `${req.protocol}://${devHost ?? req.get('host')}`).replace(/\/+$/, '');
  return `${base}/r/${req.restaurant!.slug}`;
}

adminRouter.get('/qr', (req, res) => {
  res.json({ url: publicBookingUrl(req) });
});

adminRouter.get('/qr.svg', async (req, res) => {
  const svg = await QRCode.toString(publicBookingUrl(req), { type: 'svg', margin: 1, errorCorrectionLevel: 'M' });
  res.type('image/svg+xml').send(svg);
});

adminRouter.get('/qr.png', async (req, res) => {
  const size = Math.min(Math.max(Number(req.query.size) || 1024, 256), 2048);
  const png = await QRCode.toBuffer(publicBookingUrl(req), { type: 'png', width: size, margin: 2, errorCorrectionLevel: 'M' });
  res.type('image/png');
  if (req.query.download) res.setHeader('Content-Disposition', `attachment; filename="qr-${req.restaurant!.slug}.png"`);
  res.send(png);
});

// ——— Столы ———

const tableSchema = z
  .object({
    label: requiredText(20),
    seatsMin: z.number().int().min(1).max(50),
    seatsMax: z.number().int().min(1).max(50),
    zone: text(40),
    shape: z.enum(['round', 'square', 'rect']),
    x: z.number().min(0).max(100),
    y: z.number().min(0).max(100),
    active: z.boolean(),
  })
  .refine((t) => t.seatsMax >= t.seatsMin, { path: ['seatsMax'], message: msg('Не меньше минимума') });

const positionSchema = z.object({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) });

function assertUniqueLabel(restaurantId: number, label: string, exceptId = 0): void {
  if (get('SELECT 1 FROM dining_tables WHERE restaurant_id = ? AND label = ? AND id != ?', restaurantId, label, exceptId)) {
    throw new HttpError(409, 'label_taken', msg('Столик с таким номером уже есть'), { label: msg('Номер уже занят') });
  }
}

adminRouter.get('/tables', (req, res) => {
  res.json(tablesOf(rid(req), false));
});

adminRouter.post('/tables', (req, res) => {
  const t = parse(tableSchema, req.body);
  assertUniqueLabel(rid(req), t.label);
  const { lastId } = run(
    'INSERT INTO dining_tables (restaurant_id, label, seats_min, seats_max, zone, shape, x, y, active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    rid(req), t.label, t.seatsMin, t.seatsMax, t.zone, t.shape, t.x, t.y, t.active ? 1 : 0,
  );
  audit(rid(req), uid(req), 'table.create', 'table', lastId, { label: t.label });
  res.status(201).json(tablesOf(rid(req), false).find((x) => x.id === lastId));
});

adminRouter.put('/tables/:id', (req, res) => {
  const id = idParam(req);
  const t = parse(tableSchema, req.body);
  assertUniqueLabel(rid(req), t.label, id);
  const { changes } = run(
    `UPDATE dining_tables SET label = ?, seats_min = ?, seats_max = ?, zone = ?, shape = ?, x = ?, y = ?, active = ?
     WHERE id = ? AND restaurant_id = ?`,
    t.label, t.seatsMin, t.seatsMax, t.zone, t.shape, t.x, t.y, t.active ? 1 : 0, id, rid(req),
  );
  if (!changes) throw notFound(msg('Столик не найден'));
  audit(rid(req), uid(req), 'table.update', 'table', id, { label: t.label });
  res.json(tablesOf(rid(req), false).find((x) => x.id === id));
});

adminRouter.patch('/tables/:id/position', (req, res) => {
  const id = idParam(req);
  const p = parse(positionSchema, req.body);
  const { changes } = run('UPDATE dining_tables SET x = ?, y = ? WHERE id = ? AND restaurant_id = ?', p.x, p.y, id, rid(req));
  if (!changes) throw notFound(msg('Столик не найден'));
  res.status(204).end();
});

adminRouter.delete('/tables/:id', (req, res) => {
  const id = idParam(req);
  const r = req.restaurant!;
  const future = get<{ n: number }>(
    `SELECT COUNT(*) AS n FROM bookings WHERE table_id = ? AND date >= ? AND status IN ('confirmed','pending_payment')`,
    id, todayFor(r),
  );
  if (future && future.n > 0) {
    throw new HttpError(409, 'table_has_bookings', msg('На этот столик есть предстоящие брони ({n}). Отключите его вместо удаления или перенесите брони.'), undefined, { n: future.n });
  }
  const { changes } = run('DELETE FROM dining_tables WHERE id = ? AND restaurant_id = ?', id, r.id);
  if (!changes) throw notFound(msg('Столик не найден'));
  audit(r.id, uid(req), 'table.delete', 'table', id);
  res.status(204).end();
});

// ——— Меню ———

const categorySchema = z.object({ name: requiredText(60), sort: z.number().int().min(0).max(9999).default(0) });

const imageUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine((s) => {
    if (s === '') return true;
    try {
      return new URL(s).protocol === 'https:';
    } catch {
      return false;
    }
  }, msg('Ссылка на картинку должна начинаться с https://'))
  .transform((s) => (s === '' ? null : s));

const dishSchema = z.object({
  categoryId: z.number().int().positive().nullable(),
  name: requiredText(100),
  description: text(400),
  price: moneyMinor,
  imageUrl: imageUrlSchema,
  available: z.boolean(),
  sort: z.number().int().min(0).max(9999).default(0),
});

adminRouter.get('/menu', (req, res) => {
  res.json(menuOf(rid(req), false));
});

adminRouter.post('/menu/categories', (req, res) => {
  const c = parse(categorySchema, req.body);
  const { lastId } = run('INSERT INTO menu_categories (restaurant_id, name, sort) VALUES (?, ?, ?)', rid(req), c.name, c.sort);
  res.status(201).json({ id: lastId, ...c });
});

adminRouter.put('/menu/categories/:id', (req, res) => {
  const id = idParam(req);
  const c = parse(categorySchema, req.body);
  const { changes } = run('UPDATE menu_categories SET name = ?, sort = ? WHERE id = ? AND restaurant_id = ?', c.name, c.sort, id, rid(req));
  if (!changes) throw notFound(msg('Категория не найдена'));
  res.json({ id, ...c });
});

adminRouter.delete('/menu/categories/:id', (req, res) => {
  const id = idParam(req);
  const { changes } = run('DELETE FROM menu_categories WHERE id = ? AND restaurant_id = ?', id, rid(req));
  if (!changes) throw notFound(msg('Категория не найдена'));
  audit(rid(req), uid(req), 'category.delete', 'category', id);
  res.status(204).end();
});

function assertCategory(restaurantId: number, categoryId: number | null): void {
  if (categoryId !== null && !get('SELECT 1 FROM menu_categories WHERE id = ? AND restaurant_id = ?', categoryId, restaurantId)) {
    throw new HttpError(400, 'validation', msg('Категория не найдена'), { categoryId: msg('Категория не найдена') });
  }
}

adminRouter.post('/menu/dishes', (req, res) => {
  const d = parse(dishSchema, req.body);
  assertCategory(rid(req), d.categoryId);
  const { lastId } = run(
    'INSERT INTO dishes (restaurant_id, category_id, name, description, price, image_url, available, sort) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    rid(req), d.categoryId, d.name, d.description, d.price, d.imageUrl, d.available ? 1 : 0, d.sort,
  );
  res.status(201).json(menuOf(rid(req), false).dishes.find((x) => x.id === lastId));
});

adminRouter.put('/menu/dishes/:id', (req, res) => {
  const id = idParam(req);
  const d = parse(dishSchema, req.body);
  assertCategory(rid(req), d.categoryId);
  const { changes } = run(
    `UPDATE dishes SET category_id = ?, name = ?, description = ?, price = ?, image_url = ?, available = ?, sort = ?
     WHERE id = ? AND restaurant_id = ?`,
    d.categoryId, d.name, d.description, d.price, d.imageUrl, d.available ? 1 : 0, d.sort, id, rid(req),
  );
  if (!changes) throw notFound(msg('Блюдо не найдено'));
  audit(rid(req), uid(req), 'dish.update', 'dish', id, { price: d.price });
  res.json(menuOf(rid(req), false).dishes.find((x) => x.id === id));
});

adminRouter.delete('/menu/dishes/:id', (req, res) => {
  const id = idParam(req);
  const { changes } = run('DELETE FROM dishes WHERE id = ? AND restaurant_id = ?', id, rid(req));
  if (!changes) throw notFound(msg('Блюдо не найдено'));
  audit(rid(req), uid(req), 'dish.delete', 'dish', id);
  res.status(204).end();
});

// ——— Брони ———

const STATUSES = ['pending_payment', 'confirmed', 'completed', 'no_show', 'cancelled', 'expired'] as const;

const listQuery = z.object({
  from: dateString.optional(),
  to: dateString.optional(),
  status: z.enum(STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
  sort: z.enum(['date_asc', 'date_desc', 'created_desc']).default('date_asc'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(20),
});

const SORT_SQL = {
  date_asc: 'date ASC, start_min ASC',
  date_desc: 'date DESC, start_min DESC',
  created_desc: 'created_at DESC',
} as const;

adminRouter.get('/bookings', (req, res) => {
  expireStaleHolds();
  const q = parse(listQuery, req.query);
  const where: string[] = ['restaurant_id = ?'];
  const params: (string | number)[] = [rid(req)];
  if (q.from) { where.push('date >= ?'); params.push(q.from); }
  if (q.to) { where.push('date <= ?'); params.push(q.to); }
  if (q.status) { where.push('status = ?'); params.push(q.status); }
  if (q.q) {
    const like = `%${q.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push("(customer_name LIKE ? ESCAPE '\\' OR customer_phone LIKE ? ESCAPE '\\' OR code LIKE ? ESCAPE '\\')");
    params.push(like, like, like);
  }
  const whereSql = where.join(' AND ');
  const total = get<{ n: number }>(`SELECT COUNT(*) AS n FROM bookings WHERE ${whereSql}`, ...params)!.n;
  const rows = all<BookingRowFull>(
    `SELECT * FROM bookings WHERE ${whereSql} ORDER BY ${SORT_SQL[q.sort]} LIMIT ? OFFSET ?`,
    ...params, q.pageSize, (q.page - 1) * q.pageSize,
  );
  const body: Paginated<AdminBooking> = { items: rows.map(toAdminBooking), total, page: q.page, pageSize: q.pageSize };
  res.json(body);
});

adminRouter.get('/bookings/:id', (req, res) => {
  expireStaleHolds();
  const b = get<BookingRowFull>('SELECT * FROM bookings WHERE id = ? AND restaurant_id = ?', idParam(req), rid(req));
  if (!b) throw notFound(msg('Бронь не найдена'));
  res.json(toAdminBooking(b));
});

adminRouter.patch('/bookings/:id/status', (req, res) => {
  const { status } = parse(z.object({ status: z.enum(STATUSES) }), req.body);
  const b = changeStatus(rid(req), idParam(req), status as BookingStatus, uid(req));
  res.json(toAdminBooking(b));
});

adminRouter.post('/bookings', (req, res) => {
  const input = parse(bookingInputSchema, req.body);
  const b = createBooking(req.restaurant!, input, 'admin', uid(req));
  res.status(201).json(toAdminBooking(bookingRow(b.id)!));
});

adminRouter.get('/availability', (req, res) => {
  const q = parse(z.object({ date: dateString, guests: z.coerce.number().int().min(1).max(100) }), req.query);
  res.json(availability(req.restaurant!, q.date, q.guests));
});

// ——— Обзор ———

adminRouter.get('/stats', (req, res) => {
  expireStaleHolds();
  const r = req.restaurant!;
  const { days } = parse(z.object({ days: z.coerce.number().int().refine((d) => [7, 14, 30].includes(d)).default(14) }), req.query);
  const today = todayFor(r);
  const from = addDays(today, -(days - 1));

  const todayRow = get<{ n: number; g: number | null }>(
    "SELECT COUNT(*) AS n, SUM(guests) AS g FROM bookings WHERE restaurant_id = ? AND date = ? AND status IN ('confirmed','completed')",
    r.id, today,
  )!;
  const upcoming = get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM bookings WHERE restaurant_id = ? AND date >= ? AND status = 'confirmed'",
    r.id, today,
  )!.n;
  const pending = get<{ n: number }>(
    "SELECT COUNT(*) AS n FROM bookings WHERE restaurant_id = ? AND status = 'pending_payment'",
    r.id,
  )!.n;

  const perDay = all<{ date: string; bookings: number; guests: number }>(
    `SELECT date, COUNT(*) AS bookings, SUM(guests) AS guests FROM bookings
     WHERE restaurant_id = ? AND date BETWEEN ? AND ? AND status IN ('confirmed','completed','no_show')
     GROUP BY date`,
    r.id, from, today,
  );
  // Выручка считается по успешным платежам, по дате визита
  const revenueRows = all<{ date: string; revenue: number }>(
    `SELECT b.date AS date, SUM(p.amount) AS revenue FROM payments p JOIN bookings b ON b.id = p.booking_id
     WHERE b.restaurant_id = ? AND p.status = 'succeeded' AND b.date BETWEEN ? AND ?
     GROUP BY b.date`,
    r.id, from, today,
  );
  const series = Array.from({ length: daysBetween(from, today) + 1 }, (_, i) => {
    const date = addDays(from, i);
    const d = perDay.find((x) => x.date === date);
    return {
      date,
      bookings: d?.bookings ?? 0,
      guests: d?.guests ?? 0,
      revenue: revenueRows.find((x) => x.date === date)?.revenue ?? 0,
    };
  });

  const outcome = get<{ done: number; noshow: number }>(
    `SELECT SUM(status = 'completed') AS done, SUM(status = 'no_show') AS noshow FROM bookings
     WHERE restaurant_id = ? AND date BETWEEN ? AND ?`,
    r.id, from, today,
  )!;
  const finished = (outcome.done ?? 0) + (outcome.noshow ?? 0);

  const next = all<BookingRowFull>(
    `SELECT * FROM bookings WHERE restaurant_id = ? AND date >= ? AND status IN ('confirmed','pending_payment')
     ORDER BY date, start_min LIMIT 8`,
    r.id, today,
  );

  const body: DashboardStats = {
    today,
    todayBookings: todayRow.n,
    todayGuests: todayRow.g ?? 0,
    upcomingBookings: upcoming,
    pendingPayment: pending,
    revenue: series.reduce((s, d) => s + d.revenue, 0),
    noShowRate: finished > 0 ? (outcome.noshow ?? 0) / finished : null,
    days: series,
    nextBookings: next.map(toBooking),
  };
  res.json(body);
});

// ——— Журнал действий ———

adminRouter.get('/audit', requireOwner, (req, res) => {
  const rows = all<{ id: number; action: string; entity: string; entity_id: number | null; details: string; created_at: string; user_name: string | null }>(
    `SELECT a.id, a.action, a.entity, a.entity_id, a.details, a.created_at, u.name AS user_name
     FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
     WHERE a.restaurant_id = ? ORDER BY a.id DESC LIMIT 100`,
    rid(req),
  );
  res.json(rows.map((r) => ({ ...r, details: JSON.parse(r.details) as unknown })));
});
