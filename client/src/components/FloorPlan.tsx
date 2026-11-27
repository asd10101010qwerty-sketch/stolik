import { type KeyboardEvent, type PointerEvent, useRef, useState } from 'react';
import type { DiningTable } from '@shared/types.ts';
import { useI18n } from '../lib/i18n.tsx';

interface FloorPlanProps {
  tables: DiningTable[];
  mode: 'select' | 'edit';
  selectedId: number | null;
  /** В режиме выбора: свободен ли столик. */
  isFree?: (table: DiningTable) => boolean;
  /** В режиме выбора: подходит ли по числу гостей. */
  fits?: (table: DiningTable) => boolean;
  onSelect: (table: DiningTable) => void;
  onMove?: (table: DiningTable, x: number, y: number) => void;
}

const clamp = (v: number) => Math.min(96, Math.max(4, Math.round(v * 10) / 10));

function sizeClass(t: DiningTable): string {
  if (t.shape === 'rect') return t.seatsMax > 6 ? 'is-xl' : 'is-lg';
  return t.seatsMax > 2 ? 'is-md' : 'is-sm';
}

/**
 * План зала. Позиции столиков — проценты от размера плана, поэтому план одинаково
 * выглядит на телефоне и на большом экране. В режиме редактирования столики можно
 * перетаскивать мышью, пальцем или стрелками на клавиатуре.
 */
export function FloorPlan({ tables, mode, selectedId, isFree, fits, onSelect, onMove }: FloorPlanProps) {
  const { t, tn } = useI18n();
  const planRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const [nudged, setNudged] = useState<Record<number, { x: number; y: number }>>({});
  // После перетаскивания браузер всё равно шлёт click — его нужно проглотить
  const suppressClick = useRef(false);

  const position = (t: DiningTable) => {
    if (drag?.id === t.id) return { x: drag.x, y: drag.y };
    return nudged[t.id] ?? { x: t.x, y: t.y };
  };

  const toPercent = (e: PointerEvent) => {
    const rect = planRef.current!.getBoundingClientRect();
    return { x: clamp(((e.clientX - rect.left) / rect.width) * 100), y: clamp(((e.clientY - rect.top) / rect.height) * 100) };
  };

  const onPointerDown = (t: DiningTable, e: PointerEvent<HTMLButtonElement>) => {
    if (mode !== 'edit' || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = position(t);
    setDrag({ id: t.id, x: p.x, y: p.y, moved: false });
  };

  const onPointerMove = (t: DiningTable, e: PointerEvent<HTMLButtonElement>) => {
    if (!drag || drag.id !== t.id) return;
    const p = toPercent(e);
    if (Math.abs(p.x - drag.x) > 0.5 || Math.abs(p.y - drag.y) > 0.5 || drag.moved) {
      setDrag({ id: t.id, ...p, moved: true });
    }
  };

  const onPointerUp = (t: DiningTable) => {
    if (!drag || drag.id !== t.id) return;
    if (drag.moved) {
      setNudged((n) => ({ ...n, [t.id]: { x: drag.x, y: drag.y } }));
      onMove?.(t, drag.x, drag.y);
      suppressClick.current = true;
    }
    setDrag(null);
  };

  const onKeyDown = (t: DiningTable, e: KeyboardEvent<HTMLButtonElement>) => {
    if (mode !== 'edit') return;
    const step = e.shiftKey ? 5 : 1;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const d = delta[e.key];
    if (!d) return;
    e.preventDefault();
    const p = position(t);
    setNudged((n) => ({ ...n, [t.id]: { x: clamp(p.x + d[0]), y: clamp(p.y + d[1]) } }));
  };

  const onKeyUp = (t: DiningTable, e: KeyboardEvent<HTMLButtonElement>) => {
    if (mode !== 'edit' || !e.key.startsWith('Arrow')) return;
    const p = nudged[t.id];
    if (p) onMove?.(t, p.x, p.y);
  };

  return (
    <div ref={planRef} className={`floor ${mode === 'edit' ? 'floor--edit' : ''}`} role="group" aria-label={t('План зала')}>
      {tables.map((table) => {
        const p = position(table);
        const fitsGuests = fits ? fits(table) : true;
        const free = isFree ? isFree(table) : true;
        const disabled = mode === 'select' && (!fitsGuests || !free);
        const selected = selectedId === table.id;
        const state = !table.active ? t('отключён') : mode === 'select' ? (!fitsGuests ? t('не подходит по числу гостей') : !free ? t('занят') : t('свободен')) : '';
        const seats = table.seatsMin === table.seatsMax ? tn('seats', table.seatsMax) : `${table.seatsMin}–${tn('seats', table.seatsMax)}`;
        const label = [t('Столик {label}', { label: table.label }), table.zone, seats, state].filter(Boolean).join(', ')
          + (mode === 'edit' ? `. ${t('Стрелки двигают столик')}` : '');
        return (
          <button
            key={table.id}
            type="button"
            className={[
              'floor__table',
              `floor__table--${table.shape}`,
              sizeClass(table),
              selected ? 'is-selected' : '',
              disabled ? 'is-disabled' : '',
              mode === 'select' && fitsGuests && !free ? 'is-busy' : '',
              !table.active ? 'is-inactive' : '',
              drag?.id === table.id ? 'is-dragging' : '',
            ].join(' ')}
            style={{ left: `${p.x}%`, top: `${p.y}%` }}
            aria-pressed={selected}
            aria-disabled={disabled || undefined}
            aria-label={label}
            title={table.zone ? `${table.zone} · ${seats}` : seats}
            onClick={() => {
              if (suppressClick.current) {
                suppressClick.current = false;
                return;
              }
              if (!disabled) onSelect(table);
            }}
            onPointerDown={(e) => onPointerDown(table, e)}
            onPointerMove={(e) => onPointerMove(table, e)}
            onPointerUp={() => onPointerUp(table)}
            onPointerCancel={() => setDrag(null)}
            onKeyDown={(e) => onKeyDown(table, e)}
            onKeyUp={(e) => onKeyUp(table, e)}
          >
            <span className="floor__label">{table.label}</span>
            <span className="floor__seats">{table.seatsMin === table.seatsMax ? table.seatsMax : `${table.seatsMin}–${table.seatsMax}`}</span>
          </button>
        );
      })}
    </div>
  );
}
