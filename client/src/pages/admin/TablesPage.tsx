import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Armchair, Move, Pencil, Plus } from 'lucide-react';
import type { DiningTable, TableShape } from '@shared/types.ts';
import { api, errorMessage, fieldErrors } from '../../lib/api.ts';
import { useAsync } from '../../lib/useAsync.ts';
import { ButtonSpinner, Empty, ErrorNotice, Field, Spinner } from '../../components/ui.tsx';
import { ConfirmDialog, Dialog } from '../../components/Dialog.tsx';
import { FloorPlan } from '../../components/FloorPlan.tsx';
import { useToast } from '../../components/Toast.tsx';
import { PageHead } from './AdminLayout.tsx';
import { useDocumentTitle } from '../../lib/useDocumentTitle.ts';
import { useI18n } from '../../lib/i18n.tsx';
import { msg } from '@shared/i18n/index.ts';

type Draft = Omit<DiningTable, 'id'> & { id?: number };

const SHAPES: { value: TableShape; label: string }[] = [
  { value: 'round', label: msg('Круглый') },
  { value: 'square', label: msg('Квадратный') },
  { value: 'rect', label: msg('Прямоугольный') },
];

export function TablesPage() {
  const { t, tn, lang } = useI18n();
  useDocumentTitle(t('Столы и зал — Stolik'));
  const toast = useToast();
  const location = useLocation();
  const welcome = (location.state as { welcome?: boolean } | null)?.welcome;
  const tables = useAsync((signal) => api.get<DiningTable[]>('/api/admin/tables', signal), []);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [toDelete, setToDelete] = useState<DiningTable | null>(null);

  const list = tables.data ?? [];

  const newDraft = (): Draft => {
    const nextNumber = list.reduce((m, tbl) => Math.max(m, Number(tbl.label) || 0), 0) + 1;
    return { label: String(nextNumber), seatsMin: 1, seatsMax: 4, zone: '', shape: 'square', x: 50, y: 50, active: true };
  };

  const move = async (tbl: DiningTable, x: number, y: number) => {
    try {
      await api.patch(`/api/admin/tables/${tbl.id}/position`, { x, y });
      tables.setData((prev) => prev?.map((p) => (p.id === tbl.id ? { ...p, x, y } : p)));
    } catch (err) {
      toast.error(errorMessage(err));
      tables.reload();
    }
  };

  const remove = async () => {
    if (!toDelete) return;
    try {
      await api.del(`/api/admin/tables/${toDelete.id}`);
      tables.setData((prev) => prev?.filter((p) => p.id !== toDelete.id));
      toast.success(t('Столик {label} удалён', { label: toDelete.label }));
      setToDelete(null);
      setDraft(null);
    } catch (err) {
      toast.error(errorMessage(err));
      setToDelete(null);
    }
  };

  return (
    <div className="stack-lg">
      <PageHead title={t('Столы и зал')} description={t('Гости видят этот план, когда выбирают столик.')}>
        <button type="button" className="btn btn--primary" onClick={() => setDraft(newDraft())}>
          <Plus aria-hidden="true" /> {t('Добавить столик')}
        </button>
      </PageHead>

      {welcome && list.length === 0 && (
        <div className="notice notice--success" role="status">
          <Armchair aria-hidden="true" />
          <div>
            <p><strong>{t('Ресторан создан, пробный период — {days}.', { days: tn('days', 30) })}</strong></p>
            <p>{t('Начните со столиков: без них гости не смогут бронировать. Потом добавьте меню и распечатайте QR-код.')}</p>
          </div>
        </div>
      )}

      {tables.error != null && <ErrorNotice error={tables.error} onRetry={tables.reload} />}
      {tables.loading && !tables.data ? <Spinner /> : list.length === 0 ? (
        <Empty icon={<Armchair aria-hidden="true" />} title={t('Столиков пока нет')} action={
          <button type="button" className="btn btn--primary" onClick={() => setDraft(newDraft())}><Plus aria-hidden="true" />{t('Добавить первый столик')}</button>
        }>
          {t('Добавьте столики с количеством мест — и расставьте их на плане зала.')}
        </Empty>
      ) : (
        <div className="tables-layout">
          <section className="panel stack">
            <p className="muted small hint-line"><Move aria-hidden="true" width={16} height={16} /> {t('Перетащите столик, чтобы передвинуть. Нажмите — чтобы изменить. С клавиатуры: Tab и стрелки.')}</p>
            <FloorPlan tables={list} mode="edit" selectedId={draft?.id ?? null} onSelect={(tbl) => setDraft({ ...tbl })} onMove={move} />
          </section>
          <section className="panel">
            <div className="table-wrap table-wrap--flat">
              <table className="data-table">
                <thead><tr><th>№</th><th>{t('Мест')}</th><th>{t('Зона')}</th><th>{t('Статус')}</th><th><span className="visually-hidden">{t('Действия')}</span></th></tr></thead>
                <tbody>
                  {list.map((tbl) => (
                    <tr key={tbl.id}>
                      <td><strong>{tbl.label}</strong></td>
                      <td className="num">{tbl.seatsMin}–{tbl.seatsMax}</td>
                      <td>{tbl.zone || <span className="muted">—</span>}</td>
                      <td>{tbl.active ? <span className="badge badge--success">{t('Доступен')}</span> : <span className="badge badge--muted">{t('Отключён')}</span>}</td>
                      <td className="right">
                        <button type="button" className="btn btn--ghost btn--sm btn--icon" onClick={() => setDraft({ ...tbl })} aria-label={t('Изменить столик {label}', { label: tbl.label })}>
                          <Pencil aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {draft && (
        <TableDialog
          draft={draft}
          onClose={() => setDraft(null)}
          onDelete={draft.id ? () => setToDelete(list.find((tbl) => tbl.id === draft.id) ?? null) : undefined}
          onSaved={(saved) => {
            tables.setData((prev) => {
              const rest = (prev ?? []).filter((p) => p.id !== saved.id);
              return [...rest, saved].sort((a, b) => a.label.localeCompare(b.label, lang, { numeric: true }));
            });
            toast.success(draft.id ? t('Столик сохранён') : t('Столик {label} добавлен', { label: saved.label }));
            setDraft(null);
          }}
        />
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title={t('Удалить столик {label}?', { label: toDelete?.label ?? '' })}
        message={t('Прошлые брони сохранятся в истории. Если на столик есть предстоящие брони, удалить не получится — его можно отключить.')}
        confirmLabel={t('Удалить')}
        danger
        onConfirm={remove}
        onClose={() => setToDelete(null)}
      />
    </div>
  );
}

function TableDialog({ draft, onClose, onSaved, onDelete }: {
  draft: Draft;
  onClose: () => void;
  onSaved: (t: DiningTable) => void;
  onDelete?: () => void;
}) {
  const { t } = useI18n();
  const [form, setForm] = useState(draft);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const num = (v: string) => Math.max(0, Math.min(50, Math.floor(Number(v) || 0)));

  const save = async () => {
    const e: Record<string, string> = {};
    if (!form.label.trim()) e.label = t('Укажите номер');
    if (form.seatsMin < 1) e.seatsMin = t('Минимум 1');
    if (form.seatsMax < form.seatsMin) e.seatsMax = t('Не меньше минимума');
    setErrors(e);
    if (Object.keys(e).length || busy) return;
    setBusy(true);
    setError(null);
    const { id, ...body } = form;
    try {
      const saved = id
        ? await api.put<DiningTable>(`/api/admin/tables/${id}`, body)
        : await api.post<DiningTable>('/api/admin/tables', body);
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
      title={draft.id ? t('Столик {label}', { label: draft.label }) : t('Новый столик')}
      onClose={onClose}
      onSubmit={save}
      footer={
        <>
          {onDelete && <button type="button" className="btn btn--danger" onClick={onDelete} style={{ marginRight: 'auto' }}>{t('Удалить')}</button>}
          <button type="button" className="btn" onClick={onClose}>{t('Отмена')}</button>
          <button type="submit" className="btn btn--primary" disabled={busy}>{busy && <ButtonSpinner />}{t('Сохранить')}</button>
        </>
      }
    >
      <div className="grid-2">
        <Field label={t('Номер или название')} error={errors.label}>
          <input className="input" value={form.label} maxLength={20} onChange={(e) => setForm({ ...form, label: e.target.value })} />
        </Field>
        <Field label={t('Зона')} hint={t('Например: зал, терраса, у окна')} error={errors.zone}>
          <input className="input" value={form.zone} maxLength={40} onChange={(e) => setForm({ ...form, zone: e.target.value })} />
        </Field>
      </div>
      <div className="grid-2">
        <Field label={t('Мест от')} error={errors.seatsMin}>
          <input className="input" type="number" inputMode="numeric" min={1} max={50} value={form.seatsMin} onChange={(e) => setForm({ ...form, seatsMin: num(e.target.value) })} />
        </Field>
        <Field label={t('Мест до')} error={errors.seatsMax}>
          <input className="input" type="number" inputMode="numeric" min={1} max={50} value={form.seatsMax} onChange={(e) => setForm({ ...form, seatsMax: num(e.target.value) })} />
        </Field>
      </div>
      <fieldset className="fieldset">
        <legend className="field__label">{t('Форма на плане')}</legend>
        <div className="segmented">
          {SHAPES.map((s) => (
            <button key={s.value} type="button" aria-pressed={form.shape === s.value} onClick={() => setForm({ ...form, shape: s.value })}>{t(s.label)}</button>
          ))}
        </div>
      </fieldset>
      <label className="check">
        <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
        {t('Доступен для онлайн-брони')}
      </label>
      {error && <div className="notice notice--danger" role="alert"><p>{error}</p></div>}
    </Dialog>
  );
}
