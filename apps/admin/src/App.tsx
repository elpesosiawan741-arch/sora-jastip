import { Navigate, Route, Routes } from 'react-router';
import { PageLoader, useAuth } from '@sora/client';
import { hasPermission, type Permission } from '@sora/shared';
import type { ReactNode } from 'react';
import { AdminLayout } from './components/AdminLayout';
import { LoginPage } from './pages/Login';
import { DashboardPage } from './pages/Dashboard';
import { OrdersPage } from './pages/Orders';
import { OrderDetailPage } from './pages/OrderDetail';
import { CustomersPage } from './pages/Customers';
import { PricingSettingsPage } from './pages/PricingSettings';
import { CargoSettingsPage } from './pages/CargoSettings';
import { GeneralSettingsPage } from './pages/GeneralSettings';
import { CalculatorPage } from './pages/Calculator';
import { UsersPage } from './pages/Users';
import { AuditPage } from './pages/Audit';
import { PaymentsPage } from './pages/Payments';
import { ShipmentsPage } from './pages/Shipments';
import { ReportsPage } from './pages/Reports';
import { WeightAccuracyPage } from './pages/WeightAccuracy';
import { ExpensesPage } from './pages/Expenses';
import { LedgerPage } from './pages/Ledger';
import { LegalSettingsPage } from './pages/LegalSettings';
import { ProductsPage } from './pages/Products';
import { ProductEditPage } from './pages/ProductEdit';
import { ProductImportPage } from './pages/ProductImport';
import { stashCaptureFromUrl } from './lib/captureBookmark';

// keep a page sent by the "Kirim ke Sora" bookmark if login is needed first
stashCaptureFromUrl();

function RequireStaff({ children }: { children: ReactNode }) {
  const { user, role, loading } = useAuth();
  if (loading) return <PageLoader />;
  if (!user || !role || role === 'customer') return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function Gate({ permission, children }: { permission: Permission; children: ReactNode }) {
  const { role } = useAuth();
  if (!hasPermission(role, permission)) {
    return <p className="rounded-xl bg-white p-6 text-sm text-ink-600 ring-1 ring-ink-100">Peran Anda tidak punya akses ke halaman ini.</p>;
  }
  return <>{children}</>;
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        element={
          <RequireStaff>
            <AdminLayout />
          </RequireStaff>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="orders" element={<Gate permission="orders.read"><OrdersPage /></Gate>} />
        <Route path="orders/:id" element={<Gate permission="orders.read"><OrderDetailPage /></Gate>} />
        <Route path="products" element={<Gate permission="products.read"><ProductsPage /></Gate>} />
        <Route path="products/import" element={<Gate permission="products.write"><ProductImportPage /></Gate>} />
        <Route path="products/:id" element={<Gate permission="products.read"><ProductEditPage /></Gate>} />
        <Route path="payments" element={<Gate permission="payments.read"><PaymentsPage /></Gate>} />
        <Route path="shipments" element={<Gate permission="orders.read"><ShipmentsPage /></Gate>} />
        <Route path="reports" element={<Gate permission="reports.read"><ReportsPage /></Gate>} />
        <Route path="reports/weight" element={<Gate permission="reports.read"><WeightAccuracyPage /></Gate>} />
        <Route path="expenses" element={<Gate permission="reports.read"><ExpensesPage /></Gate>} />
        <Route path="ledger" element={<Gate permission="ledger.read"><LedgerPage /></Gate>} />
        <Route path="customers" element={<Gate permission="customers.read"><CustomersPage /></Gate>} />
        <Route path="calculator" element={<Gate permission="pricing.read"><CalculatorPage /></Gate>} />
        <Route path="settings/pricing" element={<Gate permission="pricing.read"><PricingSettingsPage /></Gate>} />
        <Route path="settings/cargo" element={<CargoSettingsPage />} />
        <Route path="settings/general" element={<Gate permission="settings.edit"><GeneralSettingsPage /></Gate>} />
        <Route path="settings/legal" element={<Gate permission="settings.edit"><LegalSettingsPage /></Gate>} />
        <Route path="users" element={<Gate permission="users.manage"><UsersPage /></Gate>} />
        <Route path="audit" element={<Gate permission="audit.read"><AuditPage /></Gate>} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
