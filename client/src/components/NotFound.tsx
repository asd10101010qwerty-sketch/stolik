import { Link } from 'react-router-dom';
import { useI18n } from '../lib/i18n.tsx';

export function NotFound() {
  const { t } = useI18n();
  return (
    <main className="not-found">
      <span className="not-found__code">404</span>
      <h1>{t('Страница не найдена')}</h1>
      <p className="muted">{t('Возможно, ссылка устарела или в ней опечатка.')}</p>
      <div><Link className="btn" to="/">{t('На главную')}</Link></div>
    </main>
  );
}
