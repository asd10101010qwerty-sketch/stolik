import { msg } from '../../shared/i18n/index.ts';
import type { NextFunction, Request, Response } from 'express';
import { HttpError } from './http.ts';

interface Bucket {
  count: number;
  resetAt: number;
}

/**
 * Простой лимит запросов в памяти процесса. Подходит для одного сервера;
 * при нескольких экземплярах нужен общий стор (например, Redis).
 */
export function rateLimit(name: string, limit: number, windowMs: number) {
  const buckets = new Map<string, Bucket>();
  setInterval(() => {
    const now = Date.now();
    for (const [key, b] of buckets) if (b.resetAt <= now) buckets.delete(key);
  }, windowMs).unref();

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${name}:${req.ip}`;
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + windowMs };
      buckets.set(key, bucket);
    }
    bucket.count++;
    if (bucket.count > limit) {
      res.setHeader('Retry-After', Math.ceil((bucket.resetAt - now) / 1000));
      return next(new HttpError(429, 'rate_limited', msg('Слишком много попыток. Подождите немного и повторите.')));
    }
    next();
  };
}
