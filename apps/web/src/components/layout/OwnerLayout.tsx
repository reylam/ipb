import { useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Bot,
  ClipboardList,
  ExternalLink,
  FlaskConical,
  LogOut,
  Menu,
  Package,
  X,
} from 'lucide-react';
import { BrandWordmark } from '@/components/ui/BrandLogo';
import { useAuth } from '@/context/AuthContext';
import { BUSINESS_TYPE_META, formatWibClock } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { api } from '@/services/api';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dasbor Analitik', icon: BarChart3 },
  { to: '/catalog', label: 'Katalog & Stok', icon: Package },
  { to: '/rnd', label: 'R&D & Tren Pasar', icon: FlaskConical },
  { to: '/agent', label: 'Investigasi Agen', icon: Bot },
  { to: '/operations', label: 'Operasional & ML', icon: Activity },
  { to: '/evaluations', label: 'Evaluasi Promo', icon: ClipboardList },
];

export default function OwnerLayout() {
  const { user, store, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const overviewQuery = useQuery({
    queryKey: ['overview', store?.id],
    queryFn: api.getOverview,
    staleTime: 15_000,
    enabled: Boolean(store),
  });

  const hasPendingHitl = Boolean(overviewQuery.data?.pending_approval_run_id);
  const businessLabel = store
    ? BUSINESS_TYPE_META[store.business_type]?.label ?? store.business_type
    : 'UMKM F&B';

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        <div className="px-7 pb-8 pt-8">
          <BrandWordmark subtitle={store?.name ?? 'Portal Usaha'} />
          <p className="mt-3 inline-flex rounded-full border border-[#9EC1EB]/70 bg-[#E9F1FD] px-2.5 py-0.5 text-[11px] font-semibold text-[#043FA5]">
            {businessLabel}
          </p>
        </div>

        <nav className="space-y-1.5" aria-label="Menu Utama Usaha">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                cn(
                  'relative flex items-center justify-between px-7 py-3.5 text-[15px] font-medium transition-colors',
                  isActive
                    ? 'bg-[#E9F1FD] font-semibold text-[#043FA5]'
                    : 'text-slate-400 hover:bg-slate-50 hover:text-slate-700'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <div className="flex items-center gap-3.5">
                    <Icon
                      className={cn(
                        'h-5 w-5 shrink-0',
                        isActive ? 'text-[#043FA5]' : 'text-slate-400'
                      )}
                    />
                    <span>{label}</span>
                  </div>
                  {to === '/agent' && hasPendingHitl && (
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-amber-100" />
                  )}
                  {isActive && (
                    <span className="absolute bottom-0 right-0 top-0 w-1 rounded-l-full bg-[#043FA5]" />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mx-7 my-6 h-px bg-gradient-to-r from-transparent via-slate-300 to-transparent" />

        {store && (
          <div className="px-6">
            <a
              href={`/toko/${store.slug}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-xl border border-[#9EC1EB]/70 bg-[#EEF4FD] px-3.5 py-2.5 text-xs font-semibold text-[#043FA5] transition hover:bg-[#043FA5] hover:text-white"
            >
              <span>Buka Halaman Toko</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        )}
      </div>

      <div className="border-t border-slate-100 px-6 pb-7 pt-4">
        <p className="truncate px-2 text-xs font-semibold text-slate-700">
          {user?.full_name}
        </p>
        <p className="mb-3 truncate px-2 text-[11px] text-slate-400">
          {user?.email}
        </p>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-[14px] font-medium text-slate-400 transition hover:bg-red-50 hover:text-red-600"
        >
          <LogOut className="h-5 w-5" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8F9FB]">
      {/* Desktop Sidebar (Exact PATRA DinasLayout) */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 bg-white shadow-[6px_0_30px_-14px_rgba(15,23,42,0.18)] lg:block xl:w-72">
        {sidebarContent}
      </aside>

      {/* Mobile Topbar */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-16 items-center justify-between gap-2.5 border-b border-slate-200/80 bg-white px-3.5 lg:hidden">
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-[#043FA5] hover:bg-[#9EC1EB]/20"
            aria-label="Buka navigasi"
          >
            <Menu className="h-6 w-6" />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-extrabold leading-tight text-[#043FA5]">
              {store?.name ?? 'NALARIS'}
            </h1>
            <p className="truncate text-[10.5px] font-medium text-[#043FA5]/75">
              {formatWibClock()}
            </p>
          </div>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-slate-950/75 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-72 bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              aria-label="Tutup navigasi"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarContent}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main
        key={location.pathname}
        className="animate-page min-h-screen min-w-0 flex-1 pt-16 lg:pl-64 lg:pt-0 xl:pl-72"
      >
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
