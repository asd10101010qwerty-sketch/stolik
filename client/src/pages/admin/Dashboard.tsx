import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CalendarDays } from 'lucide-react';
import type { DashboardStats } from '@shared/types.ts';
import { api } from '../../lib/api.ts';
import { useAsync } from '../../lib/useAsync.ts';
import { useSession } from '../../lib/session.tsx';
import { formatDate, formatDateLong, formatMoney, formatDayNumber, formatWeekdayShort, formatCompact } from '../../lib/format.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { msg } from '@shared/i18n/index.ts';
import { Empty, ErrorNotice, Spinner, StatusBadge } from '../../components/ui.tsx';
import { BarChart } from '../../components/BarChart.tsx';
import { PageHead } from './AdminLayout.tsx';
import { useDocumentTitle } from '../../lib/useDocumentTitle.ts';

type Metric = 'bookings' | 'guests' | 'revenue';
const METRICS: { key: Metric; label: string }[] = [
  { key: 'bookings', label: msg('Брони') },
  { key: 'guests', label: msg('Гости') },
  { key: 'revenue', label: msg('Выручка') },
];

export function Dashboard() {
  const { t, tn } = useI18n();
  useDocumentTitle(t('Обзор — Stolik'));
  const { user } = useSession();
  const currency = user!.restaurant.currency;
  const [days, setDays] = useState(14);
  const [metric, setMetric] = useState<Metric>('bookings');
  const stats = useAsync((signal) => api.get<DashboardStats>(`/api/admin/stats?days=${days}`, signal), [days]);

  const s = stats.data;
  const money = (v: number) => formatMoney(v, currency);

  return (
    <div className="stack-lg">
      <PageHead title={t('Обзор')} description={s ? formatDateLong(s.today) : undefined}>
        <Link className="btn btn--primary" to="/admin/bookings?new=1">{t('Новая бронь')}</Link>
      </PageHead>

      {stats.error != null && <ErrorNotice error={stats.error} onRetry={stats.reload} />}
      {!s && stats.loading && <Spinner />}

      {s && (
        <>
          <dl className="kpis">
            <div className="kpi">
              <dt>{t('Сегодня')}</dt>
              <dd><span className="kpi__value num">{s.todayBookings}</span><span className="kpi__sub">{tn('guests', s.todayGuests)}</span></dd>
            </div>
            <div className="kpi">
              <dt>{t('Предстоящие')}</dt>
              <dd><span className="kpi__value num">{s.upcomingBookings}</span><span className="kpi__sub">{t('подтверждено')}</span></dd>
            </div>
            <div className="kpi">
              <dt>{t('Ждут оплаты')}</dt>
              <dd><span className="kpi__value num">{s.pendingPayment}</span><span className="kpi__sub">{t('столик удерживается')}</span></dd>
            </div>
            <div className="kpi">
              <dt>{t('Выручка за {n} дн.', { n: days })}</dt>
              <dd><span className="kpi__value num">{money(s.revenue)}</span>
                <span className="kpi__sub">{s.noShowRate === null ? t('доля неявок: пока нет данных') : t('неявки {pct}%', { pct: Math.round(s.noShowRate * 100) })}</span>
              </dd>
            </div>
          </dl>

          <section className="panel stack">
            <div className="chart-filters">
              <div className="segmented" role="group" aria-label={t('Показатель')}>
                {METRICS.map((m) => (
                  <button key={m.key} type="button" aria-pressed={metric === m.key} onClick={() => setMetric(m.key)}>{t(m.label)}</button>
                ))}
              </div>
              <div className="segmented" role="group" aria-label={t('Период')}>
                {[7, 14, 30].map((d) => (
                  <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)}>{t('{n} дн.', { n: d })}</button>
                ))}
              </div>
            </div>
            <BarChart
              title={t('{metric} по дням визита, последние {n} дн.', { metric: t(METRICS.find((m) => m.key === metric)!.label), n: days })}
              data={s.days.map((d) => ({
                key: d.date,
                label: days > 14 ? formatDayNumber(d.date) : `${formatWeekdayShort(d.date)} ${formatDayNumber(d.date)}`,
                fullLabel: formatDateLong(d.date),
                value: d[metric],
              }))}
              formatValue={metric === 'revenue' ? money : (v) => String(Math.round(v * 10) / 10)}
              formatTick={metric === 'revenue' ? (v) => formatCompact(v / 100) : (v) => String(Math.round(v * 10) / 10)}
            />
            <p className="muted small">{t('Учитываются подтверждённые, состоявшиеся брони и неявки. Выручка — успешные оплаты картой.')}</p>
          </section>

          <section className="panel stack">
            <div className="row">
              <h2 className="panel__title grow">{t('Ближайшие брони')}</h2>
              <Link to="/admin/bookings" className="btn btn--ghost btn--sm">{t('Все брони')} <ArrowRight aria-hidden="true" /></Link>
            </div>
            {s.nextBookings.length === 0 ? (
              <Empty icon={<CalendarDays aria-hidden="true" />} title={t('Предстоящих броней нет')}>
                {t('Разместите QR-код у входа и в соцсетях — гости начнут бронировать сами.')}
              </Empty>
            ) : (
              <ul className="agenda">
                {s.nextBookings.map((b) => (
                  <li key={b.id}>
                    <Link to={`/admin/bookings?open=${b.id}`} className="agenda__item">
                      <span className="agenda__when">
                        <span className="num agenda__time">{b.startTime}</span>
                        <span className="muted small">{b.date === s.today ? t('сегодня') : formatDate(b.date)}</span>
                      </span>
                      <span className="agenda__who">
                        <strong>{b.customerName}</strong>
                        <span className="muted small">{t('{guests} · столик {table}', { guests: tn('guests', b.guests), table: b.tableLabel })}</span>
                      </span>
                      <StatusBadge status={b.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
