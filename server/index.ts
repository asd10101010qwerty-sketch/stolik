import { msg } from '../shared/i18n/index.ts';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { errorHandler, HttpError } from './lib/http.ts';
import { loadSession, purgeExpiredSessions } from './lib/auth.ts';
import { requireCsrfHeader, securityHeaders } from './lib/security.ts';
import { expireStaleHolds } from './lib/bookings.ts';
import { authRouter } from './routes/auth.ts';
import { publicRouter } from './routes/public.ts';
import { adminRouter } from './routes/admin.ts';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  // За обратным прокси (nginx) нужен trust proxy, чтобы req.ip и протокол были верными
  if (process.env.TRUST_PROXY) app.set('trust proxy', process.env.TRUST_PROXY);

  app.use(securityHeaders);
  app.use('/api', express.json({ limit: '64kb' }), requireCsrfHeader, loadSession);
  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'not_found', msg('Не найдено'))));

  // В продакшене сервер сам раздаёт собранный клиент (npm run build → dist/)
  const dist = path.resolve('dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist, { index: false, maxAge: '7d', immutable: true }));
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(dist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.dirname, 'index.ts');

if (isMain) {
  const port = Number(process.env.PORT ?? 3001);
  createApp().listen(port, () => {
    console.log(`Stolik API: http://localhost:${port}`);
  });
  // Освобождаем столики, которые не оплатили вовремя, и чистим старые сессии
  setInterval(() => {
    try {
      expireStaleHolds();
      purgeExpiredSessions();
    } catch (err) {
      console.error('Maintenance task failed', err);
    }
  }, 60_000).unref();
}
