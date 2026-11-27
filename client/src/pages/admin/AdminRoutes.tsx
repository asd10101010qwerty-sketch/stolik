import { Route, Routes } from 'react-router-dom';
import { NotFound } from '../../components/NotFound.tsx';
import { AdminLayout } from './AdminLayout.tsx';
import { Dashboard } from './Dashboard.tsx';
import { BookingsPage } from './BookingsPage.tsx';
import { TablesPage } from './TablesPage.tsx';
import { MenuPage } from './MenuPage.tsx';
import { QrPage } from './QrPage.tsx';
import { SettingsPage } from './SettingsPage.tsx';
import { BillingPage } from './BillingPage.tsx';

/** Маршруты админ-панели (загружаются лениво из App.tsx). */
export default function AdminRoutes() {
  return (
    <Routes>
      <Route element={<AdminLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="bookings" element={<BookingsPage />} />
        <Route path="tables" element={<TablesPage />} />
        <Route path="menu" element={<MenuPage />} />
        <Route path="qr" element={<QrPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="billing" element={<BillingPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
