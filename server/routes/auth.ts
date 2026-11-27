import { msg, translate, translatePacked } from '../../shared/i18n/index.ts';
import { Router } from 'express';
import { z } from 'zod';
import { audit, get, run, transaction } from '../db.ts';
import type { SessionUser } from '../../shared/types.ts';
import { HttpError, parse, requestLang, requiredText } from '../lib/http.ts';
import { createSession, destroySession, requireAuth } from '../lib/auth.ts';
import { TRIAL_DAYS, restaurantById, subscriptionOf } from '../lib/restaurants.ts';
import { DUMMY_HASH, hashPassword, verifyPassword } from '../lib/security.ts';
import { rateLimit } from '../lib/rateLimit.ts';

export const authRouter = Router();

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3, msg('Адрес: минимум 3 символа'))
  .max(40, msg('Адрес: не длиннее 40 символов'))
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, msg('Адрес: латиница, цифры и дефис'));

const RESERVED_SLUGS = new Set(['admin', 'api', 'login', 'register', 'b', 'r', 'app', 'www']);

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const registerSchema = z.object({
  restaurantName: requiredText(120),
  slug: slugSchema.refine((s) => !RESERVED_SLUGS.has(s), msg('Этот адрес занят')),
  name: requiredText(100),
  email: z.email(msg('Некорректный email')).trim().max(200),
  password: z.string().min(8, msg('Пароль: минимум 8 символов')).max(200),
  timezone: z.string().refine(isValidTimeZone, msg('Неизвестный часовой пояс')),
  currency: z.enum(['UZS', 'KZT', 'RUB', 'USD', 'EUR']),
});

const loginSchema = z.object({
  email: z.string().trim().max(200),
  password: z.string().max(200),
});

export function sessionUser(userId: number): SessionUser {
  const u = get<{ id: number; name: string; email: string; role: 'owner' | 'staff'; restaurant_id: number }>(
    'SELECT id, name, email, role, restaurant_id FROM users WHERE id = ?',
    userId,
  );
  if (!u) throw new HttpError(401, 'unauthorized', msg('Войдите в аккаунт'));
  const r = restaurantById(u.restaurant_id);
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    restaurant: { id: r.id, name: r.name, slug: r.slug, currency: r.currency },
    subscription: subscriptionOf(r),
  };
}

authRouter.post('/register', rateLimit('register', 10, 60 * 60_000), (req, res) => {
  const body = parse(registerSchema, req.body);
  const passwordHash = hashPassword(body.password);
  const userId = transaction(() => {
    if (get('SELECT 1 FROM restaurants WHERE slug = ?', body.slug)) {
      throw new HttpError(409, 'slug_taken', msg('Этот адрес уже занят'), { slug: msg('Этот адрес уже занят') });
    }
    if (get('SELECT 1 FROM users WHERE email = ?', body.email)) {
      throw new HttpError(409, 'email_taken', msg('Аккаунт с таким email уже есть'), { email: msg('Аккаунт с таким email уже есть') });
    }
    const trialEnds = new Date(Date.now() + TRIAL_DAYS * 86_400_000).toISOString();
    const { lastId: restaurantId } = run(
      'INSERT INTO restaurants (slug, name, timezone, currency, trial_ends_at) VALUES (?, ?, ?, ?, ?)',
      body.slug, body.restaurantName, body.timezone, body.currency, trialEnds,
    );
    const { lastId } = run(
      "INSERT INTO users (restaurant_id, email, name, password_hash, role) VALUES (?, ?, ?, ?, 'owner')",
      restaurantId, body.email, body.name, passwordHash,
    );
    audit(restaurantId, lastId, 'restaurant.register', 'restaurant', restaurantId, { slug: body.slug });
    return lastId;
  });
  createSession(res, userId);
  res.status(201).json(sessionUser(userId));
});

authRouter.post('/login', rateLimit('login', 20, 15 * 60_000), (req, res) => {
  const body = parse(loginSchema, req.body);
  const user = get<{ id: number; password_hash: string }>('SELECT id, password_hash FROM users WHERE email = ?', body.email);
  const ok = verifyPassword(body.password, user?.password_hash ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'bad_credentials', msg('Неверный email или пароль'));
  createSession(res, user.id);
  res.json(sessionUser(user.id));
});

authRouter.post('/logout', (req, res) => {
  destroySession(req, res);
  res.status(204).end();
});

authRouter.get('/me', requireAuth, (req, res) => {
  res.json(sessionUser(req.user!.id));
});

authRouter.get('/slug-available', rateLimit('slug', 120, 60_000), (req, res) => {
  const result = slugSchema.safeParse(req.query.slug);
  if (!result.success) {
    const issue = result.error.issues[0]?.message;
    res.json({ available: false, reason: issue ? translatePacked(requestLang(req), issue) : undefined });
    return;
  }
  const taken = RESERVED_SLUGS.has(result.data) || Boolean(get('SELECT 1 FROM restaurants WHERE slug = ?', result.data));
  res.json({ available: !taken, reason: taken ? translate(requestLang(req), msg('Этот адрес уже занят')) : undefined });
});
