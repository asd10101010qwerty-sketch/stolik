import type { DiningTable } from '@shared/types.ts';
import { formatDateLong, formatMoney } from '../../lib/format.ts';
import { useI18n } from '../../lib/i18n.tsx';

interface SummaryProps {
  currency: string;
  date: string | null;
  time: string | null;
  endTime: string | null;
  guests: number;
  table: Pick<DiningTable, 'label' | 'zone'> | null;
  items: { name: string; qty: number; price: number }[];
  depositPerGuest: number;
  depositTotal: number;
  total: number;
  code?: string;
  /** Бронь уже оплачена: вместо «К оплате» пишем «Оплачено». */
  paid?: boolean;
}

/** Бронь в виде «корешка» из книги броней: что выбрано и сколько к оплате. */
export function BookingSummary({ currency, date, time, endTime, guests, table, items, depositPerGuest, depositTotal, total, code, paid }: SummaryProps) {
  const { t, tn } = useI18n();
  const dash = <span className="muted">—</span>;
  return (
    <div className="ticket">
      <div className="ticket__head">
        <span className="section-title">{code ? t('Бронь') : t('Ваша бронь')}</span>
        {code && <span className="ticket__code num">{code}</span>}
      </div>
      <dl className="ticket__rows">
        <div><dt>{t('Дата')}</dt><dd>{date ? formatDateLong(date) : dash}</dd></div>
        <div><dt>{t('Время')}</dt><dd className="num">{time ? `${time}${endTime ? `–${endTime}` : ''}` : dash}</dd></div>
        <div><dt>{t('Гостей')}</dt><dd>{tn('guests', guests)}</dd></div>
        <div><dt>{t('Столик')}</dt><dd>{table ? `№ ${table.label}${table.zone ? `, ${table.zone.toLowerCase()}` : ''}` : dash}</dd></div>
      </dl>

      {(items.length > 0 || depositTotal > 0) && (
        <>
          <div className="ticket__perforation" aria-hidden="true" />
          <ul className="ticket__items">
            {items.map((it) => (
              <li key={it.name}>
                <span>{it.name} <span className="muted">× {it.qty}</span></span>
                <span className="num">{formatMoney(it.price * it.qty, currency)}</span>
              </li>
            ))}
            {depositTotal > 0 && (
              <li>
                <span className="ticket__item-name">{t('Депозит за столик')}<span className="muted small">{formatMoney(depositPerGuest, currency)} × {guests}</span></span>
                <span className="num">{formatMoney(depositTotal, currency)}</span>
              </li>
            )}
          </ul>
        </>
      )}

      <div className="ticket__total">
        <span>{paid ? t('Оплачено') : t('К оплате')}</span>
        <strong className="num ticket__sum" key={total}>{formatMoney(total, currency)}</strong>
      </div>
      {total > 0 && !paid && <p className="ticket__note">{t('Оплата только банковской картой, сразу после брони.')}</p>}
      {total === 0 && <p className="ticket__note">{t('Предоплата не нужна.')}</p>}
    </div>
  );
}
