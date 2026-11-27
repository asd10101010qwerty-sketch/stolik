import { useEffect, useRef, useState } from 'react';
import { Check, Lock, Minus, Plus } from 'lucide-react';
import { prefersReducedMotion } from '../../lib/useReveal.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { formatDate, formatDateLong, formatDayNumber, formatMonthShort, formatWeekdayShort } from '../../lib/format.ts';
import { msg } from '@shared/i18n/index.ts';

const SCENES = [msg('Дата'), msg('Время'), msg('Столик'), msg('Оплата'), msg('Готово')];
const SCENE_MS = 3200;

// Даты примера (среда–суббота); подписи строит Intl на текущем языке
const DAYS = ['2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];
const PICKED_DAY = '2026-12-04';
const TIMES = ['18:00', '18:30', '19:00', '19:30', '20:00', '20:30'];
const BUSY_TIMES = new Set(['18:30', '20:00']);
const TABLES = [
  { id: 1, x: 18, y: 24, r: true, busy: true }, { id: 2, x: 18, y: 62, r: true },
  { id: 3, x: 50, y: 22, r: false, busy: true }, { id: 4, x: 50, y: 60, r: false },
  { id: 5, x: 80, y: 40, r: false, big: true },
];
const CARD = '4242 4242 4242 4242';

/**
 * Анимированный пример брони в «телефоне». Это иллюстрация интерфейса, а не живые данные.
 * Переключается сам; кнопки шагов позволяют выбрать сцену вручную (и останавливают автопоказ).
 */
export function HeroDemo() {
  const { t, tn } = useI18n();
  const [scene, setScene] = useState(0);
  const [auto, setAuto] = useState(() => !prefersReducedMotion());
  const [hovered, setHovered] = useState(false);
  const [typed, setTyped] = useState(0);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!auto || hovered) return;
    timer.current = window.setTimeout(() => setScene((s) => (s + 1) % SCENES.length), SCENE_MS);
    return () => window.clearTimeout(timer.current);
  }, [scene, auto, hovered]);

  // «Набор» номера карты на сцене оплаты
  useEffect(() => {
    if (scene !== 3) {
      setTyped(0);
      return;
    }
    if (!auto) {
      setTyped(CARD.length);
      return;
    }
    const id = window.setInterval(() => setTyped((n) => (n >= CARD.length ? n : n + 1)), 70);
    return () => window.clearInterval(id);
  }, [scene, auto]);

  return (
    <div className="demo" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <div className="phone" aria-hidden="true">
        <div className="phone__notch" />
        <div className="phone__screen">
          <div className="phone__bar">
            <span className="phone__venue">{t('Ресторан «Пример»')}</span>
            <span className="phone__step num">{scene + 1}/5</span>
          </div>
          <div className="phone__progress"><span style={{ width: `${((scene + 1) / SCENES.length) * 100}%` }} /></div>

          <div className="phone__scene" key={scene}>
            {scene === 0 && (
              <>
                <p className="phone__title">{t('Когда придёте?')}</p>
                <p className="phone__label">{t('Гостей')}</p>
                <div className="phone__stepper"><Minus /><b className="num">4</b><Plus /></div>
                <p className="phone__label">{t('Дата')}</p>
                <div className="phone__days">
                  {DAYS.map((day, i) => (
                    <span key={day} className={`phone__day ${day === PICKED_DAY ? 'is-picked' : ''}`} style={{ animationDelay: `${i * 80}ms` }}>
                      <small>{formatWeekdayShort(day)}</small><b className="num">{formatDayNumber(day)}</b><small>{formatMonthShort(day)}</small>
                    </span>
                  ))}
                </div>
                <span className="phone__next">{t('Дальше')}</span>
              </>
            )}
            {scene === 1 && (
              <>
                <p className="phone__title">{t('Во сколько?')}</p>
                <p className="phone__muted">{formatDateLong(PICKED_DAY)} · {tn('guests', 4)}</p>
                <div className="phone__times">
                  {TIMES.map((time, i) => (
                    <span key={time} className={`phone__time ${BUSY_TIMES.has(time) ? 'is-busy' : ''} ${time === '19:30' ? 'is-picked' : ''}`} style={{ animationDelay: `${i * 60}ms` }}>
                      {time}
                    </span>
                  ))}
                </div>
                <span className="phone__next">{t('Дальше')}</span>
              </>
            )}
            {scene === 2 && (
              <>
                <p className="phone__title">{t('Выберите столик')}</p>
                <div className="phone__floor">
                  {TABLES.map((tb, i) => (
                    <span
                      key={tb.id}
                      className={`phone__table ${tb.r ? 'is-round' : ''} ${tb.big ? 'is-big' : ''} ${tb.busy ? 'is-busy' : ''} ${tb.id === 5 ? 'is-picked' : ''}`}
                      style={{ left: `${tb.x}%`, top: `${tb.y}%`, animationDelay: `${i * 70}ms` }}
                    >
                      {tb.id}
                    </span>
                  ))}
                </div>
                <p className="phone__muted">{t('Столик {label}', { label: 5 })} · {t('зал')} · 4–{tn('seats', 6)}</p>
                <span className="phone__next">{t('Дальше')}</span>
              </>
            )}
            {scene === 3 && (
              <>
                <p className="phone__title">{t('Оплата картой')}</p>
                <div className="phone__card">
                  <small>{t('Номер карты')}</small>
                  <span className="num">{CARD.slice(0, typed)}<i className="phone__caret" /></span>
                </div>
                <div className="phone__sum"><span>{t('Депозит + 2 блюда')}</span><b className="num">208 000</b></div>
                <span className="phone__pay"><Lock /> {t('Оплатить')}</span>
              </>
            )}
            {scene === 4 && (
              <div className="phone__done">
                <span className="phone__check"><Check /></span>
                <p className="phone__title">{t('Столик забронирован')}</p>
                <p className="phone__muted">{formatWeekdayShort(PICKED_DAY)}, {formatDate(PICKED_DAY)} · 19:30 · {t('Столик {label}', { label: 5 })}</p>
                <span className="phone__code num">K7M2-9QXP</span>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="demo__steps" role="group" aria-label={t('Шаги примера брони')}>
        {SCENES.map((label, i) => (
          <button
            key={label}
            type="button"
            className={i === scene ? 'is-current' : ''}
            aria-pressed={i === scene}
            onClick={() => {
              setAuto(false);
              setScene(i);
            }}
          >
            <span className="num">{i + 1}</span> {t(label)}
          </button>
        ))}
      </div>
      <p className="demo__caption">
        {t('Пример интерфейса гостя.')}{' '}
        {!auto && (
          <button type="button" className="demo__replay" onClick={() => setAuto(true)}>{t('Запустить показ')}</button>
        )}
      </p>
    </div>
  );
}
