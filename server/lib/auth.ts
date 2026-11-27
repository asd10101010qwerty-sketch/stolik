import { msg } from '../../shared/i18n/index.ts';
import type { NextFunction, Request, Response } from 'express';
import { get, run } from '../db.ts';
import type { Role } from '../../shared/types.ts';
import { HttpError } from './http.ts';
import { type RestaurantRow, isSubscriptionActive, restaurantById } from './restaurants.ts';
import { parseCookies, randomToken, sha256 } from './security.ts';

export const SESSION_COOKIE = 'stolik_sid';
const SESSION_DAYS = 14;

export interface AuthUser {
  id: number;
  restaurantId: number;
  name: string;
  email: string;
  role: Role;
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
    restaurant?: RestaurantRow;
  }
}

export function createSession(res: Response, userId: number): void {
  const token = randomToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  run('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', sha256(token), userId, expires.toISOString());
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    expires,
    path: '/',
  });
}

export function destroySession(req: Request, res: Response): void {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) run('DELETE FROM sessions WHERE token_hash = ?', sha256(token));
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Загружает пользователя из сессии, если она есть. Не отклоняет запрос. */
export function loadSession(req: Request, _res: Response, next: NextFunction): void {
  const token = parseCookies(req.headers.cookie)[SESSION_COOKIE];
  if (token) {
    const row = get<{ id: number; restaurant_id: number; name: string; email: string; role: Role }>(
      `SELECT u.id, u.restaurant_id, u.name, u.email, u.role FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`,
      sha256(token), new Date().toISOString(),
    );
    if (row) {
      req.user = { id: row.id, restaurantId: row.restaurant_id, name: row.name, email: row.email, role: row.role };
    }
  }
  next();
}

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  if (!req.user) return next(new HttpError(401, 'unauthorized', msg('Войдите в аккаунт')));
  req.restaurant = restaurantById(req.user.restaurantId);
  next();
}

/** После окончания пробного месяца без оплаты админ-панель закрывается (кроме раздела подписки). */
export function requireActiveSubscription(req: Request, _res: Response, next: NextFunction): void {
  if (!req.restaurant || !isSubscriptionActive(req.restaurant)) {
    return next(new HttpError(402, 'subscription_expired', msg('Пробный период закончился. Продлите подписку, чтобы продолжить.')));
  }
  next();
}

export function requireOwner(req: Request, _res: Response, next: NextFunction): void {
  if (req.user?.role !== 'owner') return next(new HttpError(403, 'forbidden', msg('Недостаточно прав')));
  next();
}

export function purgeExpiredSessions(): void {
  run('DELETE FROM sessions WHERE expires_at <= ?', new Date().toISOString());
}
