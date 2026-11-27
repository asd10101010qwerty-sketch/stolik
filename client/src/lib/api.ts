import type { ApiErrorBody } from '@shared/types.ts';
import { DEFAULT_LANG, type Lang, msg, translate } from '@shared/i18n/index.ts';

let apiLang: Lang = DEFAULT_LANG;
/** Язык, на котором сервер вернёт сообщения об ошибках (заголовок X-Lang). */
export function setApiLang(lang: Lang): void {
  apiLang = lang;
}
const tr = (source: string) => translate(apiLang, source);

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const TIMEOUT_MS = 15_000;

/** Сообщение, когда пробный период закончился: слушает админ-панель. */
export const SUBSCRIPTION_EXPIRED_EVENT = 'stolik:subscription-expired';
export const UNAUTHORIZED_EVENT = 'stolik:unauthorized';

export async function request<T>(method: Method, url: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException('timeout', 'TimeoutError')), TIMEOUT_MS);
  signal?.addEventListener('abort', () => controller.abort(signal.reason), { once: true });

  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        // Без этого заголовка сервер отклоняет изменяющие запросы (защита от CSRF)
        'X-Stolik': '1',
        'X-Lang': apiLang,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (signal?.aborted) throw err;
    const timeout = err instanceof DOMException && (err.name === 'TimeoutError' || controller.signal.reason?.name === 'TimeoutError');
    throw new ApiError(0, timeout ? 'timeout' : 'network', timeout
      ? tr(msg('Сервер долго не отвечает. Проверьте интернет и попробуйте ещё раз.'))
      : tr(msg('Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.')));
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiError(res.status, 'bad_response', tr(msg('Сервер вернул неожиданный ответ')));
  }
  if (!res.ok) {
    const e = (data as ApiErrorBody | null)?.error;
    if (res.status === 402 && e?.code === 'subscription_expired') window.dispatchEvent(new Event(SUBSCRIPTION_EXPIRED_EVENT));
    if (res.status === 401 && url.startsWith('/api/admin')) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    throw new ApiError(res.status, e?.code ?? 'error', e?.message ?? tr(msg('Что-то пошло не так')), e?.fields ?? {});
  }
  return data as T;
}

export const api = {
  get: <T>(url: string, signal?: AbortSignal) => request<T>('GET', url, undefined, signal),
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T>(url: string, body: unknown) => request<T>('PUT', url, body),
  patch: <T>(url: string, body: unknown) => request<T>('PATCH', url, body),
  del: <T = void>(url: string, body?: unknown) => request<T>('DELETE', url, body),
};

export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) return err.message;
  return tr(msg('Что-то пошло не так. Попробуйте ещё раз.'));
}

export function fieldErrors(err: unknown): Record<string, string> {
  return err instanceof ApiError ? err.fields : {};
}
