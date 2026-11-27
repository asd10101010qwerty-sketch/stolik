import { msg } from '../../shared/i18n/index.ts';
// Публичные маршруты: страница брони по QR-коду, оплата, просмотр своей брони.
import { Router } from 'express';
import { z } from 'zod';
import { get, run, transaction } from '../db.ts';
import type { GuestBooking, PublicRestaurant } from '../../shared/types.ts';
import { HttpError, dateString, optionalEmail, parse, phoneString, requiredText, text, timeString } from '../lib/http.ts';
import {
  type BookingRowFull,
  availability,
  bookingByToken,
  createBooking,
  expireStaleHolds,
  toBooking,
  todayFor,
} from '../lib/bookings.ts';
import { isSubscriptionActive, menuOf, restaurantById, restaurantBySlug, tablesOf, toSettings } from '../lib/restaurants.ts';
import { chargeTestCard, paymentMode, validateCard } from '../lib/payments.ts';
import { rateLimit } from '../lib/rateLimit.ts';

export const publicRouter = Router();

function bookableState(r: ReturnType<typeof restaurantBySlug>): PublicRestaurant['unavailableReason'] {
  if (!isSubscriptionActive(r)) return 'subscription';
  if (r.accepting_bookings !== 1) return 'paused';
  return null;
}

publicRouter.get('/r/:slug', (req, res) => {
  const r = restaurantBySlug(String(req.params.slug));
  const { acceptingBookings: _ignored, ...settings } = toSettings(r);
  const reason = bookableState(r);
  const menu = menuOf(r.id, true);
  const body: PublicRestaurant = {
    settings,
    bookable: reason === null,
    unavailableReason: reason,
    today: todayFor(r),
    tables: tablesOf(r.id, true),
    categories: menu.categories,
    dishes: menu.dishes,
  };
  res.json(body);
});

const availabilityQuery = z.object({
  date: dateString,
  guests: z.coerce.number().int().min(1).max(100),
});

publicRouter.get('/r/:slug/availability', rateLimit('availability', 240, 60_000), (req, res) => {
  const r = restaurantBySlug(String(req.params.slug));
  const q = parse(availabilityQuery, req.query);
  if (bookableState(r) !== null) {
    res.json({ date: q.date, guests: q.guests, closed: true, slots: [] });
    return;
  }
  res.json(availability(r, q.date, q.guests));
});

export const bookingInputSchema = z.object({
  date: dateString,
  time: timeString,
  guests: z.number().int().min(1, msg('Минимум 1 гость')).max(100),
  tableId: z.number({ error: msg('Выберите столик') }).int().positive(msg('Выберите столик')),
  customerName: requiredText(100),
  customerPhone: phoneString,
  customerEmail: optionalEmail,
  comment: text(500).default(''),
  items: z
    .array(z.object({ dishId: z.number().int().positive(), qty: z.number().int().min(1).max(50) }))
    .max(60, msg('Слишком много позиций'))
    .default([]),
});

publicRouter.post('/r/:slug/bookings', rateLimit('booking', 20, 10 * 60_000), (req, res) => {
  const r = restaurantBySlug(String(req.params.slug));
  const reason = bookableState(r);
  if (reason !== null) {
    throw new HttpError(403, 'not_bookable', msg('Ресторан сейчас не принимает онлайн-бронирование'));
  }
  const input = parse(bookingInputSchema, req.body);
  const booking = createBooking(r, input, 'online', null);
  res.status(201).json({ token: booking.access_token, code: booking.code, status: booking.status });
});

function guestView(b: BookingRowFull): GuestBooking {
  const r = restaurantById(b.restaurant_id);
  return {
    ...toBooking(b),
    restaurant: { name: r.name, slug: r.slug, address: r.address, phone: r.phone, currency: r.currency },
    paymentEnabled: paymentMode() !== 'disabled',
  };
}

publicRouter.get('/bookings/:token', rateLimit('booking-view', 120, 60_000), (req, res) => {
  expireStaleHolds();
  res.json(guestView(bookingByToken(String(req.params.token))));
});

const cardSchema = z.object({
  number: z.string().max(30),
  expMonth: z.number().int(),
  expYear: z.number().int(),
  cvc: z.string().max(4).default(''),
  holder: z.string().trim().max(100).default(''),
});

publicRouter.post('/bookings/:token/pay', rateLimit('pay', 10, 10 * 60_000), (req, res) => {
  if (paymentMode() === 'disabled') {
    throw new HttpError(503, 'payments_disabled', msg('Онлайн-оплата временно недоступна. Свяжитесь с рестораном.'));
  }
  const card = parse(cardSchema, req.body);
  const cardErrors = validateCard(card);
  if (cardErrors) throw new HttpError(400, 'validation', msg('Проверьте данные карты'), cardErrors);

  const result = transaction(() => {
    expireStaleHolds();
    const b = bookingByToken(String(req.params.token));
    if (b.status === 'confirmed') throw new HttpError(409, 'already_paid', msg('Эта бронь уже оплачена'));
    if (b.status === 'expired') {
      throw new HttpError(409, 'hold_expired', msg('Время на оплату истекло, столик освобождён. Оформите бронь заново.'));
    }
    if (b.status !== 'pending_payment') throw new HttpError(409, 'not_payable', msg('Эту бронь нельзя оплатить'));

    const restaurant = restaurantById(b.restaurant_id);
    const charge = chargeTestCard(card);
    run(
      `INSERT INTO payments (booking_id, amount, currency, status, provider, card_brand, card_last4, failure_reason)
       VALUES (?, ?, ?, ?, 'test', ?, ?, ?)`,
      b.id, b.total, restaurant.currency, charge.ok ? 'succeeded' : 'failed', charge.brand, charge.last4,
      charge.ok ? null : charge.reason,
    );
    if (charge.ok) {
      run(
        `UPDATE bookings SET status = 'confirmed', hold_expires_at = NULL, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
        b.id,
      );
    }
    return { ok: charge.ok, reason: charge.ok ? null : charge.reason };
  });

  if (!result.ok) throw new HttpError(402, 'payment_declined', result.reason ?? msg('Оплата не прошла'));
  const updated = get<BookingRowFull>('SELECT * FROM bookings WHERE access_token = ?', String(req.params.token))!;
  res.json(guestView(updated));
});
