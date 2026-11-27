import { useState } from 'react';
import { Pencil, Plus, Trash2, Utensils } from 'lucide-react';
import type { Dish, MenuCategory } from '@shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import { useAsync } from '../../lib/useAsync.ts';
import { useSession } from '../../lib/session.tsx';
import { formatMoney, moneyInputValue, parseMoneyInput } from '../../lib/format.ts';
import { ButtonSpinner, Empty, ErrorNotice, Field, Spinner } from '../../components/ui.tsx';
import { ConfirmDialog, Dialog } from '../../components/Dialog.tsx';
import { useToast } from '../../components/Toast.tsx';
import { PageHead } from './AdminLayout.tsx';
import { useDocumentTitle } from '../../lib/useDocumentTitle.ts';
import { useI18n } from '../../lib/i18n.tsx';

interface Menu {
  categories: MenuCategory[];
  dishes: Dish[];
}

type DishDraft = Omit<Dish, 'id'> & { id?: number };

export function MenuPage() {
  const { t } = useI18n();
  useDocumentTitle(t('Меню — Stolik'));
  const toast = useToast();
  const { user } = useSession();
  const currency = user!.restaurant.currency;
  const menu = useAsync((signal) => api.get<Menu>('/api/admin/menu', signal), []);
  const [dishDraft, setDishDraft] = useState<DishDraft | null>(null);
  const [categoryDraft, setCategoryDraft] = useState<Partial<MenuCategory> | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'dish' | 'category'; id: number; name: string } | null>(null);
  const [toggling, setToggling] = useState<number | null>(null);

  const data = menu.data;
  const groups = data ? [
    ...data.categories.map((c) => ({ category: c as MenuCategory | null, items: data.dishes.filter((d) => d.categoryId === c.id) })),
    { category: null, items: data.dishes.filter((d) => d.categoryId === null) },
  ].filter((g) => g.category !== null || g.items.length > 0) : [];

  const toggleAvailable = async (d: Dish) => {
    setToggling(d.id);
    try {
      const { id, ...body } = d;
      const saved = await api.put<Dish>(`/api/admin/menu/dishes/${id}`, { ...body, available: !d.available, imageUrl: d.imageUrl ?? '' });
      menu.setData((m) => m && { ...m, dishes: m.dishes.map((x) => (x.id === saved.id ? saved : x)) });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setToggling(null);
    }
  };

  const doDelete = async () => {
    if (!confirm) return;
    try {
      if (confirm.kind === 'dish') {
        await api.del(`/api/admin/menu/dishes/${confirm.id}`);
        menu.setData((m) => m && { ...m, dishes: m.dishes.filter((x) => x.id !== confirm.id) });
      } else {
        await api.del(`/api/admin/menu/categories/${confirm.id}`);
        menu.setData((m) => m && {
          categories: m.categories.filter((c) => c.id !== confirm.id),
          dishes: m.dishes.map((d) => (d.categoryId === confirm.id ? { ...d, categoryId: null } : d)),
        });
      }
      toast.success(t('«{name}» удалено', { name: confirm.name }));
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setConfirm(null);
    }
  };

  const newDish = (categoryId: number | null): DishDraft => ({
    categoryId, name: '', description: '', price: 0, imageUrl: null, available: true, sort: 0,
  });

  return (
    <div className="stack-lg">
      <PageHead title={t('Меню')} description={t('Гости могут заказать эти блюда заранее при бронировании.')}>
        <button type="button" className="btn" onClick={() => setCategoryDraft({ name: '', sort: data?.categories.length ?? 0 })}>
          <Plus aria-hidden="true" /> {t('Раздел')}
        </button>
        <button type="button" className="btn btn--primary" onClick={() => setDishDraft(newDish(data?.categories[0]?.id ?? null))}>
          <Plus aria-hidden="true" /> {t('Блюдо')}
        </button>
      </PageHead>

      {menu.error != null && <ErrorNotice error={menu.error} onRetry={menu.reload} />}
      {menu.loading && !data ? <Spinner /> : data && (data.dishes.length === 0 && data.categories.length === 0 ? (
        <Empty icon={<Utensils aria-hidden="true" />} title={t('Меню пустое')} action={
          <button type="button" className="btn btn--primary" onClick={() => setDishDraft(newDish(null))}><Plus aria-hidden="true" />{t('Добавить блюдо')}</button>
        }>
          {t('Меню необязательно: без него гости просто бронируют столик.')}
        </Empty>
      ) : (
        <div className="stack-lg">
          {groups.map(({ category, items }) => (
            <section key={category?.id ?? 'none'} className="panel stack">
              <div className="row">
                <h2 className="panel__title grow">{category?.name ?? t('Без раздела')}</h2>
                {category && (
                  <>
                    <button type="button" className="btn btn--ghost btn--sm btn--icon" aria-label={t('Переименовать раздел «{name}»', { name: category.name })} onClick={() => setCategoryDraft(category)}>
                      <Pencil aria-hidden="true" />
                    </button>
                    <button type="button" className="btn btn--ghost btn--sm btn--icon" aria-label={t('Удалить раздел «{name}»', { name: category.name })} onClick={() => setConfirm({ kind: 'category', id: category.id, name: category.name })}>
                      <Trash2 aria-hidden="true" />
                    </button>
                  </>
                )}
                <button type="button" className="btn btn--sm" onClick={() => setDishDraft(newDish(category?.id ?? null))}>
                  <Plus aria-hidden="true" /> {t('Блюдо')}
                </button>
              </div>
              {items.length === 0 ? <p className="muted small">{t('В разделе пока нет блюд.')}</p> : (
                <ul className="admin-dishes">
                  {items.map((d) => (
                    <li key={d.id} className={d.available ? '' : 'is-off'}>
                      <div className="grow">
                        <div className="admin-dishes__name">{d.name}</div>
                        {d.description && <div className="muted small">{d.description}</div>}
                      </div>
                      <span className="num admin-dishes__price">{formatMoney(d.price, currency)}</span>
                      <label className="check small">
                        <input type="checkbox" checked={d.available} disabled={toggling === d.id} onChange={() => toggleAvailable(d)} />
                        {t('В наличии')}
                      </label>
                      <div className="row admin-dishes__actions">
                        <button type="button" className="btn btn--ghost btn--sm btn--icon" aria-label={t('Изменить «{name}»', { name: d.name })} onClick={() => setDishDraft({ ...d })}>
                          <Pencil aria-hidden="true" />
                        </button>
                        <button type="button" className="btn btn--ghost btn--sm btn--icon" aria-label={t('Удалить «{name}»', { name: d.name })} onClick={() => setConfirm({ kind: 'dish', id: d.id, name: d.name })}>
                          <Trash2 aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      ))}

      {dishDraft && data && (
        <DishDialog
          draft={dishDraft}
          categories={data.categories}
          currency={currency}
          onClose={() => setDishDraft(null)}
          onSaved={(saved) => {
            menu.setData((m) => m && { ...m, dishes: [...m.dishes.filter((x) => x.id !== saved.id), saved].sort((a, b) => a.sort - b.sort || a.id - b.id) });
            toast.success(dishDraft.id ? t('Блюдо сохранено') : t('Блюдо добавлено'));
            setDishDraft(null);
          }}
        />
      )}
      {categoryDraft && (
        <CategoryDialog
          draft={categoryDraft}
          onClose={() => setCategoryDraft(null)}
          onSaved={(saved) => {
            menu.setData((m) => m && { ...m, categories: [...m.categories.filter((c) => c.id !== saved.id), saved].sort((a, b) => a.sort - b.sort || a.id - b.id) });
            setCategoryDraft(null);
          }}
        />
      )}
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.kind === 'category' ? t('Удалить раздел?') : t('Удалить блюдо?')}
        message={confirm?.kind === 'category'
          ? t('Раздел «{name}» будет удалён, его блюда останутся в меню без раздела.', { name: confirm.name })
          : t('«{name}» исчезнет из меню. В прошлых бронях название сохранится.', { name: confirm?.name ?? '' })}
        confirmLabel={t('Удалить')}
        danger
        onConfirm={doDelete}
        onClose={() => setConfirm(null)}
      />
    </div>
  );
}

function DishDialog({ draft, categories, currency, onClose, onSaved }: {
  draft: DishDraft;
  categories: MenuCategory[];
  currency: string;
  onClose: () => void;
  onSaved: (d: Dish) => void;
}) {
  const { t } = useI18n();
  const [form, setForm] = useState({ ...draft, priceText: draft.id ? moneyInputValue(draft.price) : '', imageText: draft.imageUrl ?? '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const e: Record<string, string> = {};
    const price = parseMoneyInput(form.priceText);
    if (!form.name.trim()) e.name = t('Укажите название');
    if (price === null) e.price = t('Введите сумму числом');
    if (form.imageText && !form.imageText.startsWith('https://')) e.imageUrl = t('Ссылка должна начинаться с https://');
    setErrors(e);
    if (Object.keys(e).length || busy || price === null) return;
    setBusy(true);
    setError(null);
    const body = {
      categoryId: form.categoryId, name: form.name, description: form.description, price,
      imageUrl: form.imageText.trim(), available: form.available, sort: form.sort,
    };
    try {
      const saved = draft.id
        ? await api.put<Dish>(`/api/admin/menu/dishes/${draft.id}`, body)
        : await api.post<Dish>('/api/admin/menu/dishes', body);
      onSaved(saved);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      title={draft.id ? t('Изменить блюдо') : t('Новое блюдо')}
      onClose={onClose}
      onSubmit={save}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>{t('Отмена')}</button>
          <button type="submit" className="btn btn--primary" disabled={busy}>{busy && <ButtonSpinner />}{t('Сохранить')}</button>
        </>
      }
    >
      <Field label={t('Название')} error={errors.name}>
        <input className="input" value={form.name} maxLength={100} onChange={(e) => setForm({ ...form, name: e.target.value })} />
      </Field>
      <div className="grid-2">
        <Field label={t('Цена, {currency}', { currency })} error={errors.price}>
          <input className="input num" inputMode="decimal" value={form.priceText} placeholder="0" onChange={(e) => setForm({ ...form, priceText: e.target.value })} />
        </Field>
        <Field label={t('Раздел')} error={errors.categoryId}>
          <select className="select" value={form.categoryId ?? ''} onChange={(e) => setForm({ ...form, categoryId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">{t('Без раздела')}</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      </div>
      <Field label={t('Описание')} hint={t('Состав или вес, необязательно')} error={errors.description}>
        <textarea className="textarea" value={form.description} maxLength={400} onChange={(e) => setForm({ ...form, description: e.target.value })} />
      </Field>
      <Field label={t('Ссылка на фото')} hint={t('Необязательно. Адрес картинки, начинающийся с https://')} error={errors.imageUrl}>
        <input className="input" type="url" value={form.imageText} maxLength={500} placeholder="https://" onChange={(e) => setForm({ ...form, imageText: e.target.value })} />
      </Field>
      <label className="check">
        <input type="checkbox" checked={form.available} onChange={(e) => setForm({ ...form, available: e.target.checked })} />
        {t('В наличии — показывать гостям')}
      </label>
      {error && <div className="notice notice--danger" role="alert"><p>{error}</p></div>}
    </Dialog>
  );
}

function CategoryDialog({ draft, onClose, onSaved }: { draft: Partial<MenuCategory>; onClose: () => void; onSaved: (c: MenuCategory) => void }) {
  const { t } = useI18n();
  const [name, setName] = useState(draft.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!name.trim()) {
      setError(t('Укажите название'));
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const body = { name, sort: draft.sort ?? 0 };
      const saved = draft.id
        ? await api.put<MenuCategory>(`/api/admin/menu/categories/${draft.id}`, body)
        : await api.post<MenuCategory>('/api/admin/menu/categories', body);
      onSaved(saved);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      title={draft.id ? t('Переименовать раздел') : t('Новый раздел меню')}
      onClose={onClose}
      onSubmit={save}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>{t('Отмена')}</button>
          <button type="submit" className="btn btn--primary" disabled={busy}>{busy && <ButtonSpinner />}{t('Сохранить')}</button>
        </>
      }
    >
      <Field label={t('Название')} hint={t('Например: Салаты, Горячее, Напитки')} error={error ?? undefined}>
        <input className="input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      </Field>
    </Dialog>
  );
}
