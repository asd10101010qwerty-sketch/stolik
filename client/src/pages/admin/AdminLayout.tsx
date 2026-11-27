import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Armchair, CalendarDays, ExternalLink, LayoutDashboard, LogOut, Menu as MenuIcon, QrCode, Settings, Utensils, Wallet, X,
} from 'lucide-react';
import { useSession } from '../../lib/session.tsx';
import { Logo, Spinner, ThemeToggle } from '../../components/ui.tsx';
import { useToast } from '../../components/Toast.tsx';
import { errorMessage } from '../../lib/api.ts';
import { LanguageSwitcher, useI18n } from '../../lib/i18n.tsx';
import { msg } from '@shared/i18n/index.ts';
import { BillingPage } from './BillingPage.tsx';

const NAV = [
  { to: '/admin', label: msg('Обзор'), icon: LayoutDashboard, end: true },
  { to: '/admin/bookings', label: msg('Брони'), icon: CalendarDays },
  { to: '/admin/tables', label: msg('Столы и зал'), icon: Armchair },
  { to: '/admin/menu', label: msg('Меню'), icon: Utensils },
  { to: '/admin/qr', label: msg('QR-код'), icon: QrCode },
  { to: '/admin/settings', label: msg('Настройки'), icon: Settings },
  { to: '/admin/billing', label: msg('Подписка'), icon: Wallet },
];

export function AdminLayout() {
  const { user, checking, logout } = useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const { t, tn } = useI18n();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => setMenuOpen(false), [location.pathname]);

  if (checking) return <div className="page-loading"><Spinner /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  const sub = user.subscription;
  const expired = sub.state === 'expired';
  const onBilling = location.pathname.startsWith('/admin/billing');

  const doLogout = async () => {
    try {
      await logout();
      navigate('/login', { replace: true });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className={`admin ${menuOpen ? 'is-menu-open' : ''}`}>
      <a href="#admin-main" className="skip-link">{t('К содержимому')}</a>
      <aside className="admin-side" aria-label={t('Разделы')}>
        <div className="admin-side__top">
          <Logo to="/admin" />
          <button type="button" className="btn btn--ghost btn--icon admin-side__close" onClick={() => setMenuOpen(false)} aria-label={t('Закрыть меню')}>
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="admin-venue">
          <span className="section-title">{t('Ресторан')}</span>
          <strong>{user.restaurant.name}</strong>
          <a href={`/r/${user.restaurant.slug}`} target="_blank" rel="noreferrer" className="small">
            {t('Страница брони')} <ExternalLink aria-hidden="true" width={14} height={14} />
          </a>
        </div>
        <nav className="admin-nav">
          {NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => (isActive ? 'is-active' : '')}>
              <Icon aria-hidden="true" />
              {t(label)}
              {to === '/admin/billing' && sub.state === 'trial' && <span className="admin-nav__tag num">{t('{n} дн.', { n: sub.daysLeft })}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="admin-side__bottom">
          <div className="admin-user">
            <span className="small">{user.name}</span>
            <span className="muted small">{user.email}</span>
          </div>
          <LanguageSwitcher />
          <div className="row">
            <ThemeToggle />
            <button type="button" className="btn btn--ghost btn--sm" onClick={doLogout}>
              <LogOut aria-hidden="true" /> {t('Выйти')}
            </button>
          </div>
        </div>
      </aside>
      <div className="admin-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />

      <div className="admin-body">
        <header className="admin-topbar">
          <button type="button" className="btn btn--ghost btn--icon" onClick={() => setMenuOpen(true)} aria-label={t('Открыть меню')} aria-expanded={menuOpen}>
            <MenuIcon aria-hidden="true" />
          </button>
          <span className="admin-topbar__name">{user.restaurant.name}</span>
          <LanguageSwitcher compact />
          <ThemeToggle />
        </header>

        {sub.state === 'trial' && sub.daysLeft <= 7 && (
          <div className="admin-banner admin-banner--warning" role="status">
            {t('Пробный период заканчивается через {days}.', { days: tn('days', sub.daysLeft) })}{' '}
            <Link to="/admin/billing">{t('Подробнее о подписке')}</Link>
          </div>
        )}
        {expired && (
          <div className="admin-banner admin-banner--danger" role="alert">
            {t('Пробный период закончился. Онлайн-бронь для гостей приостановлена, панель закрыта до оплаты подписки.')}
          </div>
        )}

        <main id="admin-main" className="admin-main">
          <div key={location.pathname} className="admin-page">{expired && !onBilling ? <BillingPage /> : <Outlet />}</div>
        </main>
      </div>
    </div>
  );
}

export function PageHead({ title, children, description }: { title: string; description?: string; children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div className="page-head__text">
        <h1>{title}</h1>
        {description && <p className="muted">{description}</p>}
      </div>
      {children && <div className="page-head__actions">{children}</div>}
    </div>
  );
}
