// Сквозной тест API на базе в памяти: npm test
process.env.DB_FILE = ':memory:';
process.env.PAYMENT_MODE = 'test';

import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { addDays, nowInTimeZone } from '../../shared/time.ts';

const { createApp } = await import('../index.ts');
const { run } = await import('../db.ts');

let server: Server;
let base = '';
let cookie = '';

before(async () => {
  server = createApp().listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

async function api(method: string, path: string, body?: unknown, withCookie = true) {
  const res = await fetch(base + path, {
    method,
    headers: {
      'content-type': 'application/json',
      'x-stolik': '1',
      ...(withCookie && cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0]!;
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}

// Бронируем на неделю вперёд, чтобы не зависеть от текущего времени суток
const TZ = 'Asia/Tashkent';
let date = addDays(nowInTimeZone(TZ).date, 7);
let tableId = 0;
let dishId = 0;

test('регистрация даёт 30 дней пробного периода', async () => {
  const res = await api('POST', '/api/auth/register', {
    restaurantName: 'Тест', slug: 'test-cafe', name: 'Владелец', email: 'owner@test.local',
    password: 'password123', timezone: TZ, currency: 'UZS',
  });
  assert.equal(res.status, 201);
  assert.equal(res.body.subscription.state, 'trial');
  assert.equal(res.body.subscription.daysLeft, 30);
});

test('без заголовка x-stolik изменяющий запрос отклоняется', async () => {
  const res = await fetch(`${base}/api/auth/logout`, { method: 'POST' });
  assert.equal(res.status, 403);
});

test('настройка ресторана: столик, блюдо, депозит', async () => {
  const settings = (await api('GET', '/api/admin/restaurant')).body;
  // Ресторан работает каждый день — дата брони не попадёт на выходной
  const put = await api('PUT', '/api/admin/restaurant', { ...settings, closedWeekdays: [], depositPerGuest: 1000_00 });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const t = await api('POST', '/api/admin/tables', { label: '1', seatsMin: 2, seatsMax: 4, zone: 'Зал', shape: 'round', x: 50, y: 50, active: true });
  assert.equal(t.status, 201);
  tableId = t.body.id;
  const d = await api('POST', '/api/admin/menu/dishes', { categoryId: null, name: 'Плов', description: '', price: 50_000_00, imageUrl: '', available: true });
  assert.equal(d.status, 201);
  dishId = d.body.id;
});

test('столик на 2–4 не предлагается компании из 6', async () => {
  const res = await api('GET', `/api/public/r/test-cafe/availability?date=${date}&guests=6`, undefined, false);
  assert.equal(res.status, 200);
  assert.ok(res.body.slots.every((s: { freeTableIds: number[] }) => s.freeTableIds.length === 0));
});

let token = '';

test('бронь с блюдами: сумма считается на сервере, столик удерживается', async () => {
  const res = await api('POST', '/api/public/r/test-cafe/bookings', {
    date, time: '19:00', guests: 3, tableId, customerName: 'Гость', customerPhone: '+998 90 123-45-67',
    items: [{ dishId, qty: 2 }],
  }, false);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  assert.equal(res.body.status, 'pending_payment');
  token = res.body.token;
  const view = await api('GET', `/api/public/bookings/${token}`, undefined, false);
  assert.equal(view.body.total, 2 * 50_000_00 + 3 * 1000_00);
  assert.equal(view.body.customerPhone, '+998901234567');
});

test('пересекающееся время на тот же столик отклоняется', async () => {
  const res = await api('POST', '/api/public/r/test-cafe/bookings', {
    date, time: '20:00', guests: 2, tableId, customerName: 'Другой', customerPhone: '+998901112233',
  }, false);
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'table_taken');
});

test('отклонённая карта не подтверждает бронь, успешная — подтверждает', async () => {
  const declined = await api('POST', `/api/public/bookings/${token}/pay`, { number: '4000 0000 0000 0002', expMonth: 12, expYear: 2099, cvc: '123' }, false);
  assert.equal(declined.status, 402);
  const bad = await api('POST', `/api/public/bookings/${token}/pay`, { number: '4242 4242 4242 4241', expMonth: 12, expYear: 2099, cvc: '123' }, false);
  assert.equal(bad.status, 400);
  assert.ok(bad.body.error.fields.number);
  const ok = await api('POST', `/api/public/bookings/${token}/pay`, { number: '4242 4242 4242 4242', expMonth: 12, expYear: 2099, cvc: '123' }, false);
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.status, 'confirmed');
  const again = await api('POST', `/api/public/bookings/${token}/pay`, { number: '4242 4242 4242 4242', expMonth: 12, expYear: 2099, cvc: '123' }, false);
  assert.equal(again.status, 409);
});

test('неоплаченная бронь освобождает столик после истечения удержания', async () => {
  date = addDays(date, 1);
  const res = await api('POST', '/api/public/r/test-cafe/bookings', {
    date, time: '12:00', guests: 2, tableId, customerName: 'Гость', customerPhone: '+998901112233',
  }, false);
  assert.equal(res.status, 201);
  run("UPDATE bookings SET hold_expires_at = '2000-01-01T00:00:00.000Z' WHERE access_token = ?", res.body.token);
  const avail = await api('GET', `/api/public/r/test-cafe/availability?date=${date}&guests=2`, undefined, false);
  const noon = avail.body.slots.find((s: { time: string }) => s.time === '12:00');
  assert.deepEqual(noon.freeTableIds, [tableId]);
  const pay = await api('POST', `/api/public/bookings/${res.body.token}/pay`, { number: '4242424242424242', expMonth: 12, expYear: 2099, cvc: '123' }, false);
  assert.equal(pay.status, 409);
  assert.equal(pay.body.error.code, 'hold_expired');
});

test('статистика видит предстоящую оплаченную бронь', async () => {
  const stats = await api('GET', '/api/admin/stats?days=7');
  assert.equal(stats.status, 200);
  assert.equal(stats.body.upcomingBookings, 1);
});

test('после пробного периода админка и онлайн-бронь закрываются', async () => {
  run("UPDATE restaurants SET trial_ends_at = '2000-01-01T00:00:00.000Z' WHERE slug = 'test-cafe'");
  const tables = await api('GET', '/api/admin/tables');
  assert.equal(tables.status, 402);
  const billing = await api('GET', '/api/admin/billing');
  assert.equal(billing.status, 200);
  assert.equal(billing.body.subscription.state, 'expired');
  const pub = await api('GET', '/api/public/r/test-cafe', undefined, false);
  assert.equal(pub.body.bookable, false);
  assert.equal(pub.body.unavailableReason, 'subscription');
  const book = await api('POST', '/api/public/r/test-cafe/bookings', {
    date, time: '15:00', guests: 2, tableId, customerName: 'Гость', customerPhone: '+998901112233',
  }, false);
  assert.equal(book.status, 403);
});

test('чужой пользователь не видит админку без входа', async () => {
  cookie = '';
  const res = await api('GET', '/api/admin/bookings');
  assert.equal(res.status, 401);
});

test('ошибки приходят на языке из заголовка X-Lang', async () => {
  const ask = (lang: string) => fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-stolik': '1', 'x-lang': lang },
    body: JSON.stringify({ email: 'nobody@test.local', password: 'wrong-password' }),
  }).then((r) => r.json() as Promise<{ error: { message: string } }>);
  assert.equal((await ask('ru')).error.message, 'Неверный email или пароль');
  assert.equal((await ask('en')).error.message, 'Wrong email or password');
  assert.equal((await ask('uz')).error.message, 'Email yoki parol notoʻgʻri');
  // Сообщение с параметрами внутри поля формы
  const reg = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-stolik': '1', 'x-lang': 'en' },
    body: JSON.stringify({ restaurantName: 'x'.repeat(130), slug: 'ok-slug', name: 'A', email: 'a@b.cd', password: 'password123', timezone: 'UTC', currency: 'USD' }),
  }).then((r) => r.json() as Promise<{ error: { fields: Record<string, string> } }>);
  assert.equal(reg.error.fields.restaurantName, 'No more than 120 characters');
});
