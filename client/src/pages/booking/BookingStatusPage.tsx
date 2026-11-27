import { Link, useParams } from 'react-router-dom';
import { CalendarCheck, CircleX, CreditCard, MapPin, Phone, TimerOff, Ticket } from 'lucide-react';
import type { GuestBooking } from '@shared/types.ts';
import { ApiError, api } from '../../lib/api.ts';
import { useAsync } from '../../lib/useAsync.ts';
import { formatDateLong } from '../../lib/format.ts';
import { LanguageSwitcher, useI18n } from '../../lib/i18n.tsx';
import { Empty, ErrorNotice, Spinner, StatusBadge, ThemeToggle } from '../../components/ui.tsx';
import { BookingSummaryFor } from './PaymentPage.tsx';
import { useDocumentTitle } from '../../lib/useDocumentTitle.ts';

export function BookingStatusPage() {
  const { t } = useI18n();
  const { token = '' } = useParams();
  const booking = useAsync((signal) => api.get<GuestBooking>(`/api/public/bookings/${encodeURIComponent(token)}`, signal), [token]);
  useDocumentTitle(booking.data ? t('Бронь {code}', { code: booking.data.code }) : t('Бронь'));

  if (booking.loading) return <div className="page-loading"><Spinner /></div>;
  if (booking.error || !booking.data) {
    return (
      <main className="booking-shell">
        <div className="booking-missing">
          {booking.error instanceof ApiError && booking.error.status === 404
            ? <Empty icon={<Ticket aria-hidden="true" />} title={t('Бронь не найдена')}>{t('Проверьте ссылку.')}</Empty>
            : <ErrorNotice error={booking.error} onRetry={booking.reload} />}
        </div>
      </main>
    );
  }

  const b = booking.data;
  const paid = b.status === 'confirmed' && b.total > 0;

  const hero = {
    confirmed: { icon: <CalendarCheck aria-hidden="true" />, title: t('Столик забронирован'), text: t('Ждём вас: {date}, {time}.', { date: formatDateLong(b.date), time: b.startTime }) },
    completed: { icon: <CalendarCheck aria-hidden="true" />, title: t('Визит состоялся'), text: t('Спасибо, что были у нас.') },
    pending_payment: { icon: <CreditCard aria-hidden="true" />, title: t('Бронь ждёт оплаты'), text: t('Оплатите бронь, чтобы закрепить столик за собой.') },
    expired: { icon: <TimerOff aria-hidden="true" />, title: t('Бронь не оплачена'), text: t('Время на оплату истекло, и столик освободился.') },
    cancelled: { icon: <CircleX aria-hidden="true" />, title: t('Бронь отменена'), text: t('Если это ошибка, свяжитесь с рестораном.') },
    no_show: { icon: <CircleX aria-hidden="true" />, title: t('Визит не состоялся'), text: t('Ресторан отметил, что вы не пришли.') },
  }[b.status];

  return (
    <main className="booking-shell">
      <header className="booking-header">
        <div className="booking-header__inner">
          <div className="booking-header__venue">
            <p className="section-title">{t('Ваша бронь')}</p>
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
          <section className={`status-hero status-hero--${b.status}`} aria-live="polite">
            <div className="status-hero__icon">{hero.icon}</div>
            <div>
              <StatusBadge status={b.status} />
              <h2>{hero.title}</h2>
              <p>{hero.text}</p>
            </div>
          </section>

          <div className="booking-step stack">
            <dl className="kv">
              <dt>{t('Код брони')}</dt><dd className="num"><strong>{b.code}</strong> — {t('назовите его на входе')}</dd>
              <dt>{t('Имя')}</dt><dd>{b.customerName}</dd>
              <dt>{t('Телефон')}</dt><dd>{b.customerPhone}</dd>
              {b.comment && (<><dt>{t('Пожелания')}</dt><dd>{b.comment}</dd></>)}
              {paid && (<><dt>{t('Оплата')}</dt><dd>{t('Оплачено картой')}</dd></>)}
            </dl>
            <div className="row">
              {b.status === 'pending_payment' && <Link className="btn btn--primary" to={`/b/${token}/pay`}>{t('Перейти к оплате')}</Link>}
              {(b.status === 'expired' || b.status === 'cancelled') && (
                <Link className="btn btn--primary" to={`/r/${b.restaurant.slug}`}>{t('Забронировать снова')}</Link>
              )}
              {b.restaurant.phone && (
                <a className="btn" href={`tel:${b.restaurant.phone.replace(/[^\d+]/g, '')}`}><Phone aria-hidden="true" />{t('Позвонить в ресторан')}</a>
              )}
            </div>
            {b.restaurant.address && <p className="muted small hint-line"><MapPin aria-hidden="true" width={16} height={16} />{b.restaurant.address}</p>}
            <p className="muted small">{t('Сохраните эту страницу в закладки: по ссылке всегда можно проверить бронь. Чтобы отменить или перенести бронь, позвоните в ресторан.')}</p>
          </div>

          <div className="mobile-summary"><BookingSummaryFor booking={b} /></div>
        </div>
        <aside className="booking-aside" aria-label={t('Детали брони')}><BookingSummaryFor booking={b} /></aside>
      </div>
    </main>
  );
}
