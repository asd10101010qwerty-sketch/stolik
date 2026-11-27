import { Copy, Download, ExternalLink, Printer } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useAsync } from '../../lib/useAsync.ts';
import { useSession } from '../../lib/session.tsx';
import { ErrorNotice, Spinner } from '../../components/ui.tsx';
import { useToast } from '../../components/Toast.tsx';
import { PageHead } from './AdminLayout.tsx';
import { useDocumentTitle } from '../../lib/useDocumentTitle.ts';
import { useI18n } from '../../lib/i18n.tsx';

export function QrPage() {
  const { t } = useI18n();
  useDocumentTitle(t('QR-код — Stolik'));
  const toast = useToast();
  const { user } = useSession();
  const qr = useAsync((signal) => api.get<{ url: string }>('/api/admin/qr', signal), []);

  const copy = async () => {
    if (!qr.data) return;
    try {
      await navigator.clipboard.writeText(qr.data.url);
      toast.success(t('Ссылка скопирована'));
    } catch {
      toast.error(t('Не удалось скопировать. Выделите ссылку вручную.'));
    }
  };

  return (
    <div className="stack-lg">
      <PageHead title={t('QR-код')} description={t('Код открывает страницу, где гость может только забронировать столик.')} />
      {qr.error != null && <ErrorNotice error={qr.error} onRetry={qr.reload} />}
      {qr.loading && <Spinner />}
      {qr.data && (
        <div className="qr-layout">
          {/* Эта карточка печатается: остальная страница скрыта стилями для печати */}
          <section className="qr-card" aria-label={t('Карточка с QR-кодом для печати')}>
            <p className="qr-card__kicker">{t('Забронировать столик')}</p>
            <h2 className="qr-card__name">{user!.restaurant.name}</h2>
            <img className="qr-card__code" src="/api/admin/qr.svg" alt={t('QR-код со ссылкой {url}', { url: qr.data.url })} width={260} height={260} />
            <p className="qr-card__hint">{t('Наведите камеру телефона на код')}</p>
            <p className="qr-card__url">{qr.data.url.replace(/^https?:\/\//, '')}</p>
          </section>

          <section className="panel stack qr-actions">
            <div className="field">
              <span className="field__label">{t('Ссылка на страницу брони')}</span>
              <div className="input-group">
                <input className="input" readOnly value={qr.data.url} onFocus={(e) => e.currentTarget.select()} aria-label={t('Ссылка на страницу брони')} />
              </div>
            </div>
            <div className="row">
              <button type="button" className="btn" onClick={copy}><Copy aria-hidden="true" />{t('Скопировать')}</button>
              <a className="btn" href={qr.data.url} target="_blank" rel="noreferrer"><ExternalLink aria-hidden="true" />{t('Открыть')}</a>
            </div>
            <div className="row">
              <a className="btn btn--primary" href="/api/admin/qr.png?size=1500&download=1" download><Download aria-hidden="true" />{t('Скачать PNG')}</a>
              <a className="btn" href="/api/admin/qr.svg" download={`qr-${user!.restaurant.slug}.svg`}><Download aria-hidden="true" />{t('SVG для типографии')}</a>
              <button type="button" className="btn" onClick={() => window.print()}><Printer aria-hidden="true" />{t('Распечатать карточку')}</button>
            </div>
            <p className="muted small">{t('Поставьте карточку у входа и на столах, добавьте код в соцсети и на визитки. Ссылка не меняется, если вы меняете меню или столы.')}</p>
          </section>
        </div>
      )}
    </div>
  );
}
