import { type FormEvent, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CreditCard, Lock, ShieldCheck, TimerOff } from 'lucide-react';
import type { GuestBooking } from '@shared/types.ts';
import { api, errorMessage, fieldErrors, ApiError } from '../../lib/api.ts';
import { useAsync } from '../../lib/useAsync.ts';
import { formatMoney } from '../../lib/format.ts';
import { LanguageSwitcher, useI18n } from '../../lib/i18n.tsx';
import { Empty, ErrorNotice, Field, Spinner, ThemeToggle } from '../../components/ui.tsx';
import { BookingSummary } from './BookingSummary.tsx';
import { useDocumentTitle } from '../../lib/useDocumentTitle.ts';

function useCountdown(until: string | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!until) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [until]);
  if (!until) return null;
  return Math.max(0, Math.floor((Date.parse(until) - now) / 1000));
}

function formatCardNumber(value: string): string {
  return value.replace(/\D/g, '').slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 ');
}

function formatExpiry(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
}

/** Uzcard и Humo не используют CVC. */
function needsCvc(number: string): boolean {
  const d = number.replace(/\D/g, '');
  return !/^(8600|5614|9860)/.test(d);
}

export function PaymentPage() {
  const { t } = useI18n();
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const booking = useAsync((signal) => api.get<GuestBooking>(`/api/public/bookings/${encodeURIComponent(token)}`, signal), [token]);
  useDocumentTitle(t('Оплата брони'));
  const secondsLeft = useCountdown(booking.data?.status === 'pending_payment' ? booking.data.holdExpiresAt : null);

  const [card, setCard] = useState({ number: '', exp: '', cvc: '', holder: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const b = booking.data;

  // Уже оплачена — сразу на страницу брони
  useEffect(() => {
    if (b && b.status !== 'pending_payment') navigate(`/b/${token}`, { replace: true });
  }, [b, navigate, token]);

  if (booking.loading) return <div className="page-loading"><Spinner /></div>;
  if (booking.error || !b) {
    return (
      <main className="booking-shell">
        <div className="booking-missing">
          {booking.error instanceof ApiError && booking.error.status === 404
            ? <Empty icon={<CreditCard aria-hidden="true" />} title={t('Бронь не найдена')}>{t('Проверьте ссылку.')}</Empty>
            : <ErrorNotice error={booking.error} onRetry={booking.reload} />}
        </div>
      </main>
    );
  }

  const expired = secondsLeft === 0;
  const cvcRequired = needsCvc(card.number);

  const validate = () => {
    const e: Record<string, string> = {};
    const digits = card.number.replace(/\D/g, '');
    if (digits.length < 13) e.number = t('Введите номер карты полностью');
    const [mm, yy] = card.exp.split('/');
    if (!mm || !yy || yy.length !== 2 || Number(mm) < 1 || Number(mm) > 12) e.exp = t('Срок в формате ММ/ГГ');
    if (cvcRequired && !/^\d{3,4}$/.test(card.cvc)) e.cvc = t('3 или 4 цифры');
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const pay = async (e: FormEvent) => {
    e.preventDefault();
    if (paying || expired || !validate()) return;
    setPaying(true);
    setPayError(null);
    const [mm, yy] = card.exp.split('/');
    try {
      await api.post<GuestBooking>(`/api/public/bookings/${encodeURIComponent(token)}/pay`, {
        number: card.number.replace(/\D/g, ''),
        expMonth: Number(mm),
        expYear: 2000 + Number(yy),
        cvc: cvcRequired ? card.cvc : '',
        holder: card.holder,
      });
      navigate(`/b/${token}`, { replace: true });
    } catch (err) {
      setErrors(fieldErrors(err));
      setPayError(errorMessage(err));
      if (err instanceof ApiError && err.code === 'hold_expired') booking.reload();
      setPaying(false);
    }
  };

  const minutes = secondsLeft !== null ? Math.floor(secondsLeft / 60) : 0;
  const seconds = secondsLeft !== null ? secondsLeft % 60 : 0;

  return (
    <main className="booking-shell">
      <header className="booking-header">
        <div className="booking-header__inner">
          <div className="booking-header__venue">
            <p className="section-title">{t('Оплата брони')}</p>
            <h1>{b.restaurant.name}</h1>
          </div>
          <div className="booking-header__tools">
            <LanguageSwitcher />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="booking-layout">
        <div className="booking-main">
          {expired ? (
            <section className="booking-step">
              <Empty icon={<TimerOff aria-hidden="true" />} title={t('Время на оплату истекло')} action={
                <Link className="btn btn--primary" to={`/r/${b.restaurant.slug}`}>{t('Забронировать заново')}</Link>
              }>
                {t('Столик освобождён для других гостей. Деньги не списаны.')}
              </Empty>
            </section>
          ) : !b.paymentEnabled ? (
            <section className="booking-step">
              <div className="notice notice--warning" role="alert">
                <p>
                  {b.restaurant.phone
                    ? t('Онлайн-оплата сейчас недоступна. Свяжитесь с рестораном: {phone}.', { phone: b.restaurant.phone })
                    : t('Онлайн-оплата сейчас недоступна. Свяжитесь с рестораном.')}
                </p>
              </div>
            </section>
          ) : (
            <form className="booking-step pay-form" onSubmit={pay} noValidate aria-labelledby="pay-title">
              <div className="pay-form__head">
                <h2 id="pay-title">{t('Оплата картой')}</h2>
                {secondsLeft !== null && (
                  <p className={`hold-timer ${secondsLeft < 120 ? 'is-urgent' : ''}`} role="timer" aria-live="off">
                    {t('Столик удерживается')} <span className="num">{minutes}:{String(seconds).padStart(2, '0')}</span>
                  </p>
                )}
              </div>

              <div className="notice notice--info">
                <ShieldCheck aria-hidden="true" />
                <div>
                  <p><strong>{t('Тестовый режим оплаты.')}</strong> {t('Деньги не списываются: платёжная система ещё не подключена.')}</p>
                  <p>{t('Успешная оплата: {ok}. Отказ банка: {fail}. Любой будущий срок и CVC.', { ok: '4242 4242 4242 4242', fail: '4000 0000 0000 0002' })}</p>
                </div>
              </div>

              <div className="card-form">
                <Field label={t('Номер карты')} error={errors.number}>
                  <input className="input num" inputMode="numeric" autoComplete="cc-number" placeholder="0000 0000 0000 0000"
                    value={card.number} onChange={(e) => setCard({ ...card, number: formatCardNumber(e.target.value) })} />
                </Field>
                <div className="card-form__row">
                  <Field label={t('Срок')} error={errors.exp}>
                    <input className="input num" inputMode="numeric" autoComplete="cc-exp" placeholder={t('ММ/ГГ')}
                      value={card.exp} onChange={(e) => setCard({ ...card, exp: formatExpiry(e.target.value) })} />
                  </Field>
                  {cvcRequired && (
                    <Field label="CVC" error={errors.cvc}>
                      <input className="input num" inputMode="numeric" autoComplete="cc-csc" placeholder="123" type="password"
                        maxLength={4} value={card.cvc} onChange={(e) => setCard({ ...card, cvc: e.target.value.replace(/\D/g, '').slice(0, 4) })} />
                    </Field>
                  )}
                </div>
                <Field label={t('Имя на карте')} hint={t('Необязательно')}>
                  <input className="input" autoComplete="cc-name" value={card.holder} maxLength={100}
                    onChange={(e) => setCard({ ...card, holder: e.target.value.toUpperCase() })} />
                </Field>
              </div>

              {payError && <div className="notice notice--danger" role="alert"><p>{payError}</p></div>}

              <button type="submit" className="btn btn--primary btn--block pay-button" disabled={paying}>
                <Lock aria-hidden="true" />
                {paying ? t('Проводим оплату…') : t('Оплатить {amount}', { amount: formatMoney(b.total, b.restaurant.currency) })}
              </button>
              <p className="muted small">{t('Принимаем только банковские карты. Данные карты не сохраняются.')}</p>
            </form>
          )}
          <div className="mobile-summary">
            <BookingSummaryFor booking={b} />
          </div>
        </div>
        <aside className="booking-aside" aria-label={t('Ваша бронь')}>
          <BookingSummaryFor booking={b} />
        </aside>
      </div>
    </main>
  );
}

export function BookingSummaryFor({ booking: b }: { booking: GuestBooking }) {
  return (
    <BookingSummary
      code={b.code}
      currency={b.restaurant.currency}
      date={b.date}
      time={b.startTime}
      endTime={b.endTime}
      guests={b.guests}
      table={{ label: b.tableLabel, zone: '' }}
      items={b.items}
      depositPerGuest={b.guests > 0 ? b.depositTotal / b.guests : 0}
      depositTotal={b.depositTotal}
      total={b.total}
      paid={b.total > 0 && b.source === 'online' && ['confirmed', 'completed', 'no_show'].includes(b.status)}
    />
  );
}
