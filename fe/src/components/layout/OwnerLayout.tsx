import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Bot,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Store,
  X,
} from 'lucide-react';
import { BrandMark } from '@/components/ui/BrandLogo';
import { useAuth } from '@/context/AuthContext';
import { BUSINESS_TYPE_META } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { api } from '@/services/api';

const NAV_ITEMS = [
  {
    to: '/dashboard',
    label: 'Ringkasan',
    icon: LayoutDashboard,
    match: (path: string) => path.startsWith('/dashboard'),
  },
  {
    to: '/catalog',
    label: 'Katalog & Stok',
    icon: Package,
    match: (path: string) => path.startsWith('/catalog') || path.startsWith('/rnd'),
  },
  {
    to: '/agent',
    label: 'Strategi AI',
    icon: Bot,
    match: (path: string) => path.startsWith('/agent'),
  },
  {
    to: '/operations',
    label: 'Operasional & Evaluasi',
    icon: Activity,
    match: (path: string) =>
      path.startsWith('/operations') || path.startsWith('/evaluations'),
  },
];

export default function OwnerLayout() {
  const { user, store, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const overviewQuery = useQuery({
    queryKey: ['overview', store?.id],
    queryFn: api.getOverview,
    staleTime: 60_000,
    enabled: Boolean(store),
  });

  const hasPendingHitl = Boolean(overviewQuery.data?.pending_approval_run_id);
  const businessLabel = store
    ? BUSINESS_TYPE_META[store.business_type]?.label ?? store.business_type
    : 'Toko F&B';

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white">
      <div className="px-3.5 py-5">
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition hover:bg-[#FAF8F1]"
        >
          <BrandMark className="h-7 w-7 rounded-lg" />
          <div className="min-w-0 leading-tight">
            <p className="text-[15px] font-semibold tracking-[-0.02em] text-[#2B211C]">
              nalaris
            </p>
            <p className="truncate text-[11px] text-[#6B5E56]">
              {store?.name ?? 'Ruang Kerja'}
            </p>
          </div>
        </Link>

        <p className="mt-2 px-2 text-[11px] text-[#8A7D74]">{businessLabel}</p>

        <nav className="mt-5 space-y-1" aria-label="Navigasi ruang kerja">
          {NAV_ITEMS.map(({ to, label, icon: Icon, match }) => {
            const isActive = match(location.pathname);
            return (
              <NavLink
                key={to}
                to={to}
                onClick={() => setMobileMenuOpen(false)}
                className={cn(
                  'flex items-center justify-between rounded-lg px-2.5 py-2 text-[13.5px] transition-colors',
                  isActive
                    ? 'bg-[#F2ECE7] font-semibold text-[#7C5649]'
                    : 'font-normal text-[#6B5E56] hover:bg-[#FAF8F1] hover:text-[#2B211C]'
                )}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    className={cn(
                      'h-4 w-4 shrink-0',
                      isActive ? 'text-[#7C5649]' : 'text-[#9A8E85]'
                    )}
                  />
                  <span>{label}</span>
                </span>
                {to === '/agent' && hasPendingHitl && (
                  <span
                    className="h-2 w-2 rounded-full bg-[#7C5649]"
                    title="Ada rekomendasi menunggu persetujuan"
                  />
                )}
              </NavLink>
            );
          })}
        </nav>

        {store && (
          <div className="mt-5 border-t border-[#ECE8D8] pt-4">
            <a
              href={`/toko/${store.slug}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-normal text-[#6B5E56] transition hover:bg-[#FAF8F1] hover:text-[#7C5649]"
            >
              <span className="flex items-center gap-2.5">
                <Store className="h-4 w-4 text-[#9A8E85]" />
                <span>Storefront</span>
              </span>
              <ExternalLink className="h-3.5 w-3.5 text-[#9A8E85]" />
            </a>
          </div>
        )}
      </div>

      <div className="border-t border-[#ECE8D8] px-3.5 py-3.5">
        <div className="px-2 pb-2">
          <p className="truncate text-[12.5px] font-semibold text-[#2B211C]">
            {user?.full_name}
          </p>
          <p className="truncate text-[11px] text-[#6B5E56]">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] text-[#6B5E56] transition hover:bg-red-50 hover:text-red-600"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F5F3E6] text-[#2B211C]">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-56 border-r border-[#E4DFD3] bg-white lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Topbar */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-[#E4DFD3] bg-white px-4 lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4DFD3] text-[#2B211C]"
            aria-label="Buka navigasi"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="truncate text-[14px] font-semibold text-[#2B211C]">
            {store?.name ?? 'NALARIS'}
          </span>
        </div>
        {store && (
          <a
            href={`/toko/${store.slug}`}
            target="_blank"
            rel="noreferrer"
            className="text-[12px] font-semibold text-[#7C5649]"
          >
            Storefront
          </a>
        )}
      </div>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-[#2B211C]/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-64 bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-[#6B5E56] hover:bg-[#FAF8F1]"
              aria-label="Tutup navigasi"
            >
              <X className="h-4 w-4" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      <main
        key={location.pathname}
        className="animate-page min-h-screen min-w-0 flex-1 pt-14 lg:pl-56 lg:pt-0"
      >
        <div className="mx-auto max-w-[1200px] px-5 py-7 sm:px-8 lg:py-8">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
