import { useState } from 'react';
import { Utensils } from 'lucide-react';
import type { Dish, MenuCategory } from '@shared/types.ts';
import { formatMoney } from '../../lib/format.ts';
import { Stepper } from '../../components/ui.tsx';
import { useI18n } from '../../lib/i18n.tsx';

interface MenuPickerProps {
  categories: MenuCategory[];
  dishes: Dish[];
  cart: Record<number, number>;
  currency: string;
  onChange: (dishId: number, qty: number) => void;
}

export function MenuPicker({ categories, dishes, cart, currency, onChange }: MenuPickerProps) {
  const { t } = useI18n();
  const groups = [
    ...categories.map((c) => ({ key: `c${c.id}`, name: c.name, items: dishes.filter((d) => d.categoryId === c.id) })),
    { key: 'other', name: t('Другое'), items: dishes.filter((d) => d.categoryId === null || !categories.some((c) => c.id === d.categoryId)) },
  ].filter((g) => g.items.length > 0);
  const [active, setActive] = useState(groups[0]?.key ?? '');

  return (
    <div className="menu-picker">
      {groups.length > 1 && (
        <nav className="menu-tabs" aria-label={t('Разделы меню')}>
          {groups.map((g) => (
            <a
              key={g.key}
              href={`#menu-${g.key}`}
              className={active === g.key ? 'is-active' : ''}
              onClick={() => setActive(g.key)}
            >
              {g.name}
            </a>
          ))}
        </nav>
      )}
      {groups.map((g) => (
        <section key={g.key} id={`menu-${g.key}`} className="menu-group" aria-label={g.name}>
          <h3>{g.name}</h3>
          <ul className="dish-list">
            {g.items.map((d) => {
              const qty = cart[d.id] ?? 0;
              return (
                <li key={d.id} className={`dish ${qty > 0 ? 'is-picked' : ''}`}>
                  <DishImage src={d.imageUrl} alt={d.name} />
                  <div className="dish__body">
                    <div className="dish__name">{d.name}</div>
                    {d.description && <p className="dish__desc">{d.description}</p>}
                    <div className="dish__price num">{formatMoney(d.price, currency)}</div>
                  </div>
                  <div className="dish__action">
                    {qty === 0 ? (
                      <button type="button" className="btn btn--sm" onClick={() => onChange(d.id, 1)} aria-label={t('Добавить «{name}»', { name: d.name })}>
                        {t('Добавить')}
                      </button>
                    ) : (
                      <Stepper small value={qty} min={0} max={50} onChange={(v) => onChange(d.id, v)} label={t('Количество «{name}»', { name: d.name })} />
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

function DishImage({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className="dish__img dish__img--empty" aria-hidden="true">
        <Utensils />
      </div>
    );
  }
  return <img className="dish__img" src={src} alt={alt} loading="lazy" width={72} height={72} onError={() => setFailed(true)} />;
}
