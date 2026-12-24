import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Bot,
  ClipboardList,
  ExternalLink,
  FlaskConical,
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
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/catalog', label: 'Catalog & Stock', icon: Package },
  { to: '/rnd', label: 'R&D Lab', icon: FlaskConical },
  { to: '/agent', label: 'AI Strategist', icon: Bot },
  { to: '/operations', label: 'Operations', icon: Activity },
  { to: '/evaluations', label: 'Evaluations', icon: ClipboardList },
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
    : 'F&B Store';

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between bg-white">
      <div className="px-3.5 py-5">
        <Link
          to="/"
          className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 transition hover:bg-slate-50"
        >
          <BrandMark className="h-7 w-7 rounded-lg" />
          <div className="min-w-0 leading-tight">
            <p className="text-[15px] font-semibold tracking-[-0.02em] text-slate-900">
              nalaris
            </p>
            <p className="truncate text-[11px] text-slate-500">
              {store?.name ?? 'Workspace'}
            </p>
          </div>
        </Link>

        <p className="mt-2 px-2 text-[11px] text-slate-400">{businessLabel}</p>

        <nav className="mt-5 space-y-0.5" aria-label="Workspace navigation">
          {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => setMobileMenuOpen(false)}
              className={({ isActive }) =>
                cn(
                  'flex items-center justify-between rounded-lg px-2.5 py-2 text-[13.5px] transition-colors',
                  isActive
                    ? 'bg-[#EEF4FD] font-medium text-[#043FA5]'
                    : 'font-normal text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                )
              }
            >
              {({ isActive }) => (
                <>
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={cn(
                        'h-4 w-4 shrink-0',
                        isActive ? 'text-[#043FA5]' : 'text-slate-400'
                      )}
                    />
                    <span>{label}</span>
                  </span>
                  {to === '/agent' && hasPendingHitl && (
                    <span
                      className="h-1.5 w-1.5 rounded-full bg-[#043FA5]"
                      title="Pending owner approval"
                    />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {store && (
          <div className="mt-5 border-t border-slate-100 pt-4">
            <a
              href={`/toko/${store.slug}`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-normal text-slate-600 transition hover:bg-slate-50 hover:text-[#043FA5]"
            >
              <span className="flex items-center gap-2.5">
                <Store className="h-4 w-4 text-slate-400" />
                <span>Storefront</span>
              </span>
              <ExternalLink className="h-3.5 w-3.5 text-slate-400" />
            </a>
          </div>
        )}
      </div>

      <div className="border-t border-slate-100 px-3.5 py-3.5">
        <div className="px-2 pb-2">
          <p className="truncate text-[12.5px] font-medium text-slate-900">
            {user?.full_name}
          </p>
          <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[12.5px] text-slate-500 transition hover:bg-rose-50 hover:text-rose-600"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-slate-900">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-56 border-r border-slate-200/80 bg-white lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Topbar */}
      <div className="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-slate-200/80 bg-white px-4 lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700"
            aria-label="Open navigation"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="truncate text-[14px] font-semibold text-slate-900">
            {store?.name ?? 'NALARIS'}
          </span>
        </div>
        {store && (
          <a
            href={`/toko/${store.slug}`}
            target="_blank"
            rel="noreferrer"
            className="text-[12px] font-medium text-[#043FA5]"
          >
            Storefront
          </a>
        )}
      </div>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-slate-950/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-60 bg-white shadow-xl">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="absolute right-3 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
              aria-label="Close navigation"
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
