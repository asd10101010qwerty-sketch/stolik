import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { type Lang, type Vars, isLang, msg, msgv, pickLang, translate, translatePacked } from '../../shared/i18n/index.ts';

/**
 * Ошибка API. message и значения fields — исходные русские строки (msg/msgv),
 * они переводятся на язык запроса в errorHandler.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;
  readonly vars?: Vars;

  constructor(status: number, code: string, message: string, fields?: Record<string, string>, vars?: Vars) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
    this.vars = vars;
  }
}

export const notFound = (what = msg('Не найдено')) => new HttpError(404, 'not_found', what);

/** Язык запроса: заголовок X-Lang от клиента, иначе Accept-Language. */
export function requestLang(req: Request): Lang {
  const explicit = req.get('x-lang');
  if (isLang(explicit)) return explicit;
  return pickLang((req.get('accept-language') ?? '').split(','));
}

/** Разбирает тело/параметры по схеме; ошибки превращает в 400 с полями для формы. */
export function parse<S extends z.ZodType>(schema: S, data: unknown): z.infer<S> {
  const result = schema.safeParse(data);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_';
    if (!fields[key]) fields[key] = issue.message;
  }
  throw new HttpError(400, 'validation', msg('Проверьте заполнение полей'), fields);
}

export function idParam(req: Request, name = 'id'): number {
  const id = Number(String(req.params[name]));
  if (!Number.isInteger(id) || id <= 0) throw notFound();
  return id;
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  const lang = requestLang(req);
  if (err instanceof HttpError) {
    const fields = err.fields
      ? Object.fromEntries(Object.entries(err.fields).map(([k, v]) => [k, translatePacked(lang, v)]))
      : undefined;
    res.status(err.status).json({ error: { code: err.code, message: translate(lang, err.message, err.vars), fields } });
    return;
  }
  // Ошибки разбора JSON от express.json()
  if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'bad_json', message: translate(lang, msg('Некорректный запрос')) } });
    return;
  }
  if (typeof err === 'object' && err !== null && 'type' in err && err.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'too_large', message: translate(lang, msg('Слишком большой запрос')) } });
    return;
  }
  console.error(err);
  res.status(500).json({ error: { code: 'internal', message: translate(lang, msg('Внутренняя ошибка сервера. Попробуйте ещё раз.')) } });
}

// Общие схемы полей. Сообщения без названия поля: ошибка показывается прямо под полем.
export const text = (max: number) =>
  z.string({ error: msg('Обязательное поле') }).trim().max(max, msgv('Не длиннее {max} символов', { max }));

export const requiredText = (max: number) => text(max).min(1, msg('Обязательное поле'));

export const timeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, msg('Время в формате ЧЧ:ММ'));

export const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, msg('Дата в формате ГГГГ-ММ-ДД'))
  .refine((d) => !Number.isNaN(Date.parse(`${d}T00:00:00Z`)), msg('Некорректная дата'));

export const phoneString = z
  .string({ error: msg('Обязательное поле') })
  .trim()
  .transform((s) => s.replace(/[\s()-]/g, ''))
  .pipe(z.string().regex(/^\+?\d{7,15}$/, msg('Телефон: от 7 до 15 цифр, можно с +')));

export const optionalEmail = z
  .string()
  .trim()
  .max(200)
  .refine((s) => s === '' || z.email().safeParse(s).success, msg('Некорректный email'))
  .default('');

export const moneyMinor = z.number().int(msg('Сумма должна быть целой')).min(0, msg('Сумма не может быть отрицательной')).max(1e13);
