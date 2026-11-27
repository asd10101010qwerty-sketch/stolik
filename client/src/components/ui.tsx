import { type ReactNode, useId, cloneElement, isValidElement, type ReactElement } from 'react';
import { CircleAlert, LoaderCircle, Minus, Moon, Plus, Sun, Armchair } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BOOKING_STATUS_LABELS, type BookingStatus } from '@shared/types.ts';
import { STATUS_TONE } from '../lib/format.ts';
import { useTheme } from '../lib/theme.ts';
import { errorMessage } from '../lib/api.ts';
import { useI18n } from '../lib/i18n.tsx';

interface FieldProps {
  label: string;
  error?: string;
  hint?: string;
  children: ReactElement<Record<string, unknown>>;
  className?: string;
}

/** Связывает подпись, подсказку и ошибку с полем ввода (id, aria-describedby, aria-invalid). */
export function Field({ label, error, hint, children, className }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  const control = isValidElement(children)
    ? cloneElement(children, { id, 'aria-describedby': describedBy, 'aria-invalid': error ? true : undefined })
    : children;
  return (
    <div className={`field ${className ?? ''}`}>
      <label className="field__label" htmlFor={id}>{label}</label>
      {control}
      {hint && !error && <span id={hintId} className="field__hint">{hint}</span>}
      {error && (
        <span id={errorId} className="field__error" role="alert">
          <CircleAlert aria-hidden="true" />
          {error}
        </span>
      )}
    </div>
  );
}

export function Spinner({ label }: { label?: string }) {
  const { t } = useI18n();
  return (
    <div className="loading" role="status">
      <LoaderCircle aria-hidden="true" />
      <span>{label ?? t('Загрузка…')}</span>
    </div>
  );
}

export function ButtonSpinner() {
  return <LoaderCircle className="spin" aria-hidden="true" />;
}

export function Empty({ icon, title, children, action }: { icon: ReactNode; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <h3>{title}</h3>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function ErrorNotice({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useI18n();
  return (
    <div className="notice notice--danger" role="alert">
      <CircleAlert aria-hidden="true" />
      <div className="grow">
        <p>{errorMessage(error)}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn btn--sm" onClick={onRetry}>{t('Повторить')}</button>
      )}
    </div>
  );
}

export function StatusBadge({ status }: { status: BookingStatus }) {
  const { t } = useI18n();
  return <span className={`badge badge--${STATUS_TONE[status]}`}>{t(BOOKING_STATUS_LABELS[status])}</span>;
}

export function ThemeToggle() {
  const [theme, toggle] = useTheme();
  const { t } = useI18n();
  const label = theme === 'dark' ? t('Включить светлую тему') : t('Включить тёмную тему');
  return (
    <button type="button" className="btn btn--ghost btn--icon theme-toggle" onClick={toggle} aria-label={label} title={label}>
      {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </button>
  );
}

export function Logo({ to = '/' }: { to?: string }) {
  const { t } = useI18n();
  return (
    <Link to={to} className="logo" aria-label={t('Stolik — на главную')}>
      <span className="logo__mark" aria-hidden="true"><Armchair /></span>
      Stolik
    </Link>
  );
}

interface StepperProps {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  label: string;
  small?: boolean;
}

export function Stepper({ value, min, max, onChange, label, small }: StepperProps) {
  const { t } = useI18n();
  return (
    <div className={`stepper ${small ? 'stepper--sm' : ''}`} role="group" aria-label={label}>
      <button type="button" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label={t('Меньше')}>
        <Minus aria-hidden="true" />
      </button>
      <output aria-live="polite">{value}</output>
      <button type="button" onClick={() => onChange(value + 1)} disabled={value >= max} aria-label={t('Больше')}>
        <Plus aria-hidden="true" />
      </button>
    </div>
  );
}
