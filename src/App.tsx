import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { PublicCataloguePage } from './pages/PublicCataloguePage.tsx';
import { ProductDetailPage } from './pages/ProductDetailPage.tsx';
import { GlobalTools } from './components/GlobalTools.tsx';
import { PWAUpdatePrompt } from './components/PWAUpdatePrompt.tsx';

const ComparePage = lazy(() => import('./pages/ComparePage.tsx').then((m) => ({ default: m.ComparePage })));
const SellerShowroomPage = lazy(() => import('./pages/SellerShowroomPage.tsx').then((m) => ({ default: m.SellerShowroomPage })));
const AdminDashboardPage = lazy(() => import('./pages/AdminDashboardPage.tsx').then((m) => ({ default: m.AdminDashboardPage })));
const LoginPage = lazy(() => import('./pages/LoginPage.tsx').then((m) => ({ default: m.LoginPage })));
const StudioPage = lazy(() => import('./pages/StudioPage.tsx').then((m) => ({ default: m.StudioPage })));
const CrmQuotesPage = lazy(() => import('./pages/CrmQuotesPage.tsx').then((m) => ({ default: m.CrmQuotesPage })));
const ReportsHubPage = lazy(() => import('./pages/ReportsHubPage.tsx').then((m) => ({ default: m.ReportsHubPage })));

const RouteFallback = () => (
  <div className="min-h-screen bg-[#F8F7F4] flex items-center justify-center text-xs text-[#6F6C66]">
    Loading workspace...
  </div>
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1,
    },
  },
});

export default function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <BrowserRouter>
            <GlobalTools />
            <PWAUpdatePrompt />
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<Navigate to="/catalogue" replace />} />
                <Route path="/catalogue" element={<PublicCataloguePage />} />
                <Route path="/product/:slug" element={<ProductDetailPage />} />
                <Route path="/studio" element={<StudioPage />} />
                <Route path="/crm" element={<CrmQuotesPage />} />
                <Route path="/reports" element={<ReportsHubPage />} />
                <Route path="/compare" element={<ComparePage />} />
                <Route path="/seller" element={<SellerShowroomPage />} />
                <Route path="/admin" element={<AdminDashboardPage />} />
                <Route path="/login" element={<LoginPage />} />
                <Route path="*" element={<Navigate to="/catalogue" replace />} />
              </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
