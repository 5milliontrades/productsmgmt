import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './context/AuthContext.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { PublicCataloguePage } from './pages/PublicCataloguePage.tsx';
import { ProductDetailPage } from './pages/ProductDetailPage.tsx';
import { ComparePage } from './pages/ComparePage.tsx';
import { SellerShowroomPage } from './pages/SellerShowroomPage.tsx';
import { AdminDashboardPage } from './pages/AdminDashboardPage.tsx';
import { LoginPage } from './pages/LoginPage.tsx';
import { StudioPage } from './pages/StudioPage.tsx';
import { CrmQuotesPage } from './pages/CrmQuotesPage.tsx';
import { ReportsHubPage } from './pages/ReportsHubPage.tsx';
import { GlobalTools } from './components/GlobalTools.tsx';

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
          </BrowserRouter>
        </AuthProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
