import { lazy, Suspense, useEffect, useRef, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { ToastProvider } from '@/components/ui/Toast';
import PublicLayout from '@/components/layout/PublicLayout';
import OwnerLayout from '@/components/layout/OwnerLayout';
import LandingPage from '@/pages/LandingPage';
import { Skeleton } from '@/components/ui/Skeleton';

// Route-level code splitting: keeps heavy vendor-xlsx (425KB) & vendor-charts (420KB) out of initial load
const LoginPage = lazy(() => import('@/pages/LoginPage'));
const RegisterPage = lazy(() => import('@/pages/RegisterPage'));
const OverviewPage = lazy(() => import('@/pages/OverviewPage'));
const CatalogPage = lazy(() => import('@/pages/CatalogPage'));
const RndPage = lazy(() => import('@/pages/RndPage'));
const AgentHitlPage = lazy(() => import('@/pages/AgentHitlPage'));
const OperationsPage = lazy(() => import('@/pages/OperationsPage'));
const EvaluationsPage = lazy(() => import('@/pages/EvaluationsPage'));
const StorefrontPage = lazy(() => import('@/pages/StorefrontPage'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function PageLoader() {
  return (
    <div className="space-y-4 p-6">
      <Skeleton className="h-9 w-56 rounded-field" />
      <Skeleton className="h-44 w-full rounded-card" />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Skeleton className="h-56 rounded-card" />
        <Skeleton className="h-56 rounded-card" />
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F7FC] p-6">
        <Skeleton className="h-12 w-56 rounded-field" />
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
}

const SCROLL_STORAGE_KEY = 'nalaris_scroll_positions';

function readScrollPositions(): Record<string, number> {
  try {
    const raw = sessionStorage.getItem(SCROLL_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeScrollPosition(pathname: string, y: number): void {
  try {
    const map = readScrollPositions();
    map[pathname] = Math.max(0, Math.round(y));
    sessionStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

function ScrollManager() {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const prevPathnameRef = useRef(pathname);

  useEffect(() => {
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        writeScrollPosition(pathname, window.scrollY);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
      writeScrollPosition(pathname, window.scrollY);
    };
  }, [pathname]);

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        prevPathnameRef.current = pathname;
        return;
      }
    }

    const prevPathname = prevPathnameRef.current;
    prevPathnameRef.current = pathname;

    const isSameAgentSection =
      prevPathname.startsWith('/agent') && pathname.startsWith('/agent');
    if (isSameAgentSection) {
      return;
    }

    if (navigationType === 'POP') {
      const savedY = readScrollPositions()[pathname] ?? 0;
      const restore = () => window.scrollTo({ top: savedY, behavior: 'auto' });
      const rafId = window.requestAnimationFrame(restore);
      const timerId = window.setTimeout(restore, 120);
      return () => {
        window.cancelAnimationFrame(rafId);
        window.clearTimeout(timerId);
      };
    }

    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname, hash, navigationType]);

  return null;
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
          <ScrollManager />
          <ToastProvider>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                {/* Public Marketing Landing */}
                <Route element={<PublicLayout />}>
                  <Route index element={<LandingPage />} />
                </Route>

                {/* Auth Split Cards */}
                <Route path="/login" element={<LoginPage />} />
                <Route path="/register" element={<RegisterPage />} />

                {/* Public Per-Store Customer Storefront */}
                <Route path="/toko/:slug" element={<StorefrontPage />} />

                {/* Authenticated UMKM Owner Portal (PATRA DinasLayout) */}
                <Route
                  element={
                    <ProtectedRoute>
                      <OwnerLayout />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/dashboard" element={<OverviewPage />} />
                  <Route path="/catalog" element={<CatalogPage />} />
                  <Route path="/rnd" element={<RndPage />} />
                  <Route path="/agent" element={<AgentHitlPage />} />
                  <Route path="/agent/:runId" element={<AgentHitlPage />} />
                  <Route path="/operations" element={<OperationsPage />} />
                  <Route path="/evaluations" element={<EvaluationsPage />} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </ToastProvider>
        </BrowserRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}
