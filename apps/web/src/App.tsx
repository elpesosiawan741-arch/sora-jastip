import { Navigate, Route, Routes } from 'react-router';
import { LandingPage } from './pages/Landing';
import { LoginPage } from './pages/Login';
import { RegisterPage } from './pages/Register';
import { ForgotPasswordPage } from './pages/ForgotPassword';
import { CompleteProfilePage } from './pages/CompleteProfile';
import { OrdersPage } from './pages/Orders';
import { NewRequestPage } from './pages/NewRequest';
import { OrderDetailPage } from './pages/OrderDetail';
import { ProfilePage } from './pages/Profile';
import { NotFoundPage } from './pages/NotFound';
import { LegalPage } from './pages/Legal';
import { StorePage } from './pages/Store';
import { StoreProductPage } from './pages/StoreProduct';
import { CartPage } from './pages/Cart';
import { AppLayout } from './components/AppLayout';
import { AnalyticsTracker } from './components/AnalyticsTracker';
import { ConsentBanner } from './components/ConsentBanner';
import { RequireAuth } from './components/RequireAuth';

export function App() {
  return (
    <>
      <AnalyticsTracker />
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
      <ConsentBanner />
    </>
  );
}
