import { lazy, Suspense, type ComponentType } from 'react';
import { Navigate, Route, Routes } from 'react-router';
import { LandingPage } from './pages/Landing';
import { StorePage } from './pages/Store';
import { Spinner } from '@sora/client';
import { AppLayout } from './components/AppLayout';
import { AnalyticsTracker } from './components/AnalyticsTracker';
import { ConsentBanner } from './components/ConsentBanner';
import { ScrollToTop } from './components/ScrollToTop';
import { RequireAuth } from './components/RequireAuth';

/** Loads a page's code only when it is opened, so the landing page stays light on phones. */
const page = (load: () => Promise<ComponentType>) => lazy(() => load().then((c) => ({ default: c })));

const LoginPage = page(() => import('./pages/Login').then((m) => m.LoginPage));
const RegisterPage = page(() => import('./pages/Register').then((m) => m.RegisterPage));
const ForgotPasswordPage = page(() => import('./pages/ForgotPassword').then((m) => m.ForgotPasswordPage));
const CompleteProfilePage = page(() => import('./pages/CompleteProfile').then((m) => m.CompleteProfilePage));
const OrdersPage = page(() => import('./pages/Orders').then((m) => m.OrdersPage));
const NewRequestPage = page(() => import('./pages/NewRequest').then((m) => m.NewRequestPage));
const OrderDetailPage = page(() => import('./pages/OrderDetail').then((m) => m.OrderDetailPage));
const ProfilePage = page(() => import('./pages/Profile').then((m) => m.ProfilePage));
const NotFoundPage = page(() => import('./pages/NotFound').then((m) => m.NotFoundPage));
const LegalPage = page(() => import('./pages/Legal').then((m) => m.LegalPage));
const StoreProductPage = page(() => import('./pages/StoreProduct').then((m) => m.StoreProductPage));
const CartPage = page(() => import('./pages/Cart').then((m) => m.CartPage));

export function App() {
  return (
    <>
      <AnalyticsTracker />
      <ScrollToTop />
      <Suspense fallback={<div className="flex min-h-screen items-center justify-center"><Spinner className="h-8 w-8 text-brand-700" /></div>}>
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/toko" element={<StorePage />} />
        <Route path="/toko/:slug" element={<StoreProductPage />} />
        <Route path="/keranjang" element={<CartPage />} />
        <Route path="/masuk" element={<LoginPage />} />
        <Route path="/daftar" element={<RegisterPage />} />
        <Route path="/kebijakan/:slug" element={<LegalPage />} />
        <Route path="/lupa-password" element={<ForgotPasswordPage />} />
        <Route
          path="/lengkapi-profil"
          element={
            <RequireAuth allowMissingProfile>
              <CompleteProfilePage />
            </RequireAuth>
          }
        />
        <Route
          path="/akun"
          element={
            <RequireAuth>
              <AppLayout />
            </RequireAuth>
          }
        >
          <Route index element={<Navigate to="pesanan" replace />} />
          <Route path="pesanan" element={<OrdersPage />} />
          <Route path="pesanan/:id" element={<OrderDetailPage />} />
          <Route path="request-baru" element={<NewRequestPage />} />
          <Route path="profil" element={<ProfilePage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
      </Suspense>
      <ConsentBanner />
    </>
  );
}
