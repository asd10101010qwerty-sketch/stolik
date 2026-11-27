import { useEffect, useId, useRef, useState } from 'react';
import { useI18n } from '../lib/i18n.tsx';

export interface BarDatum {
  key: string;
  label: string;
  /** Подпись для подсказки и таблицы */
  fullLabel: string;
  value: number;
}

interface BarChartProps {
  data: BarDatum[];
  formatValue: (v: number) => string;
  /** Сокращённые подписи оси Y (например, «1,2 млн») */
  formatTick?: (v: number) => string;
  title: string;
  height?: number;
}

function niceMax(max: number): number {
  if (max <= 0) return 4;
  const exp = 10 ** Math.floor(Math.log10(max));
  const f = max / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  const result = nice * exp;
  return result < 4 && Number.isInteger(max) ? 4 : result;
}

/**
 * Столбчатая диаграмма одного ряда (SVG). Столбцы до 24px, скругление 4px сверху,
 * сетка — тонкие линии. Наведение/фокус показывает значение; рядом есть таблица.
 */
export function BarChart({ data, formatValue, formatTick = formatValue, title, height = 220 }: BarChartProps) {
  const { t } = useI18n();
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const titleId = useId();
  const plotRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);

  // Рисуем в реальных пикселях контейнера, чтобы текст не растягивался на узких экранах
  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.max(280, Math.round(entry.contentRect.width)));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [showTable]);

  const pad = { top: 16, right: 8, bottom: 28, left: 56 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => k * max);
  const band = innerW / Math.max(1, data.length);
  const barW = Math.min(24, band - 4);
  // Подписи оси X — столько, сколько помещается (≈ 56px на подпись)
  const labelEvery = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(innerW / 56))));
  const maxIndex = data.reduce((best, d, i) => (d.value > (data[best]?.value ?? -1) ? i : best), 0);

  const y = (v: number) => pad.top + innerH - (v / max) * innerH;
  const hovered = hover !== null ? data[hover] : null;

  return (
    <figure className="chart" aria-labelledby={titleId}>
      <div className="chart__head">
        <figcaption id={titleId} className="chart__title">{title}</figcaption>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => setShowTable((v) => !v)} aria-pressed={showTable}>
          {showTable ? t('Показать график') : t('Показать таблицей')}
        </button>
      </div>

      {showTable ? (
        <div className="table-wrap">
          <table className="data-table">
            <thead><tr><th>{t('Дата')}</th><th className="right">{t('Значение')}</th></tr></thead>
            <tbody>
              {data.map((d) => (
                <tr key={d.key}><td>{d.fullLabel}</td><td className="right num">{formatValue(d.value)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart__plot" ref={plotRef}>
          <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={title} onMouseLeave={() => setHover(null)}>
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={pad.left} x2={width - pad.right} y1={y(tick)} y2={y(tick)} className="chart__grid" />
                <text x={pad.left - 8} y={y(tick)} className="chart__tick" textAnchor="end" dominantBaseline="middle">{formatTick(tick)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const cx = pad.left + band * i + band / 2;
              const h = Math.max(0, pad.top + innerH - y(d.value));
              const r = Math.min(4, h);
              const x0 = cx - barW / 2;
              const yTop = pad.top + innerH - h;
              // Скругляем только верх столбца, у основания — прямой угол
              const path = h > 0
                ? `M${x0},${pad.top + innerH} V${yTop + r} Q${x0},${yTop} ${x0 + r},${yTop} H${x0 + barW - r} Q${x0 + barW},${yTop} ${x0 + barW},${yTop + r} V${pad.top + innerH} Z`
                : '';
              return (
                <g key={d.key}>
                  {path && <path d={path} className={`chart__bar ${hover !== null && hover !== i ? 'is-dim' : ''}`} />}
                  {i % labelEvery === 0 && (
                    <text x={cx} y={height - 8} className="chart__tick" textAnchor="middle">{d.label}</text>
                  )}
                  {/* Зона наведения шире самого столбца */}
                  <rect
                    x={pad.left + band * i}
                    y={pad.top}
                    width={band}
                    height={innerH}
                    fill="transparent"
                    tabIndex={0}
                    aria-label={`${d.fullLabel}: ${formatValue(d.value)}`}
                    onMouseEnter={() => setHover(i)}
                    onFocus={() => setHover(i)}
                    onBlur={() => setHover(null)}
                    onTouchStart={() => setHover(i)}
                  />
                  {i === maxIndex && d.value > 0 && hover === null && (
                    <text x={cx} y={yTop - 6} className="chart__value" textAnchor="middle">{formatTick(d.value)}</text>
                  )}
                </g>
              );
            })}
            <line x1={pad.left} x2={width - pad.right} y1={pad.top + innerH} y2={pad.top + innerH} className="chart__axis" />
          </svg>
          {hovered && hover !== null && (
            <div
              className="chart__tooltip"
              style={{ left: `${((pad.left + band * hover + band / 2) / width) * 100}%`, top: `${(y(hovered.value) / height) * 100}%` }}
              role="status"
            >
              <span className="muted">{hovered.fullLabel}</span>
              <strong className="num">{formatValue(hovered.value)}</strong>
            </div>
          )}
        </div>
      )}
    </figure>
  );
}
