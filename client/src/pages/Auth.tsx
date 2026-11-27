import { type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { SessionUser } from '@shared/types.ts';
import { api, errorMessage, fieldErrors } from '../lib/api.ts';
import { useSession } from '../lib/session.tsx';
import { ButtonSpinner, Field, Logo, Spinner, ThemeToggle } from '../components/ui.tsx';
import { useDocumentTitle } from '../lib/useDocumentTitle.ts';
import { LanguageSwitcher, useI18n } from '../lib/i18n.tsx';
import { msg } from '@shared/i18n/index.ts';

function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="auth">
      <header className="auth__top">
        <Logo />
        <div className="row">
          <LanguageSwitcher compact />
          <ThemeToggle />
        </div>
      </header>
      <main className="auth__main">
        <div className="auth__card">
          <h1>{title}</h1>
          <p className="muted">{subtitle}</p>
          {children}
        </div>
        <p className="auth__footer small">{footer}</p>
      </main>
    </div>
  );
}

export function LoginPage() {
  const { t } = useI18n();
  const { user, checking, setUser } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ email: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useDocumentTitle(t('Вход — Stolik'));

  if (checking) return <div className="page-loading"><Spinner /></div>;
  if (user) return <Navigate to="/admin" replace />;

  const from = (location.state as { from?: string } | null)?.from ?? '/admin';

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!form.email || !form.password) {
      setError(t('Введите email и пароль'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setUser(await api.post<SessionUser>('/api/auth/login', form));
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <AuthLayout
      title={t('Вход')}
      subtitle={t('Панель управления рестораном')}
      footer={<>{t('Нет аккаунта?')} <Link to="/register">{t('Подключите ресторан')}</Link> — {t('первый месяц бесплатно.')}</>}
    >
      <form className="stack" onSubmit={submit} noValidate>
        <Field label="Email">
          <input className="input" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </Field>
        <Field label={t('Пароль')}>
          <input className="input" type="password" autoComplete="current-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </Field>
        {error && <div className="notice notice--danger" role="alert"><p>{error}</p></div>}
        <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
          {busy && <ButtonSpinner />} {t('Войти')}
        </button>
      </form>
    </AuthLayout>
  );
}

const CURRENCY_OPTIONS = [
  ['UZS', msg('Узбекский сум')],
  ['KZT', msg('Казахстанский тенге')],
  ['RUB', msg('Российский рубль')],
  ['USD', msg('Доллар США')],
  ['EUR', msg('Евро')],
] as const;

function guessCurrency(tz: string): string {
  if (tz === 'Asia/Tashkent' || tz === 'Asia/Samarkand') return 'UZS';
  if (tz.startsWith('Asia/Almaty') || tz.startsWith('Asia/Aqt') || tz === 'Asia/Qyzylorda' || tz === 'Asia/Oral') return 'KZT';
  if (tz.startsWith('Europe/Moscow') || tz === 'Europe/Samara' || tz.startsWith('Asia/Yekaterinburg') || tz === 'Asia/Novosibirsk') return 'RUB';
  return 'USD';
}

function slugify(name: string): string {
  // Транслитерация кириллицы (ключи — коды букв: а, б, в … я, ў, қ, ғ, ҳ)
  const map: Record<string, string> = {
    '\u0430': 'a', '\u0431': 'b', '\u0432': 'v', '\u0433': 'g', '\u0434': 'd', '\u0435': 'e', '\u0451': 'e', '\u0436': 'zh', '\u0437': 'z', '\u0438': 'i', '\u0439': 'y', '\u043a': 'k', '\u043b': 'l', '\u043c': 'm', '\u043d': 'n',
    '\u043e': 'o', '\u043f': 'p', '\u0440': 'r', '\u0441': 's', '\u0442': 't', '\u0443': 'u', '\u0444': 'f', '\u0445': 'h', '\u0446': 'ts', '\u0447': 'ch', '\u0448': 'sh', '\u0449': 'sch', '\u044a': '', '\u044b': 'y', '\u044c': '',
    '\u044d': 'e', '\u044e': 'yu', '\u044f': 'ya', '\u045e': 'o', '\u049b': 'q', '\u0493': 'g', '\u04b3': 'h',
  };
  return name
    .toLowerCase()
    .split('')
    .map((c) => map[c] ?? c)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
}

export function RegisterPage() {
  const { t } = useI18n();
  const { user, checking, setUser } = useSession();
  const navigate = useNavigate();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const [form, setForm] = useState({
    restaurantName: '', slug: '', name: '', email: '', password: '', timezone, currency: guessCurrency(timezone),
  });
  const [slugTouched, setSlugTouched] = useState(false);
  const [slugState, setSlugState] = useState<{ available: boolean; reason?: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useDocumentTitle(t('Регистрация ресторана — Stolik'));

  // Проверяем, свободен ли адрес страницы брони (с задержкой, чтобы не слать запрос на каждую букву)
  useEffect(() => {
    if (form.slug.length < 3) {
      setSlugState(null);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.get<{ available: boolean; reason?: string }>(`/api/auth/slug-available?slug=${encodeURIComponent(form.slug)}`, controller.signal)
        .then(setSlugState)
        .catch(() => setSlugState(null));
    }, 350);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [form.slug]);

  if (checking) return <div className="page-loading"><Spinner /></div>;
  if (user) return <Navigate to="/admin" replace />;

  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.restaurantName.trim()) e.restaurantName = t('Укажите название');
    if (form.slug.length < 3) e.slug = t('Минимум 3 символа');
    if (!form.name.trim()) e.name = t('Укажите имя');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = t('Некорректный email');
    if (form.password.length < 8) e.password = t('Минимум 8 символов');
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !validate()) return;
    setBusy(true);
    setError(null);
    try {
      setUser(await api.post<SessionUser>('/api/auth/register', form));
      navigate('/admin/tables', { replace: true, state: { welcome: true } });
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  const slugError = errors.slug ?? (slugState && !slugState.available ? slugState.reason : undefined);

  return (
    <AuthLayout
      title={t('Подключить ресторан')}
      subtitle={t('30 дней бесплатно. Карта при регистрации не нужна.')}
      footer={<>{t('Уже есть аккаунт?')} <Link to="/login">{t('Войти')}</Link></>}
    >
      <form className="stack" onSubmit={submit} noValidate>
        <Field label={t('Название ресторана')} error={errors.restaurantName}>
          <input className="input" value={form.restaurantName} maxLength={120} onChange={(e) => {
            set('restaurantName', e.target.value);
            if (!slugTouched) set('slug', slugify(e.target.value));
          }} />
        </Field>
        <Field label={t('Адрес страницы брони')} error={slugError} hint={slugState?.available ? t('Адрес свободен') : t('Латиница, цифры и дефис. Этот адрес будет в QR-коде.')}>
          <div className="input-group">
            <span className="input-group__addon">/r/</span>
            <input className="input" value={form.slug} maxLength={40} autoCapitalize="none" spellCheck={false}
              onChange={(e) => {
                setSlugTouched(true);
                set('slug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
              }} />
          </div>
        </Field>
        <div className="grid-2">
          <Field label={t('Ваше имя')} error={errors.name}>
            <input className="input" autoComplete="name" value={form.name} maxLength={100} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field label={t('Валюта')} error={errors.currency}>
            <select className="select" value={form.currency} onChange={(e) => set('currency', e.target.value)}>
              {CURRENCY_OPTIONS.map(([code, label]) => <option key={code} value={code}>{t(label)}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Email" error={errors.email}>
          <input className="input" type="email" autoComplete="email" value={form.email} maxLength={200} onChange={(e) => set('email', e.target.value)} />
        </Field>
        <Field label={t('Пароль')} error={errors.password} hint={t('Минимум 8 символов')}>
          <input className="input" type="password" autoComplete="new-password" value={form.password} maxLength={200} onChange={(e) => set('password', e.target.value)} />
        </Field>
        <p className="muted small">{t('Часовой пояс: {timezone}. Его можно изменить в настройках.', { timezone: form.timezone })}</p>
        {error && <div className="notice notice--danger" role="alert"><p>{error}</p></div>}
        <button type="submit" className="btn btn--primary btn--block" disabled={busy}>
          {busy && <ButtonSpinner />} {t('Создать аккаунт')}
        </button>
      </form>
    </AuthLayout>
  );
}
