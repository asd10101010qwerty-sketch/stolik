import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import '@fontsource-variable/literata';
import '@fontsource-variable/golos-text';
import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';
import './styles/booking.css';
import './styles/admin.css';
import './styles/landing.css';
import { applyTheme } from './lib/theme.ts';
import { SessionProvider } from './lib/session.tsx';
import { I18nProvider } from './lib/i18n.tsx';
import { ToastProvider } from './components/Toast.tsx';
import { App } from './App.tsx';

applyTheme();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <BrowserRouter>
        <ToastProvider>
          <SessionProvider>
            <App />
          </SessionProvider>
        </ToastProvider>
      </BrowserRouter>
    </I18nProvider>
  </StrictMode>,
);
