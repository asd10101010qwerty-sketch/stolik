import { CalendarClock, Check, Wallet } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useAsync } from '../../lib/useAsync.ts';
import type { Subscription } from '@shared/types.ts';
import { ErrorNotice, Spinner } from '../../components/ui.tsx';
import { formatDateFull } from '../../lib/format.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { PageHead } from './AdminLayout.tsx';
import { useDocumentTitle } from '../../lib/useDocumentTitle.ts';

export function BillingPage() {
  const { t, tn } = useI18n();
  useDocumentTitle(t('Подписка — Stolik'));
  const billing = useAsync(
    (signal) => api.get<{ subscription: Subscription; registeredAt: string; paymentMethodsAvailable: boolean }>('/api/admin/billing', signal),
    [],
  );

  if (billing.loading) return <Spinner />;
  if (billing.error || !billing.data) return <ErrorNotice error={billing.error} onRetry={billing.reload} />;
  const { subscription: s, registeredAt } = billing.data;

  const status = {
    trial: { title: t('Пробный период'), text: t('Осталось {days} — до {date}.', { days: tn('days', s.daysLeft), date: formatDateFull(new Date(s.trialEndsAt)) }) },
    active: { title: t('Подписка активна'), text: t('Оплачено до {date}.', { date: s.paidUntil ? formatDateFull(new Date(s.paidUntil)) : '—' }) },
    expired: { title: t('Подписка не оплачена'), text: t('Пробный период закончился {date}.', { date: formatDateFull(new Date(s.trialEndsAt)) }) },
  }[s.state];

  return (
    <div className="stack-lg">
      <PageHead title={t('Подписка')} description={t('Первый месяц после регистрации — бесплатно, дальше — ежемесячная подписка.')} />

      <section className={`billing-status billing-status--${s.state}`} aria-live="polite">
        <CalendarClock aria-hidden="true" />
        <div>
          <h2>{status.title}</h2>
          <p>{status.text}</p>
        </div>
      </section>

      <section className="panel stack">
        <h2 className="panel__title">{t('Что входит')}</h2>
        <ul className="check-list">
          {[t('Страница брони по QR-коду'), t('Оплата брони картой'), t('План зала и столы'), t('Предзаказ блюд из меню'), t('Брони, статистика и журнал действий')].map((x) => (
            <li key={x}><Check aria-hidden="true" />{x}</li>
          ))}
        </ul>
      </section>

      <section className="panel stack">
        <h2 className="panel__title">{t('Оплата подписки')}</h2>
        <div className="notice">
          <Wallet aria-hidden="true" />
          <div>
            <p><strong>{t('Онлайн-оплата подписки пока не подключена.')}</strong></p>
            <p>{t('Стоимость и способы оплаты появятся здесь. Ваши брони, столы и меню сохраняются в любом случае.')}</p>
          </div>
        </div>
        <p className="muted small">{t('Аккаунт создан {date}.', { date: formatDateFull(new Date(registeredAt)) })}</p>
      </section>
    </div>
  );
}
