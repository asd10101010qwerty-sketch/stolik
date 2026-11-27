import { type FormEvent, useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, CalendarX2, Clock, MapPin, Phone, Store, Utensils } from 'lucide-react';
import type { Availability, DiningTable, PublicRestaurant } from '@shared/types.ts';
import { addDays, weekdayIndex } from '@shared/time.ts';
import { msg } from '@shared/i18n/index.ts';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import { useAsync } from '../../lib/useAsync.ts';
import { formatDateLong, formatDayNumber, formatMonthShort, formatWeekdayShort } from '../../lib/format.ts';
import { type I18n, LanguageSwitcher, useI18n } from '../../lib/i18n.tsx';
import { Empty, ErrorNotice, Field, Spinner, Stepper, ThemeToggle } from '../../components/ui.tsx';
import { FloorPlan } from '../../components/FloorPlan.tsx';
import { MenuPicker } from './MenuPicker.tsx';
import { BookingSummary } from './BookingSummary.tsx';
import { useDocumentTitle } from '../../lib/useDocumentTitle.ts';

const STEPS = [msg('Дата'), msg('Время'), msg('Столик'), msg('Блюда'), msg('Контакты')] as const;
type Step = 0 | 1 | 2 | 3 | 4;

export interface Contacts {
  name: string;
  phone: string;
  email: string;
  comment: string;
}

export function BookingPage() {
  const { t } = useI18n();
  const { slug = '' } = useParams();
  const restaurant = useAsync((signal) => api.get<PublicRestaurant>(`/api/public/r/${encodeURIComponent(slug)}`, signal), [slug]);
  useDocumentTitle(restaurant.data ? t('Бронь столика — {name}', { name: restaurant.data.settings.name }) : t('Бронь столика'));

  if (restaurant.loading) return <div className="page-loading"><Spinner /></div>;
  if (restaurant.error || !restaurant.data) {
    return (
      <main className="booking-shell">
        <div className="booking-missing">
          <Empty icon={<Store aria-hidden="true" />} title={t('Ресторан не найден')}>
            {t('Проверьте ссылку или отсканируйте QR-код ещё раз.')}
          </Empty>
          {restaurant.error ? <ErrorNotice error={restaurant.error} onRetry={restaurant.reload} /> : null}
        </div>
      </main>
    );
  }
  return <BookingFlow data={restaurant.data} slug={slug} />;
}

function BookingFlow({ data, slug }: { data: PublicRestaurant; slug: string }) {
  const { t, tn } = useI18n();
  const navigate = useNavigate();
  const s = data.settings;
  const maxGuests = Math.max(1, s.maxGuests);

  const [step, setStep] = useState<Step>(0);
  const [date, setDate] = useState<string | null>(null);
  const [guests, setGuests] = useState(Math.min(2, maxGuests));
  const [time, setTime] = useState<string | null>(null);
  const [tableId, setTableId] = useState<number | null>(null);
  const [cart, setCart] = useState<Record<number, number>>({});
  const [contacts, setContacts] = useState<Contacts>({ name: '', phone: '', email: '', comment: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const dates = useMemo(
    () => Array.from({ length: s.bookingWindowDays + 1 }, (_, i) => addDays(data.today, i)),
    [data.today, s.bookingWindowDays],
  );

  const availability = useAsync<Availability | null>(
    (signal) => (date ? api.get<Availability>(`/api/public/r/${encodeURIComponent(slug)}/availability?date=${date}&guests=${guests}`, signal) : Promise.resolve(null)),
    [slug, date, guests],
  );

  const slot = availability.data?.slots.find((x) => x.time === time) ?? null;

  // Если после смены даты или гостей выбранное время/столик стали недоступны — сбрасываем
  useEffect(() => {
    if (!availability.data) return;
    const current = availability.data.slots.find((x) => x.time === time);
    if (time && (!current || current.freeTableIds.length === 0)) {
      setTime(null);
      setTableId(null);
    } else if (current && tableId !== null && !current.freeTableIds.includes(tableId)) {
      setTableId(null);
    }
  }, [availability.data, time, tableId]);

  const dishes = data.dishes;
  const cartItems = Object.entries(cart)
    .map(([id, qty]) => ({ dish: dishes.find((d) => d.id === Number(id)), qty }))
    .filter((x): x is { dish: (typeof dishes)[number]; qty: number } => Boolean(x.dish) && x.qty > 0);
  const itemsTotal = cartItems.reduce((sum, x) => sum + x.dish.price * x.qty, 0);
  const depositTotal = s.depositPerGuest * guests;
  const total = itemsTotal + depositTotal;
  const table = data.tables.find((x) => x.id === tableId) ?? null;

  const canProceed: Record<Step, boolean> = {
    0: date !== null,
    1: time !== null,
    2: tableId !== null,
    3: true,
    4: true,
  };

  const go = (next: Step) => {
    setStep(next);
    setSubmitError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const validateContacts = (): boolean => {
    const e: Record<string, string> = {};
    if (!contacts.name.trim()) e.customerName = t('Укажите имя');
    const digits = contacts.phone.replace(/[\s()-]/g, '');
    if (!/^\+?\d{7,15}$/.test(digits)) e.customerPhone = t('Укажите телефон: от 7 до 15 цифр');
    if (contacts.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contacts.email)) e.customerEmail = t('Некорректный email');
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (submitting || !date || !time || tableId === null) return;
    if (!validateContacts()) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await api.post<{ token: string; status: string }>(`/api/public/r/${encodeURIComponent(slug)}/bookings`, {
        date,
        time,
        guests,
        tableId,
        customerName: contacts.name,
        customerPhone: contacts.phone,
        customerEmail: contacts.email,
        comment: contacts.comment,
        items: cartItems.map((x) => ({ dishId: x.dish.id, qty: x.qty })),
      });
      navigate(res.status === 'pending_payment' ? `/b/${res.token}/pay` : `/b/${res.token}`);
    } catch (err) {
      const fields = fieldErrors(err);
      setErrors(fields);
      setSubmitError(errorMessage(err));
      // Столик или время успели занять — возвращаем к выбору
      if (fields.tableId || fields.time) {
        availability.reload();
        go(fields.time ? 1 : 2);
      }
      setSubmitting(false);
    }
  };

  const header = (
    <header className="booking-header">
      <div className="booking-header__inner">
        <div className="booking-header__venue">
          <p className="section-title">{t('Бронирование столика')}</p>
          <h1>{s.name}</h1>
          <div className="booking-header__meta">
            {s.address && <span><MapPin aria-hidden="true" />{s.address}</span>}
            {s.phone && <a href={`tel:${s.phone.replace(/[^\d+]/g, '')}`}><Phone aria-hidden="true" />{s.phone}</a>}
            <span><Clock aria-hidden="true" />{s.openTime}–{s.closeTime}</span>
          </div>
        </div>
        <div className="booking-header__tools">
          <LanguageSwitcher />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );

  if (!data.bookable || maxGuests < 1 || data.tables.length === 0) {
    return (
      <main className="booking-shell">
        {header}
        <div className="booking-missing">
          <Empty icon={<CalendarX2 aria-hidden="true" />} title={t('Онлайн-бронь сейчас недоступна')}>
            {s.phone
              ? t('Позвоните в ресторан, чтобы забронировать столик: {phone}.', { phone: s.phone })
              : t('Свяжитесь с рестораном, чтобы забронировать столик.')}
          </Empty>
        </div>
      </main>
    );
  }

  const summary = (
    <BookingSummary
      currency={s.currency}
      date={date}
      time={time}
      endTime={slot ? minutesLabel(slot.startMin + s.bookingMinutes) : null}
      guests={guests}
      table={table}
      items={cartItems.map((x) => ({ name: x.dish.name, qty: x.qty, price: x.dish.price }))}
      depositPerGuest={s.depositPerGuest}
      depositTotal={depositTotal}
      total={total}
    />
  );

  return (
    <main className="booking-shell">
      <a href="#booking-step" className="skip-link">{t('К выбору')}</a>
      {header}

      <div className="booking-layout">
        <div className="booking-main">
          <ol className="steps" aria-label={t('Шаги бронирования')}>
            {STEPS.map((label, i) => {
              const reachable = i <= step || STEPS.slice(0, i).every((_, j) => canProceed[j as Step]);
              return (
                <li key={label} className={i === step ? 'is-current' : i < step ? 'is-done' : ''}>
                  <button type="button" disabled={!reachable} onClick={() => go(i as Step)} aria-current={i === step ? 'step' : undefined}>
                    <span className="steps__n num">{i + 1}</span>
                    <span className="steps__label">{t(label)}</span>
                  </button>
                </li>
              );
            })}
          </ol>

          <section id="booking-step" key={step} className="booking-step booking-step--animated" aria-labelledby="step-title">
            {step === 0 && (
              <>
                <h2 id="step-title">{t('Когда вы придёте?')}</h2>
                <div className="step-block">
                  <p className="section-title" id="guests-label">{t('Гостей')}</p>
                  <div className="row">
                    <Stepper value={guests} min={1} max={maxGuests} onChange={setGuests} label={t('Количество гостей')} />
                    <span className="muted small">{t('Максимум {max} за одним столиком', { max: maxGuests })}</span>
                  </div>
                </div>
                <div className="step-block">
                  <p className="section-title">{t('Дата')}</p>
                  <div className="date-strip" role="listbox" aria-label={t('Дата визита')}>
                    {dates.map((d) => {
                      const closed = s.closedWeekdays.includes(weekdayIndex(d));
                      const selected = d === date;
                      return (
                        <button
                          key={d}
                          type="button"
                          role="option"
                          aria-selected={selected}
                          disabled={closed}
                          className={`date-chip ${selected ? 'is-selected' : ''}`}
                          onClick={() => setDate(d)}
                          aria-label={closed ? t('{date}, выходной', { date: formatDateLong(d) }) : formatDateLong(d)}
                        >
                          <span className="date-chip__wd">{d === data.today ? t('Сегодня') : formatWeekdayShort(d)}</span>
                          <span className="date-chip__day num">{formatDayNumber(d)}</span>
                          <span className="date-chip__mon">{closed ? t('выходной') : formatMonthShort(d)}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {step === 1 && date && (
              <>
                <h2 id="step-title">{t('Во сколько?')}</h2>
                <p className="muted">
                  {formatDateLong(date)}, {tn('guests', guests)}.{' '}
                  {t('Столик бронируется на {duration}.', { duration: durationLabel(t, s.bookingMinutes) })}
                </p>
                {availability.loading ? (
                  <Spinner label={t('Ищем свободные столики…')} />
                ) : availability.error ? (
                  <ErrorNotice error={availability.error} onRetry={availability.reload} />
                ) : !availability.data || availability.data.closed || availability.data.slots.length === 0 ? (
                  <Empty icon={<CalendarX2 aria-hidden="true" />} title={t('На эту дату нет времени для брони')} action={
                    <button type="button" className="btn" onClick={() => go(0)}>{t('Выбрать другую дату')}</button>
                  }>
                    {t('Попробуйте другой день.')}
                  </Empty>
                ) : (
                  <SlotGrid
                    slots={availability.data.slots}
                    selected={time}
                    onSelect={(x) => {
                      setTime(x);
                      setTableId(null);
                    }}
                  />
                )}
              </>
            )}

            {step === 2 && slot && (
              <>
                <h2 id="step-title">{t('Выберите столик')}</h2>
                <p className="muted">
                  {t('Свободно {free} из {total}.', { free: slot.freeTableIds.length, total: data.tables.length })}{' '}
                  {t('Нажмите на столик на плане или в списке.')}
                </p>
                <TablePicker
                  tables={data.tables}
                  freeIds={slot.freeTableIds}
                  guests={guests}
                  selectedId={tableId}
                  onSelect={(x) => setTableId(x.id)}
                />
              </>
            )}

            {step === 3 && (
              <>
                <h2 id="step-title">{t('Заказать блюда заранее')}</h2>
                <p className="muted">{t('Необязательно. Кухня начнёт готовить к вашему приходу.')}</p>
                {dishes.length === 0 ? (
                  <Empty icon={<Utensils aria-hidden="true" />} title={t('Меню пока не добавлено')}>{t('Этот шаг можно пропустить.')}</Empty>
                ) : (
                  <MenuPicker
                    categories={data.categories}
                    dishes={dishes}
                    cart={cart}
                    currency={s.currency}
                    onChange={(id, qty) => setCart((c) => ({ ...c, [id]: qty }))}
                  />
                )}
              </>
            )}

            {step === 4 && (
              <form id="contacts-form" onSubmit={submit} noValidate className="stack">
                <h2 id="step-title">{t('Ваши контакты')}</h2>
                <p className="muted">{t('По телефону ресторан свяжется, если что-то изменится.')}</p>
                <div className="grid-2">
                  <Field label={t('Имя')} error={errors.customerName}>
                    <input className="input" autoComplete="name" value={contacts.name} maxLength={100}
                      onChange={(e) => setContacts({ ...contacts, name: e.target.value })} />
                  </Field>
                  <Field label={t('Телефон')} error={errors.customerPhone}>
                    <input className="input" type="tel" inputMode="tel" autoComplete="tel" placeholder="+998 90 123 45 67" value={contacts.phone} maxLength={20}
                      onChange={(e) => setContacts({ ...contacts, phone: e.target.value })} />
                  </Field>
                </div>
                <Field label="Email" hint={t('Необязательно')} error={errors.customerEmail}>
                  <input className="input" type="email" autoComplete="email" value={contacts.email} maxLength={200}
                    onChange={(e) => setContacts({ ...contacts, email: e.target.value })} />
                </Field>
                <Field label={t('Пожелания')} hint={t('Необязательно: детский стул, повод, аллергии')} error={errors.comment}>
                  <textarea className="textarea" value={contacts.comment} maxLength={500}
                    onChange={(e) => setContacts({ ...contacts, comment: e.target.value })} />
                </Field>
              </form>
            )}

            {submitError && <div className="notice notice--danger" role="alert"><p>{submitError}</p></div>}
          </section>

          <div className="mobile-summary">{summary}</div>

          <nav className="step-nav" aria-label={t('Навигация по шагам')}>
            {step > 0 ? (
              <button type="button" className="btn" onClick={() => go((step - 1) as Step)}>
                <ArrowLeft aria-hidden="true" /> {t('Назад')}
              </button>
            ) : <span />}
            {step < 4 ? (
              <button type="button" className="btn btn--primary" disabled={!canProceed[step]} onClick={() => go((step + 1) as Step)}>
                {step === 3 && cartItems.length === 0 ? t('Пропустить') : t('Дальше')} <ArrowRight aria-hidden="true" />
              </button>
            ) : (
              <button type="submit" form="contacts-form" className="btn btn--primary" disabled={submitting}>
                {submitting ? t('Бронируем…') : total > 0 ? t('Забронировать и оплатить') : t('Забронировать')}
                <ArrowRight aria-hidden="true" />
              </button>
            )}
          </nav>
        </div>

        <aside className="booking-aside" aria-label={t('Ваша бронь')}>{summary}</aside>
      </div>
    </main>
  );
}

function minutesLabel(m: number): string {
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function durationLabel(t: I18n['t'], minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (m === 0) return t('{h} ч', { h });
  if (h === 0) return t('{m} мин', { m });
  return t('{h} ч {m} мин', { h, m });
}

function SlotGrid({ slots, selected, onSelect }: { slots: Availability['slots']; selected: string | null; onSelect: (t: string) => void }) {
  const { t } = useI18n();
  // Группируем по частям дня, чтобы длинный список времени читался легче
  const groups = [
    { key: 'day', label: t('Днём'), listLabel: t('Время, днём'), items: slots.filter((x) => x.startMin < 17 * 60) },
    { key: 'evening', label: t('Вечером'), listLabel: t('Время, вечером'), items: slots.filter((x) => x.startMin >= 17 * 60) },
  ].filter((g) => g.items.length > 0);
  const anyFree = slots.some((x) => x.freeTableIds.length > 0);
  return (
    <div className="stack">
      {!anyFree && <div className="notice notice--warning"><p>{t('На этот день всё занято. Выберите другую дату или уменьшите число гостей.')}</p></div>}
      {groups.map((g) => (
        <div key={g.key} className="step-block">
          <p className="section-title">{g.label}</p>
          <div className="slot-grid" role="listbox" aria-label={g.listLabel}>
            {g.items.map((x) => {
              const full = x.freeTableIds.length === 0;
              return (
                <button
                  key={x.time}
                  type="button"
                  role="option"
                  aria-selected={selected === x.time}
                  disabled={full}
                  className={`slot ${selected === x.time ? 'is-selected' : ''}`}
                  onClick={() => onSelect(x.time)}
                  aria-label={full
                    ? t('{time}, мест нет', { time: x.time })
                    : t('{time}, свободно столиков: {n}', { time: x.time, n: x.freeTableIds.length })}
                >
                  <span className="num">{x.time}</span>
                  {full && <span className="slot__full">{t('занято')}</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function TablePicker({ tables, freeIds, guests, selectedId, onSelect }: {
  tables: DiningTable[];
  freeIds: number[];
  guests: number;
  selectedId: number | null;
  onSelect: (table: DiningTable) => void;
}) {
  const { t, tn } = useI18n();
  const fits = (x: DiningTable) => guests >= x.seatsMin && guests <= x.seatsMax;
  const isFree = (x: DiningTable) => freeIds.includes(x.id);
  const available = tables.filter((x) => fits(x) && isFree(x));
  return (
    <div className="stack">
      <FloorPlan tables={tables} mode="select" selectedId={selectedId} fits={fits} isFree={isFree} onSelect={onSelect} />
      <ul className="legend" aria-label={t('Обозначения')}>
        <li><span className="legend__swatch legend__swatch--free" aria-hidden="true" />{t('Свободен')}</li>
        <li><span className="legend__swatch legend__swatch--selected" aria-hidden="true" />{t('Ваш выбор')}</li>
        <li><span className="legend__swatch legend__swatch--busy" aria-hidden="true" />{t('Занят')}</li>
        <li><span className="legend__swatch legend__swatch--off" aria-hidden="true" />{t('Не подходит по числу гостей')}</li>
      </ul>
      <div className="step-block">
        <p className="section-title">{t('Свободные столики {forGuests}', { forGuests: tn('forGuests', guests) })}</p>
        <div className="table-list">
          {available.map((x) => (
            <button
              key={x.id}
              type="button"
              className={`table-option ${selectedId === x.id ? 'is-selected' : ''}`}
              aria-pressed={selectedId === x.id}
              onClick={() => onSelect(x)}
            >
              <strong>{t('Столик {label}', { label: x.label })}</strong>
              <span className="muted small">{[x.zone, t('{min}–{max} мест', { min: x.seatsMin, max: x.seatsMax })].filter(Boolean).join(' · ')}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
