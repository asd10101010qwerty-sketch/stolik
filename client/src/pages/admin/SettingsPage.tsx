import { type FormEvent, useEffect, useState } from 'react';
import { History } from 'lucide-react';
import type { RestaurantSettings } from '@shared/types.ts';
import { msg } from '@shared/i18n/index.ts';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import { useAsync } from '../../lib/useAsync.ts';
import { useSession } from '../../lib/session.tsx';
import { formatTimestamp, moneyInputValue, parseMoneyInput, weekdayShortByIndex } from '../../lib/format.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { ButtonSpinner, Empty, ErrorNotice, Field, Spinner } from '../../components/ui.tsx';
import { useToast } from '../../components/Toast.tsx';
import { PageHead } from './AdminLayout.tsx';
import { useDocumentTitle } from '../../lib/useDocumentTitle.ts';

const TIMEZONES = [
  'Asia/Tashkent', 'Asia/Samarkand', 'Asia/Almaty', 'Asia/Bishkek', 'Asia/Dushanbe', 'Asia/Ashgabat', 'Asia/Baku', 'Asia/Tbilisi',
  'Asia/Yerevan', 'Europe/Moscow', 'Europe/Samara', 'Asia/Yekaterinburg', 'Asia/Novosibirsk', 'Europe/Minsk', 'Europe/Kyiv',
  'Europe/Istanbul', 'Asia/Dubai', 'Europe/Berlin', 'Europe/London', 'America/New_York', 'UTC',
];

const AUDIT_LABELS: Record<string, string> = {
  'restaurant.register': msg('Ресторан зарегистрирован'),
  'restaurant.update': msg('Изменены настройки'),
  'table.create': msg('Добавлен столик'),
  'table.update': msg('Изменён столик'),
  'table.delete': msg('Удалён столик'),
  'dish.update': msg('Изменено блюдо'),
  'dish.delete': msg('Удалено блюдо'),
  'category.delete': msg('Удалён раздел меню'),
  'booking.create': msg('Создана бронь в панели'),
  'booking.status': msg('Изменён статус брони'),
};

interface AuditRow {
  id: number;
  action: string;
  details: Record<string, unknown>;
  created_at: string;
  user_name: string | null;
}

export function SettingsPage() {
  const { t } = useI18n();
  useDocumentTitle(t('Настройки — Stolik'));
  const { user, refresh } = useSession();
  const isOwner = user!.role === 'owner';
  const toast = useToast();
  const settings = useAsync((signal) => api.get<RestaurantSettings>('/api/admin/restaurant', signal), []);
  const auditLog = useAsync((signal) => (isOwner ? api.get<AuditRow[]>('/api/admin/audit', signal) : Promise.resolve([])), [isOwner]);
  const [form, setForm] = useState<(RestaurantSettings & { depositText: string }) | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (settings.data) setForm({ ...settings.data, depositText: moneyInputValue(settings.data.depositPerGuest) });
  }, [settings.data]);

  if (settings.loading && !form) return <Spinner />;
  if (settings.error) return <ErrorNotice error={settings.error} onRetry={settings.reload} />;
  if (!form) return null;

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm({ ...form, [key]: value });
  const int = (v: string) => Math.floor(Number(v) || 0);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const deposit = parseMoneyInput(form.depositText);
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = t('Укажите название');
    if (deposit === null) errs.depositPerGuest = t('Введите сумму числом');
    if (form.closeTime <= form.openTime) errs.closeTime = t('Закрытие должно быть позже открытия');
    setErrors(errs);
    if (Object.keys(errs).length || deposit === null) return;
    setBusy(true);
    const { depositText: _d, maxGuests: _m, slug: _s, ...body } = form;
    try {
      const saved = await api.put<RestaurantSettings>('/api/admin/restaurant', { ...body, depositPerGuest: deposit });
      settings.setData(() => saved);
      toast.success(t('Настройки сохранены'));
      auditLog.reload();
      await refresh();
    } catch (err) {
      setErrors(fieldErrors(err));
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-lg">
      <PageHead title={t('Настройки')} description={t('Это видят гости на странице брони.')} />
      <form className="stack-lg" onSubmit={submit} noValidate>
        <fieldset className="panel stack" disabled={!isOwner}>
          <legend className="panel__title">{t('Ресторан')}</legend>
          <Field label={t('Название')} error={errors.name}>
            <input className="input" value={form.name} maxLength={120} onChange={(e) => set('name', e.target.value)} />
          </Field>
          <Field label={t('Описание')} hint={t('Пара слов о кухне и атмосфере')} error={errors.description}>
            <textarea className="textarea" value={form.description} maxLength={600} onChange={(e) => set('description', e.target.value)} />
          </Field>
          <div className="grid-2">
            <Field label={t('Адрес')} error={errors.address}>
              <input className="input" value={form.address} maxLength={200} onChange={(e) => set('address', e.target.value)} />
            </Field>
            <Field label={t('Телефон')} error={errors.phone}>
              <input className="input" type="tel" value={form.phone} maxLength={40} onChange={(e) => set('phone', e.target.value)} />
            </Field>
          </div>
          <div className="grid-2">
            <Field label={t('Валюта')} error={errors.currency}>
              <select className="select" value={form.currency} onChange={(e) => set('currency', e.target.value)}>
                {['UZS', 'KZT', 'RUB', 'USD', 'EUR'].map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
            <Field label={t('Часовой пояс')} error={errors.timezone}>
              <select className="select" value={form.timezone} onChange={(e) => set('timezone', e.target.value)}>
                {[...new Set([form.timezone, ...TIMEZONES])].map((tz) => <option key={tz}>{tz}</option>)}
              </select>
            </Field>
          </div>
        </fieldset>

        <fieldset className="panel stack" disabled={!isOwner}>
          <legend className="panel__title">{t('Часы работы')}</legend>
          <div className="grid-2">
            <Field label={t('Открытие')} error={errors.openTime}>
              <input className="input" type="time" value={form.openTime} onChange={(e) => set('openTime', e.target.value)} />
            </Field>
            <Field label={t('Закрытие')} error={errors.closeTime}>
              <input className="input" type="time" value={form.closeTime} onChange={(e) => set('closeTime', e.target.value)} />
            </Field>
          </div>
          <div className="field">
            <span className="field__label" id="days-off">{t('Выходные дни')}</span>
            <div className="weekday-picker" role="group" aria-labelledby="days-off">
              {[0, 1, 2, 3, 4, 5, 6].map((i) => {
                const closed = form.closedWeekdays.includes(i);
                const label = weekdayShortByIndex(i);
                return (
                  <button key={i} type="button" aria-pressed={closed} onClick={() => set('closedWeekdays', closed ? form.closedWeekdays.filter((d) => d !== i) : [...form.closedWeekdays, i])}>
                    {label}
                  </button>
                );
              })}
            </div>
            {errors.closedWeekdays && <span className="field__error">{errors.closedWeekdays}</span>}
          </div>
        </fieldset>

        <fieldset className="panel stack" disabled={!isOwner}>
          <legend className="panel__title">{t('Правила брони')}</legend>
          <label className="check">
            <input type="checkbox" checked={form.acceptingBookings} onChange={(e) => set('acceptingBookings', e.target.checked)} />
            {t('Принимать онлайн-брони')}
          </label>
          <div className="grid-2">
            <Field label={t('Длительность брони, минут')} hint={t('Сколько столик занят за гостем')} error={errors.bookingMinutes}>
              <input className="input" type="number" min={30} max={480} step={15} value={form.bookingMinutes} onChange={(e) => set('bookingMinutes', int(e.target.value))} />
            </Field>
            <Field label={t('Шаг времени')} error={errors.slotMinutes}>
              <select className="select" value={form.slotMinutes} onChange={(e) => set('slotMinutes', Number(e.target.value))}>
                <option value={15}>{t('Каждые 15 минут')}</option>
                <option value={30}>{t('Каждые 30 минут')}</option>
                <option value={60}>{t('Каждый час')}</option>
              </select>
            </Field>
            <Field label={t('Депозит с гостя, {currency}', { currency: form.currency })} hint={t('0 — без депозита. Оплачивается картой вместе с предзаказом')} error={errors.depositPerGuest}>
              <input className="input num" inputMode="decimal" value={form.depositText} onChange={(e) => set('depositText', e.target.value)} />
            </Field>
            <Field label={t('Бронь не позже чем за, минут')} error={errors.minLeadMinutes}>
              <input className="input" type="number" min={0} max={1440} step={15} value={form.minLeadMinutes} onChange={(e) => set('minLeadMinutes', int(e.target.value))} />
            </Field>
            <Field label={t('Открыть бронь на, дней вперёд')} error={errors.bookingWindowDays}>
              <input className="input" type="number" min={1} max={180} value={form.bookingWindowDays} onChange={(e) => set('bookingWindowDays', int(e.target.value))} />
            </Field>
          </div>
        </fieldset>

        {isOwner ? (
          <div className="sticky-save">
            <button type="submit" className="btn btn--primary" disabled={busy}>{busy && <ButtonSpinner />}{t('Сохранить настройки')}</button>
          </div>
        ) : <p className="muted small">{t('Изменять настройки может только владелец.')}</p>}
      </form>

      {isOwner && (
        <section className="panel stack">
          <h2 className="panel__title">{t('Журнал действий')}</h2>
          {auditLog.error ? <ErrorNotice error={auditLog.error} onRetry={auditLog.reload} /> : auditLog.loading ? <Spinner /> : (auditLog.data ?? []).length === 0 ? (
            <Empty icon={<History aria-hidden="true" />} title={t('Записей пока нет')} />
          ) : (
            <ul className="audit-list">
              {auditLog.data!.map((a) => (
                <li key={a.id}>
                  <span className="muted small num">{formatTimestamp(a.created_at)}</span>
                  <span>{AUDIT_LABELS[a.action] ? t(AUDIT_LABELS[a.action]!) : a.action}{typeof a.details.code === 'string' ? ` ${a.details.code}` : ''}{typeof a.details.label === 'string' ? ` ${a.details.label}` : ''}</span>
                  <span className="muted small">{a.user_name ?? '—'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
