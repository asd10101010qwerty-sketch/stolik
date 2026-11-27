import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { ButtonSpinner } from './ui.tsx';
import { useI18n } from '../lib/i18n.tsx';

interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** Если задан, тело становится формой: Enter отправляет её. */
  onSubmit?: (e: FormEvent<HTMLFormElement>) => void;
}

/** Модальное окно на нативном <dialog>: ловушка фокуса, Esc и возврат фокуса работают браузерно. */
export function Dialog({ open, title, onClose, children, footer, wide, onSubmit }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const { t } = useI18n();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const content = (
    <>
      <div className="dialog__head">
        <h2>{title}</h2>
        <button type="button" className="btn btn--ghost btn--icon btn--sm" onClick={onClose} aria-label={t('Закрыть')}>
          <X aria-hidden="true" />
        </button>
      </div>
      <div className="dialog__body">{children}</div>
      {footer && <div className="dialog__foot">{footer}</div>}
    </>
  );

  return (
    <dialog
      ref={ref}
      className={`dialog ${wide ? 'dialog--wide' : ''}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        // Клик по подложке закрывает окно
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (onSubmit ? (
        <form className="dialog__inner" onSubmit={(e) => { e.preventDefault(); onSubmit(e); }} noValidate>{content}</form>
      ) : (
        <div className="dialog__inner">{content}</div>
      ))}
    </dialog>
  );
}

interface ConfirmProps {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
  onClose: () => void;
}

export function ConfirmDialog({ open, title, message, confirmLabel, danger, onConfirm, onClose }: ConfirmProps) {
  const [busy, setBusy] = useState(false);
  const { t } = useI18n();
  return (
    <Dialog
      open={open}
      title={title}
      onClose={() => !busy && onClose()}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={busy}>{t('Отмена')}</button>
          <button
            type="button"
            className={`btn ${danger ? 'btn--danger-solid' : 'btn--primary'}`}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onConfirm();
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy && <ButtonSpinner />}
            {confirmLabel}
          </button>
        </>
      }
    >
      <div className="small">{message}</div>
    </Dialog>
  );
}
