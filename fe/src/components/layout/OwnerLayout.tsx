import { useEffect, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowUpRight,
  CircleCheck,
  Database,
  FileText,
  LogOut,
  Menu,
  ScanSearch,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { storeInitials } from '@/components/ds';
import { cn } from '@/lib/utils';
import { api } from '@/services/api';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Routes that keep this menu highlighted. */
  match: string[];
}

// Urutan mengikuti alur kerja: Deteksi -> Putuskan -> Terapkan -> Ukur
const NAV_ITEMS: NavItem[] = [
  { to: '/dashboard', label: 'Ringkasan', icon: FileText, match: ['/dashboard'] },
  { to: '/catalog', label: 'Katalog & Stok', icon: Database, match: ['/catalog', '/rnd'] },
  { to: '/agent', label: 'Strategi AI', icon: ScanSearch, match: ['/agent'] },
  {
    to: '/operations',
    label: 'Operasional & Evaluasi',
    icon: CircleCheck,
    match: ['/operations', '/evaluations'],
  },
];

function isPathIn(pathname: string, base: string): boolean {
  return pathname === base || pathname.startsWith(`${base}/`);
}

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

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  const handleLogout = () => {
    logout();
    navigate('/login', { replace: true });
  };

  const ownerName = user?.full_name?.trim() || 'Pemilik toko';
  const activeNavIndex = NAV_ITEMS.findIndex((item) =>
    item.match.some((m) => isPathIn(location.pathname, m))
  );

  return (
    <div className="min-h-screen bg-n-cream text-n-navy">
      {/* Desktop sidebar (Page 1: gradasi navy, item aktif putih) */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[256px] flex-col rounded-r-card bg-n-sidebar text-white lg:flex">
        <div className="px-[15px] pt-[27px]">
          <Link to="/" className="inline-block px-3.5 text-[37px] font-bold leading-[47px] tracking-[-0.05em]">
            nalaris
          </Link>
          <div className="mx-3 mt-[34px] h-px bg-n-rule" />
          <p className="mt-8 px-[15px] text-[11px] font-bold uppercase leading-[14px] tracking-[0.09em] text-[#AFC5ED]">
            Ruang kerja
          </p>
          <nav className="relative mt-[19px] flex flex-col gap-3" aria-label="Navigasi ruang kerja">
            {activeNavIndex >= 0 && (
              /* Satu indikator persisten agar bentuk pill + lengkung sudut kanan tetap utuh saat meluncur naik/turun. */
              <span
                aria-hidden="true"
                style={{
                  transform: `translate3d(0, ${activeNavIndex * 62}px, 0)`,
                  transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                }}
                className={
                  'pointer-events-none absolute left-0 right-[-15px] top-0 h-[50px] rounded-l-full bg-n-cream ' +
                  'transition-transform duration-300 will-change-transform motion-reduce:transition-none ' +
                  "before:pointer-events-none before:absolute before:-top-5 before:right-0 before:h-5 before:w-5 before:bg-[radial-gradient(circle_at_0_0,transparent_20px,theme(colors.n.cream)_20.5px)] before:content-[''] " +
                  "after:pointer-events-none after:absolute after:-bottom-5 after:right-0 after:h-5 after:w-5 after:bg-[radial-gradient(circle_at_0_100%,transparent_20px,theme(colors.n.cream)_20.5px)] after:content-['']"
                }
              />
            )}
            {NAV_ITEMS.map((item, index) => {
              const { to, label, icon: Icon } = item;
              const isActive = index === activeNavIndex;
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'relative z-10 flex h-[50px] items-center gap-3 rounded-full pl-5 pr-[15px] text-[14px] transition-colors duration-200',
                    isActive
                      ? 'font-bold text-n-royal'
                      : 'font-medium text-white hover:bg-white/[0.08]'
                  )}
                >
                  <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
                  <span className="flex-1 truncate">{label}</span>
                  {to === '/agent' && hasPendingHitl && (
                    <span
                      className={cn('h-2 w-2 rounded-full', isActive ? 'bg-n-royal' : 'bg-n-warn-soft')}
                      title="Ada rekomendasi menunggu persetujuan"
                    />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-auto px-[15px] pb-7">
          {store && (
            <a
              href={`/toko/${store.slug}`}
              target="_blank"
              rel="noreferrer"
              className="flex h-[50px] items-center gap-3 rounded-full px-[15px] pl-5 text-[14px] font-medium text-white transition-colors hover:bg-white/[0.08]"
            >
              <ArrowUpRight className="h-[18px] w-[18px]" strokeWidth={1.75} />
              Halaman toko
            </a>
          )}
          <div className="mx-3 mt-5 h-px bg-n-rule" />
          <div className="mt-[26px] flex items-center gap-3 px-2.5">
            <span className="flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-full bg-[#DDEBFF] text-[14px] font-extrabold text-n-royal">
              {storeInitials(store?.name ?? ownerName).slice(0, 2)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] font-bold leading-5">{store?.name ?? 'Toko Anda'}</p>
              <p className="mt-[3px] truncate text-[13px] leading-[17px] text-[#D8E5FF]" title={ownerName}>
                Pemilik toko
              </p>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#AFC5ED] transition-colors hover:bg-white/10 hover:text-white"
              aria-label="Keluar"
              title="Keluar"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile topbar */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-n-line/80 bg-n-cream/95 backdrop-blur lg:hidden">
        <div className="flex h-[60px] items-center justify-between gap-3 px-[18px]">
          <Link to="/dashboard" className="text-[24px] font-bold tracking-[-0.05em] text-n-royal">
            nalaris
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="relative inline-flex h-10 items-center gap-2 rounded-full bg-n-soft px-4 text-[13.5px] font-bold text-n-royal transition-colors hover:bg-n-soft-hover"
            aria-label="Buka navigasi"
            aria-expanded={mobileMenuOpen}
          >
            <Menu className="h-4 w-4" strokeWidth={2.2} />
            <span>Menu</span>
            {hasPendingHitl && (
              <span className="h-2 w-2 rounded-full bg-n-royal" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[80] lg:hidden" role="dialog" aria-modal="true" aria-label="Navigasi">
          <div
            aria-hidden="true"
            className="animate-backdrop fixed inset-0 bg-n-navy/45 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="animate-drawer fixed inset-y-0 left-0 flex w-[280px] max-w-[82vw] flex-col overflow-y-auto rounded-r-card bg-n-sidebar px-4 pb-6 pt-6 text-white shadow-2xl">
            <div className="flex items-center justify-between px-2">
              <Link
                to="/"
                className="text-[28px] font-bold leading-none tracking-[-0.05em] text-white"
              >
                nalaris
              </Link>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                aria-label="Tutup navigasi"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mx-2 mt-5 h-px bg-n-rule" />
            <p className="mt-5 px-3 text-[11px] font-bold uppercase leading-[14px] tracking-[0.09em] text-[#AFC5ED]">
              Ruang kerja
            </p>

            <nav className="mt-3 flex flex-col gap-1.5" aria-label="Navigasi ruang kerja">
              {NAV_ITEMS.map((item, index) => {
                const { to, label, icon: Icon } = item;
                const active = index === activeNavIndex;
                return (
                  <Link
                    key={to}
                    to={to}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'flex h-11 items-center gap-3 rounded-full px-4 text-[14px] transition-colors',
                      active
                        ? 'bg-white font-bold text-n-royal shadow-sm'
                        : 'font-medium text-white/90 hover:bg-white/10 hover:text-white'
                    )}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
                    <span className="flex-1 truncate">{label}</span>
                    {to === '/agent' && hasPendingHitl && (
                      <span
                        className={cn('h-2 w-2 rounded-full', active ? 'bg-n-royal' : 'bg-n-warn-soft')}
                        title="Ada rekomendasi menunggu persetujuan"
                      />
                    )}
                  </Link>
                );
              })}
            </nav>

            <div className="mt-auto pt-6">
              {store && (
                <a
                  href={`/toko/${store.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex h-11 items-center gap-3 rounded-full px-4 text-[14px] font-medium text-white/90 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <ArrowUpRight className="h-[18px] w-[18px] shrink-0" strokeWidth={1.75} />
                  <span>Halaman toko</span>
                </a>
              )}
              <div className="mx-2 mt-4 h-px bg-n-rule" />
              <div className="mt-4 flex items-center gap-3 px-2">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DDEBFF] text-[13px] font-extrabold text-n-royal">
                  {storeInitials(store?.name ?? ownerName).slice(0, 2)}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-bold leading-5">{store?.name ?? 'Toko Anda'}</p>
                  <p className="truncate text-[12px] text-[#D8E5FF]" title={ownerName}>
                    Pemilik toko
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#AFC5ED] transition-colors hover:bg-white/10 hover:text-white"
                  aria-label="Keluar"
                  title="Keluar"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <main key={location.pathname} className="animate-page min-h-screen min-w-0 pt-[60px] lg:pl-[256px] lg:pt-0">
        <div className="mx-auto w-full max-w-[1184px] px-[18px] pb-16 pt-3 sm:px-8 lg:px-10 lg:pt-[21px]">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
