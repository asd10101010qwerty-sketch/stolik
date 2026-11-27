import { Component, type ReactNode, Suspense, lazy } from 'react';
import { Route, Routes } from 'react-router-dom';
import { NotFound } from './components/NotFound.tsx';
import { Spinner } from './components/ui.tsx';

// Админ-панель грузится отдельным файлом: гостю, открывшему бронь по QR, она не нужна
const AdminRoutes = lazy(() => import('./pages/admin/AdminRoutes.tsx'));
import { Landing } from './pages/Landing.tsx';
import { LoginPage, RegisterPage } from './pages/Auth.tsx';
import { BookingPage } from './pages/booking/BookingPage.tsx';
import { PaymentPage } from './pages/booking/PaymentPage.tsx';
import { BookingStatusPage } from './pages/booking/BookingStatusPage.tsx';
import { useI18n } from './lib/i18n.tsx';

function ErrorFallback() {
  const { t } = useI18n();
  return (
    <main className="not-found">
      <h1>{t('Что-то пошло не так')}</h1>
      <p className="muted">{t('Обновите страницу. Если ошибка повторится, попробуйте позже.')}</p>
      <div><button type="button" className="btn btn--primary" onClick={() => window.location.reload()}>{t('Обновить')}</button></div>
    </main>
  );
}

/** Ловит ошибки отрисовки, чтобы вместо белого экрана было понятное сообщение. */
class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    if (this.state.failed) {
      return <ErrorFallback />;
    }
    return this.props.children;
  }
}

export function App() {
  return (
    <ErrorBoundary>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/r/:slug" element={<BookingPage />} />
        <Route path="/b/:token" element={<BookingStatusPage />} />
        <Route path="/b/:token/pay" element={<PaymentPage />} />
        <Route path="/admin/*" element={<Suspense fallback={<div className="page-loading"><Spinner /></div>}><AdminRoutes /></Suspense>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </ErrorBoundary>
  );
}
