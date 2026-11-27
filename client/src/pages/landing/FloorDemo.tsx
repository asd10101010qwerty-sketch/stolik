import { useState } from 'react';
import type { DiningTable } from '@shared/types.ts';
import { FloorPlan } from '../../components/FloorPlan.tsx';
import { Stepper } from '../../components/ui.tsx';
import { useI18n } from '../../lib/i18n.tsx';
import { msg } from '@shared/i18n/index.ts';

const mk = (id: number, label: string, seatsMin: number, seatsMax: number, zone: string, shape: DiningTable['shape'], x: number, y: number): DiningTable =>
  ({ id, label, seatsMin, seatsMax, zone, shape, x, y, active: true });

const WINDOW = msg('У окна');
const HALL = msg('Зал');

/** Пример зала для главной страницы (не связан с реальным рестораном). */
const TABLES: DiningTable[] = [
  mk(1, '1', 1, 2, WINDOW, 'round', 12, 20), mk(2, '2', 1, 2, WINDOW, 'round', 12, 50), mk(3, '3', 1, 2, WINDOW, 'round', 12, 80),
  mk(4, '4', 2, 4, HALL, 'square', 38, 25), mk(5, '5', 2, 4, HALL, 'square', 38, 62),
  mk(6, '6', 4, 6, HALL, 'rect', 63, 25), mk(7, '7', 4, 6, HALL, 'rect', 63, 62),
  mk(8, 'VIP', 6, 10, msg('Кабинет'), 'rect', 88, 45),
];
/** Занятые столики в примере */
const BUSY = new Set([2, 5]);

export function FloorDemo() {
  const { t, tn } = useI18n();
  // Названия зон — строки для перевода; FloorPlan показывает зону как есть
  const tables = TABLES.map((x) => ({ ...x, zone: t(x.zone) }));
  const [guests, setGuests] = useState(4);
  const [selected, setSelected] = useState<number | null>(null);
  const fits = (table: DiningTable) => guests >= table.seatsMin && guests <= table.seatsMax;
  const isFree = (table: DiningTable) => !BUSY.has(table.id);
  const picked = tables.find((x) => x.id === selected && fits(x) && isFree(x));
  const freeCount = tables.filter((x) => fits(x) && isFree(x)).length;

  return (
    <div className="floor-demo">
      <div className="floor-demo__controls">
        <div className="field">
          <span className="field__label">{t('Сколько вас?')}</span>
          <Stepper value={guests} min={1} max={10} label={t('Количество гостей в примере')} onChange={(v) => { setGuests(v); setSelected(null); }} />
        </div>
        <p className="floor-demo__status" aria-live="polite">
          {picked
            ? <>{t('Выбран столик')} <b>{picked.label}</b> — {picked.zone.toLowerCase()}, {picked.seatsMin}–{tn('seats', picked.seatsMax)}</>
            : <>{t('Свободных столиков {forGuests}:', { forGuests: tn('forGuests', guests) })} <b className="num">{freeCount}</b>. {t('Нажмите на столик.')}</>}
        </p>
      </div>
      <FloorPlan tables={tables} mode="select" selectedId={picked?.id ?? null} fits={fits} isFree={isFree} onSelect={(x) => setSelected(x.id)} />
      <ul className="legend" aria-label={t('Обозначения')}>
        <li><span className="legend__swatch legend__swatch--free" aria-hidden="true" />{t('Свободен')}</li>
        <li><span className="legend__swatch legend__swatch--selected" aria-hidden="true" />{t('Выбран')}</li>
        <li><span className="legend__swatch legend__swatch--busy" aria-hidden="true" />{t('Занят')}</li>
        <li><span className="legend__swatch legend__swatch--off" aria-hidden="true" />{t('Не подходит по числу гостей')}</li>
      </ul>
    </div>
  );
}
