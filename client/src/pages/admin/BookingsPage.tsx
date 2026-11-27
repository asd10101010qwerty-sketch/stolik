import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Search } from 'lucide-react';
import type { AdminBooking, Availability, BookingStatus, DiningTable, Paginated, RestaurantSettings } from '@shared/types.ts';
import { ADMIN_STATUS_TRANSITIONS, BOOKING_STATUS_LABELS } from '@shared/types.ts';
import { addDays, nowInTimeZone } from '@shared/time.ts';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import { useAsync } from '../../lib/useAsync.ts';
import { formatDate, formatDateLong, formatMoney, formatTimestamp } from '../../lib/format.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { msg } from '@shared/i18n/index.ts';
import { ButtonSpinner, Empty, ErrorNotice, Field, Spinner, StatusBadge, Stepper } from '../../components/ui.tsx';
import { ConfirmDialog, Dialog } from '../../components/Dialog.tsx';
import { useToast } from '../../components/Toast.tsx';
import { PageHead } from './AdminLayout.tsx';
import { useDocumentTitle } from '../../lib/useDocumentTitle.ts';

type Range = 'today' | 'tomorrow' | 'week' | 'upcoming' | 'past' | 'all';
const RANGES: { key: Range; label: string }[] = [
  { key: 'today', label: msg('Сегодня') },
  { key: 'tomorrow', label: msg('Завтра') },
  { key: 'week', label: msg('7 дней') },
  { key: 'upcoming', label: msg('Предстоящие') },
  { key: 'past', label: msg('Прошедшие') },
  { key: 'all', label: msg('Все') },
];

const STATUSES = Object.keys(BOOKING_STATUS_LABELS) as BookingStatus[];

function rangeDates(range: Range, today: string): { from?: string; to?: string } {
  switch (range) {
    case 'today': return { from: today, to: today };
    case 'tomorrow': return { from: addDays(today, 1), to: addDays(today, 1) };
    case 'week': return { from: today, to: addDays(today, 6) };
    case 'upcoming': return { from: today };
    case 'past': return { to: addDays(today, -1) };
    case 'all': return {};
  }
}

const ACTION_LABELS: Partial<Record<BookingStatus, string>> = {
  completed: msg('Гость пришёл'),
  no_show: msg('Не пришёл'),
  cancelled: msg('Отменить бронь'),
};

export function BookingsPage() {
  const { t } = useI18n();
  useDocumentTitle(t('Брони — Stolik'));
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const settings = useAsync((signal) => api.get<RestaurantSettings>('/api/admin/restaurant', signal), []);
  const today = settings.data ? nowInTimeZone(settings.data.timezone).date : null;

  const [range, setRange] = useState<Range>('upcoming');
  const [status, setStatus] = useState<BookingStatus | ''>('');
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [sort, setSort] = useState<'date_asc' | 'date_desc' | 'created_desc'>('date_asc');
  const [page, setPage] = useState(1);
  const pageSize = 20;

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [query]);
  // Любая смена фильтра возвращает на первую страницу
  useEffect(() => setPage(1), [range, status, debouncedQuery, sort]);

  const listUrl = useMemo(() => {
    if (!today) return null;
    const { from, to } = rangeDates(range, today);
    const q = new URLSearchParams({ sort, page: String(page), pageSize: String(pageSize) });
    if (from) q.set('from', from);
    if (to) q.set('to', to);
    if (status) q.set('status', status);
    if (debouncedQuery) q.set('q', debouncedQuery);
    return `/api/admin/bookings?${q}`;
  }, [today, range, status, debouncedQuery, sort, page]);

  const list = useAsync(
    (signal) => (listUrl ? api.get<Paginated<AdminBooking>>(listUrl, signal) : Promise.resolve(null)),
    [listUrl],
  );

  const openId = Number(params.get('open')) || null;
  const creating = params.get('new') === '1';
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const totalPages = list.data ? Math.max(1, Math.ceil(list.data.total / pageSize)) : 1;

  return (
    <div className="stack-lg">
      <PageHead title={t('Брони')}>
        <button type="button" className="btn btn--primary" onClick={() => setParam('new', '1')}>
          <Plus aria-hidden="true" /> {t('Новая бронь')}
        </button>
      </PageHead>

      <div className="filters">
        <div className="segmented filters__range" role="group" aria-label={t('Период')}>
          {RANGES.map((r) => (
            <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => setRange(r.key)}>{t(r.label)}</button>
          ))}
        </div>
        <div className="filters__row">
          <label className="search">
            <Search aria-hidden="true" />
            <span className="visually-hidden">{t('Поиск по имени, телефону или коду')}</span>
            <input className="input" type="search" placeholder={t('Имя, телефон или код')} value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <label className="visually-hidden" htmlFor="status-filter">{t('Статус')}</label>
          <select id="status-filter" className="select" value={status} onChange={(e) => setStatus(e.target.value as BookingStatus | '')}>
            <option value="">{t('Все статусы')}</option>
            {STATUSES.map((s) => <option key={s} value={s}>{t(BOOKING_STATUS_LABELS[s])}</option>)}
          </select>
          <label className="visually-hidden" htmlFor="sort">{t('Сортировка')}</label>
          <select id="sort" className="select" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
            <option value="date_asc">{t('Сначала ближайшие')}</option>
            <option value="date_desc">{t('Сначала поздние')}</option>
            <option value="created_desc">{t('Сначала новые заявки')}</option>
          </select>
        </div>
      </div>

      {(list.error ?? settings.error) != null && <ErrorNotice error={list.error ?? settings.error} onRetry={() => { settings.reload(); list.reload(); }} />}

      {list.loading && !list.data ? <Spinner /> : list.data && (
        list.data.items.length === 0 ? (
          <Empty icon={<CalendarDays aria-hidden="true" />} title={t('Броней не найдено')}>
            {debouncedQuery || status ? t('Попробуйте изменить фильтры или поиск.') : t('В выбранном периоде броней нет.')}
          </Empty>
        ) : (
          <div className={`stack ${list.loading ? 'is-refreshing' : ''}`}>
            <div className="table-wrap">
              <table className="data-table bookings-table">
                <thead>
                  <tr>
                    <th>{t('Когда')}</th><th>{t('Гость')}</th><th>{t('Гостей')}</th><th>{t('Столик')}</th><th className="right">{t('Сумма')}</th><th>{t('Статус')}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.items.map((b) => (
                    <tr key={b.id} className="is-clickable" onClick={() => setParam('open', String(b.id))}>
                      <td data-label={t('Когда')}>
                        <button type="button" className="link-button" onClick={(e) => { e.stopPropagation(); setParam('open', String(b.id)); }}>
                          <span className="num">{formatDate(b.date)}, {b.startTime}</span>
                        </button>
                      </td>
                      <td data-label={t('Гость')}>
                        <div>{b.customerName}</div>
                        <div className="muted small num">{b.customerPhone}</div>
                      </td>
                      <td data-label={t('Гостей')} className="num">{b.guests}</td>
                      <td data-label={t('Столик')}>{b.tableLabel}</td>
                      <td data-label={t('Сумма')} className="right num">{b.total > 0 ? formatMoney(b.total, settings.data!.currency) : '—'}</td>
                      <td data-label={t('Статус')}><StatusBadge status={b.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="pagination">
              <span>{t('Найдено: {n}', { n: list.data.total })}</span>
              <div className="pagination__controls">
                <button type="button" className="btn btn--sm btn--icon" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label={t('Предыдущая страница')}>
                  <ChevronLeft aria-hidden="true" />
                </button>
                <span className="num">{page} / {totalPages}</span>
                <button type="button" className="btn btn--sm btn--icon" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} aria-label={t('Следующая страница')}>
                  <ChevronRight aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )
      )}

      {openId && settings.data && (
        <BookingDetails
          id={openId}
          currency={settings.data.currency}
          onClose={() => setParam('open', null)}
          onChanged={() => list.reload()}
        />
      )}
      {creating && settings.data && today && (
        <NewBookingDialog
          settings={settings.data}
          today={today}
          onClose={() => setParam('new', null)}
          onCreated={(b) => {
            toast.success(t('Бронь {code} создана', { code: b.code }));
            const next = new URLSearchParams(params);
            next.delete('new');
            next.set('open', String(b.id));
            setParams(next, { replace: true });
            list.reload();
          }}
        />
      )}
    </div>
  );
}

function BookingDetails({ id, currency, onClose, onChanged }: { id: number; currency: string; onClose: () => void; onChanged: () => void }) {
  const toast = useToast();
  const { t, tn } = useI18n();
  const booking = useAsync((signal) => api.get<AdminBooking>(`/api/admin/bookings/${id}`, signal), [id]);
  const [pending, setPending] = useState<BookingStatus | null>(null);
  const [busy, setBusy] = useState<BookingStatus | null>(null);
  const b = booking.data;

  const apply = async (next: BookingStatus) => {
    setBusy(next);
    try {
      const updated = await api.patch<AdminBooking>(`/api/admin/bookings/${id}/status`, { status: next });
      booking.setData(() => updated);
      toast.success(t('Статус: {status}', { status: t(BOOKING_STATUS_LABELS[next]).toLowerCase() }));
      onChanged();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(null);
      setPending(null);
    }
  };

  const actions = b ? ADMIN_STATUS_TRANSITIONS[b.status] : [];
  const paid = b?.payments.find((p) => p.status === 'succeeded');

  return (
    <>
      <Dialog
        open
        wide
        title={b ? t('Бронь {code}', { code: b.code }) : t('Бронь')}
        onClose={onClose}
        footer={actions.length > 0 && b ? (
          <>
            {actions.map((a) => (
              <button
                key={a}
                type="button"
                className={`btn ${a === 'cancelled' ? 'btn--danger' : a === 'completed' ? 'btn--primary' : ''}`}
                disabled={busy !== null}
                onClick={() => (a === 'completed' ? apply(a) : setPending(a))}
              >
                {busy === a && <ButtonSpinner />}
                {ACTION_LABELS[a] ? t(ACTION_LABELS[a]) : a}
              </button>
            ))}
          </>
        ) : undefined}
      >
        {booking.loading && !b && <Spinner />}
        {booking.error != null && <ErrorNotice error={booking.error} onRetry={booking.reload} />}
        {b && (
          <div className="stack">
            <div className="row"><StatusBadge status={b.status} />{b.source === 'admin' && <span className="badge">{t('Создана в панели')}</span>}</div>
            <dl className="kv">
              <dt>{t('Когда')}</dt><dd>{formatDateLong(b.date)}, <span className="num">{b.startTime}–{b.endTime}</span></dd>
              <dt>{t('Гостей')}</dt><dd>{tn('guests', b.guests)}</dd>
              <dt>{t('Столик')}</dt><dd>{b.tableLabel}{b.tableId === null && <span className="muted"> {t('(удалён)')}</span>}</dd>
              <dt>{t('Гость')}</dt><dd>{b.customerName}</dd>
              <dt>{t('Телефон')}</dt><dd><a href={`tel:${b.customerPhone}`} className="num">{b.customerPhone}</a></dd>
              {b.customerEmail && (<><dt>Email</dt><dd>{b.customerEmail}</dd></>)}
              {b.comment && (<><dt>{t('Пожелания')}</dt><dd>{b.comment}</dd></>)}
              <dt>{t('Создана')}</dt><dd>{formatTimestamp(b.createdAt)}</dd>
              {b.status === 'pending_payment' && b.holdExpiresAt && (<><dt>{t('Ждём оплату до')}</dt><dd>{formatTimestamp(b.holdExpiresAt)}</dd></>)}
            </dl>

            {(b.items.length > 0 || b.depositTotal > 0) && (
              <div className="table-wrap">
                <table className="data-table">
                  <thead><tr><th>{t('Предзаказ')}</th><th className="right">{t('Кол-во')}</th><th className="right">{t('Сумма')}</th></tr></thead>
                  <tbody>
                    {b.items.map((it, i) => (
                      <tr key={`${it.name}-${i}`}><td>{it.name}</td><td className="right num">{it.qty}</td><td className="right num">{formatMoney(it.price * it.qty, currency)}</td></tr>
                    ))}
                    {b.depositTotal > 0 && <tr><td>{t('Депозит за столик')}</td><td className="right num">{b.guests}</td><td className="right num">{formatMoney(b.depositTotal, currency)}</td></tr>}
                    <tr><td><strong>{t('Итого')}</strong></td><td /><td className="right num"><strong>{formatMoney(b.total, currency)}</strong></td></tr>
                  </tbody>
                </table>
              </div>
            )}

            {b.payments.length > 0 && (
              <div className="stack">
                <p className="section-title">{t('Платежи')}</p>
                <ul className="payment-list">
                  {b.payments.map((p) => (
                    <li key={p.id}>
                      <span className={`badge badge--${p.status === 'succeeded' ? 'success' : 'danger'}`}>{p.status === 'succeeded' ? t('Оплачено') : t('Отказ')}</span>
                      <span className="num">{formatMoney(p.amount, currency)}</span>
                      <span className="muted small">{!p.cardBrand || p.cardBrand === 'Card' ? t('Карта') : p.cardBrand} •••• {p.cardLast4}{p.provider === 'test' ? ` · ${t('тестовый режим')}` : ''}</span>
                      {p.failureReason && <span className="muted small">{t(p.failureReason)}</span>}
                      <span className="muted small">{formatTimestamp(p.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={pending === 'cancelled' || pending === 'no_show'}
        title={pending === 'cancelled' ? t('Отменить бронь?') : t('Отметить неявку?')}
        message={
          pending === 'cancelled'
            ? (paid ? t('Столик освободится. Гость оплатил бронь картой — возврат денег пока нужно сделать вручную.') : t('Столик освободится для других гостей.'))
            : t('Бронь будет отмечена как «Гость не пришёл».')
        }
        confirmLabel={pending === 'cancelled' ? t('Отменить бронь') : t('Отметить неявку')}
        danger
        onConfirm={() => (pending ? apply(pending) : undefined)}
        onClose={() => setPending(null)}
      />
    </>
  );
}

function NewBookingDialog({ settings, today, onClose, onCreated }: {
  settings: RestaurantSettings;
  today: string;
  onClose: () => void;
  onCreated: (b: AdminBooking) => void;
}) {
  const { t } = useI18n();
  const [date, setDate] = useState(today);
  const [guests, setGuests] = useState(2);
  const [time, setTime] = useState('');
  const [tableId, setTableId] = useState<number | ''>('');
  const [form, setForm] = useState({ name: '', phone: '', comment: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const tables = useAsync((signal) => api.get<DiningTable[]>('/api/admin/tables', signal), []);
  const avail = useAsync(
    (signal) => api.get<Availability>(`/api/admin/availability?date=${date}&guests=${guests}`, signal),
    [date, guests],
  );
  const slot = avail.data?.slots.find((s) => s.time === time);
  const freeTables = (tables.data ?? []).filter((tbl) => slot?.freeTableIds.includes(tbl.id));

  useEffect(() => {
    if (time && avail.data && !avail.data.slots.some((s) => s.time === time && s.freeTableIds.length > 0)) setTime('');
  }, [avail.data, time]);
  useEffect(() => {
    if (tableId !== '' && !slot?.freeTableIds.includes(tableId)) setTableId('');
  }, [slot, tableId]);

  const submit = async (_e: FormEvent) => {
    const e: Record<string, string> = {};
    if (!time) e.time = t('Выберите время');
    if (tableId === '') e.tableId = t('Выберите столик');
    if (!form.name.trim()) e.customerName = t('Укажите имя');
    if (!/^\+?\d{7,15}$/.test(form.phone.replace(/[\s()-]/g, ''))) e.customerPhone = t('От 7 до 15 цифр');
    setErrors(e);
    if (Object.keys(e).length || busy) return;
    setBusy(true);
    setError(null);
    try {
      const b = await api.post<AdminBooking>('/api/admin/bookings', {
        date, time, guests, tableId, customerName: form.name, customerPhone: form.phone, comment: form.comment, items: [],
      });
      onCreated(b);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      avail.reload();
      setBusy(false);
    }
  };

  const maxGuests = Math.max(1, settings.maxGuests);

  return (
    <Dialog
      open
      wide
      title={t('Новая бронь')}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>{t('Отмена')}</button>
          <button type="submit" className="btn btn--primary" disabled={busy}>{busy && <ButtonSpinner />}{t('Создать бронь')}</button>
        </>
      }
    >
      <p className="muted small">{t('Для брони по телефону. Она подтверждается сразу, без онлайн-оплаты.')}</p>
      <div className="grid-2">
        <Field label={t('Дата')} error={errors.date}>
          <input className="input" type="date" value={date} min={addDays(today, -1)} onChange={(e) => e.target.value && setDate(e.target.value)} />
        </Field>
        <div className="field">
          <span className="field__label">{t('Гостей')}</span>
          <Stepper value={guests} min={1} max={maxGuests} onChange={setGuests} label={t('Количество гостей')} />
        </div>
      </div>
      <div className="grid-2">
        <Field label={t('Время')} error={errors.time} hint={avail.data?.closed ? t('В этот день ресторан закрыт') : undefined}>
          <select className="select" value={time} onChange={(e) => setTime(e.target.value)} disabled={avail.loading}>
            <option value="">{avail.loading ? t('Загрузка…') : t('Выберите время')}</option>
            {avail.data?.slots.map((s) => (
              <option key={s.time} value={s.time} disabled={s.freeTableIds.length === 0}>
                {s.time} — {s.freeTableIds.length === 0 ? t('занято') : t('свободно {n}', { n: s.freeTableIds.length })}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Столик')} error={errors.tableId}>
          <select className="select" value={tableId} disabled={!slot} onChange={(e) => setTableId(e.target.value ? Number(e.target.value) : '')}>
            <option value="">{slot ? t('Выберите столик') : t('Сначала выберите время')}</option>
            {freeTables.map((tbl) => (
              <option key={tbl.id} value={tbl.id}>№ {tbl.label}{tbl.zone ? `, ${tbl.zone}` : ''} ({t('{min}–{max} мест', { min: tbl.seatsMin, max: tbl.seatsMax })})</option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid-2">
        <Field label={t('Имя гостя')} error={errors.customerName}>
          <input className="input" value={form.name} maxLength={100} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </Field>
        <Field label={t('Телефон')} error={errors.customerPhone}>
          <input className="input" type="tel" value={form.phone} maxLength={20} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </Field>
      </div>
      <Field label={t('Комментарий')} hint={t('Необязательно')}>
        <textarea className="textarea" value={form.comment} maxLength={500} onChange={(e) => setForm({ ...form, comment: e.target.value })} />
      </Field>
      {error && <div className="notice notice--danger" role="alert"><p>{error}</p></div>}
    </Dialog>
  );
}
