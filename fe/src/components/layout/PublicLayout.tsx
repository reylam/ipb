import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Coffee,
  Croissant,
  Menu,
  QrCode,
  ShieldCheck,
  TrendingUp,
  X,
} from 'lucide-react';
import { BrandMark } from '@/components/ui/BrandLogo';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';

type SectionId = 'platform' | 'capabilities' | 'ecosystem' | 'how-it-works';

const NAV_ITEMS: { id: SectionId; label: string }[] = [
  { id: 'platform', label: 'Platform' },
  { id: 'capabilities', label: 'Capabilities' },
  { id: 'ecosystem', label: 'Channels' },
  { id: 'how-it-works', label: 'How it works' },
];

const NUDGE_PIECES = [
  {
    id: 'fefo',
    label: 'FEFO Sync',
    icon: ShieldCheck,
    left: '18%',
    top: '22%',
    rotate: -7,
    accent: 'bg-white text-[#7C5649] border-[#7C5649]',
  },
  {
    id: 'margin',
    label: 'MARGIN +18%',
    icon: TrendingUp,
    left: '50%',
    top: '50%',
    rotate: -3,
    accent: 'bg-[#EBF5FA] text-[#7C5649] border-[#7C5649]',
  },
  {
    id: 'qr',
    label: 'QR Storefront',
    icon: QrCode,
    left: '83%',
    top: '24%',
    rotate: 6,
    accent: 'bg-[#F2ECE7] text-[#7C5649] border-[#7C5649]',
  },
] as const;

export default function PublicLayout() {
  const { user, store } = useAuth();
  const navigate = useNavigate();
  const [activeSection, setActiveSection] = useState<SectionId | null>(null);
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [footerEmail, setFooterEmail] = useState('');
  const [nudgeOffsets, setNudgeOffsets] = useState<Record<string, { x: number; y: number }>>({});
  const wordmarkRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sections = NAV_ITEMS.map((n) => document.getElementById(n.id)).filter(
      (el): el is HTMLElement => Boolean(el)
    );

    const onScroll = () => {
      const y = window.scrollY;
      setIsScrolled(y > 24);

      if (sections.length === 0) return;
      const scrollY = y + 140;
      const nearBottom =
        window.innerHeight + y >= document.documentElement.scrollHeight - 120;
      if (nearBottom) {
        setActiveSection('how-it-works');
        return;
      }
      if (y < 240) {
        setActiveSection(null);
        return;
      }
      let current: SectionId | null = null;
      for (const s of sections) {
        if (s.offsetTop <= scrollY) {
          current = s.id as SectionId;
        }
      }
      setActiveSection(current);
    };

    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleNavClick = (id: SectionId) => {
    setActiveSection(id);
    setMobileMenuOpen(false);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const scrollTop = () => {
    setActiveSection(null);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleFooterSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = footerEmail.trim();
    if (cleaned) {
      navigate(`/register?email=${encodeURIComponent(cleaned)}`);
    } else {
      navigate('/register');
    }
  };

  const handleWordmarkMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = wordmarkRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = ((e.clientX - rect.left) / rect.width) * 100;
    const my = ((e.clientY - rect.top) / rect.height) * 100;
    const next: Record<string, { x: number; y: number }> = {};

    for (const piece of NUDGE_PIECES) {
      const px = parseFloat(piece.left);
      const py = parseFloat(piece.top);
      const dx = px - mx;
      const dy = py - my;
      const dist = Math.hypot(dx, dy);
      if (dist < 26 && dist > 0.1) {
        const force = ((26 - dist) / 26) * 26;
        next[piece.id] = {
          x: (dx / dist) * force,
          y: (dy / dist) * force,
        };
      } else {
        next[piece.id] = { x: 0, y: 0 };
      }
    }
    setNudgeOffsets(next);
  };

  const resetNudge = () => setNudgeOffsets({});

  return (
    <div
      className="flex min-h-screen flex-col bg-white text-slate-900"
      style={{ fontFamily: '"Inter", "Plus Jakarta Sans", system-ui, sans-serif' }}
    >
      {/* Morphing Modern Navbar: silky transition from full-width rectangle at top 0 to floating pill on scroll */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-40">
        <div
          style={{ transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)' }}
          className={cn(
            'pointer-events-auto mx-auto flex items-center justify-between gap-4 border backdrop-blur-md transition-[width,height,margin-top,padding,border-radius,background-color,border-color,box-shadow,color] duration-500 will-change-[width,border-radius,margin-top]',
            isScrolled
              ? 'mt-3.5 h-[60px] w-[92%] rounded-[32px] border-white/20 bg-[#7C5649]/95 px-5 text-white shadow-[0_18px_42px_-14px_rgba(4,63,165,0.48)] md:w-[86%] lg:w-[74%] xl:w-[68%]'
              : 'mt-0 h-[68px] w-full rounded-[0px] border-transparent border-b-slate-200/80 bg-white/95 px-5 text-slate-900 shadow-[0_1px_0_0_rgba(226,232,240,0.45)] sm:px-8 lg:px-12'
          )}
        >
          {/* Left: Brand */}
          <Link
            to="/"
            onClick={scrollTop}
            className="flex shrink-0 items-center gap-2.5"
          >
            <BrandMark
              className={cn(
                'h-7 w-7 rounded-lg transition-colors',
                isScrolled && 'bg-white/15 bg-none shadow-none'
              )}
            />
            <span
              className={cn(
                'text-[18px] font-semibold tracking-[-0.03em] transition-colors',
                isScrolled ? 'text-white' : 'text-[#7C5649]'
              )}
            >
              nalaris
            </span>
          </Link>

          {/* Center: Modern Navbar Nested Pill Navigation */}
          <nav
            aria-label="Primary navigation"
            className={cn(
              'hidden items-center rounded-full p-1 transition-all duration-300 md:flex',
              isScrolled ? 'bg-white/12' : 'bg-[#F5F3E6]'
            )}
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className={cn(
                    'rounded-full px-4 py-1.5 text-[13.5px] font-medium transition-all duration-200',
                    isScrolled
                      ? isActive
                        ? 'bg-white/25 text-white'
                        : 'text-white/85 hover:bg-white/15 hover:text-white'
                      : isActive
                        ? 'bg-white text-[#7C5649] shadow-xs'
                        : 'text-slate-600 hover:text-[#7C5649]'
                  )}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Right: Actions */}
          <div className="hidden items-center gap-2 md:flex">
            {user && store ? (
              <Link
                to="/dashboard"
                className={cn(
                  'inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-[13.5px] font-medium transition',
                  isScrolled
                    ? 'bg-white text-[#7C5649] hover:bg-blue-50'
                    : 'bg-[#7C5649] text-white hover:bg-[#634237]'
                )}
              >
                <span className="max-w-[140px] truncate">{store.name}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className={cn(
                    'inline-flex h-9 items-center rounded-full px-4 text-[13.5px] font-medium transition',
                    isScrolled
                      ? 'text-white/90 hover:bg-white/15 hover:text-white'
                      : 'text-slate-600 hover:bg-[#F5F3E6] hover:text-[#7C5649]'
                  )}
                >
                  Sign in
                </Link>
                <Link
                  to="/register"
                  className={cn(
                    'inline-flex h-9 items-center rounded-full px-4 text-[13.5px] font-medium transition',
                    isScrolled
                      ? 'bg-white text-[#7C5649] hover:bg-blue-50'
                      : 'bg-[#7C5649] text-white hover:bg-[#634237]'
                  )}
                >
                  Get started
                </Link>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className={cn(
              'inline-flex h-9 w-9 items-center justify-center rounded-full border transition md:hidden',
              isScrolled
                ? 'border-white/25 text-white'
                : 'border-slate-200 text-slate-800'
            )}
            aria-label="Toggle menu"
          >
            {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>

        {/* Mobile Dropdown */}
        {mobileMenuOpen && (
          <div className="mx-auto mt-2 max-w-[1040px] rounded-2xl border border-slate-200 bg-white p-4 shadow-xl md:hidden">
            <div className="flex flex-col gap-1.5">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  className="rounded-xl px-3 py-2 text-left text-[14px] font-medium text-slate-700 hover:bg-[#F5F3E6] hover:text-[#7C5649]"
                >
                  {item.label}
                </button>
              ))}
              <div className="mt-2 flex flex-col gap-2 border-t border-slate-100 pt-3">
                {user && store ? (
                  <Link
                    to="/dashboard"
                    onClick={() => setMobileMenuOpen(false)}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-[#7C5649] text-sm font-medium text-white"
                  >
                    <span>Open {store.name}</span>
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <>
                    <Link
                      to="/login"
                      onClick={() => setMobileMenuOpen(false)}
                      className="inline-flex h-10 items-center justify-center rounded-xl border border-slate-200 text-sm font-medium text-slate-800"
                    >
                      Sign in
                    </Link>
                    <Link
                      to="/register"
                      onClick={() => setMobileMenuOpen(false)}
                      className="inline-flex h-10 items-center justify-center rounded-xl bg-[#7C5649] text-sm font-medium text-white"
                    >
                      Get started
                    </Link>
                  </>
                )}
              </div>
            </div>
          </div>
        )}
      </header>

      {/* Spacer for fixed top navbar */}
      <main className="flex-1 pt-[68px]">
        <Outlet />
      </main>

      {/* Nudge-style Cobalt Royal Blue Interactive Footer */}
      <footer className="relative mt-8 bg-[#7C5649] text-[#FAF8F1]">
        {/* Crisp scalloped top edge echoing nudge-footer */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 36"
          preserveAspectRatio="none"
          className="pointer-events-none block h-6 w-full -translate-y-[calc(100%-1px)] sm:h-8"
        >
          <path
            d="M0,36 L0,20 Q30,0 60,20 T120,20 T180,20 T240,20 T300,20 T360,20 T420,20 T480,20 T540,20 T600,20 T660,20 T720,20 T780,20 T840,20 T900,20 T960,20 T1020,20 T1080,20 T1140,20 T1200,20 T1260,20 T1320,20 T1380,20 T1440,20 L1440,36 Z"
            fill="#7C5649"
          />
        </svg>

        <div className="mx-auto max-w-[1312px] px-5 pb-8 pt-6 sm:px-8 sm:pt-10 lg:px-12">
          {/* Top Row: 3 Columns + Newsletter/Start Form */}
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-8">
            <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
              <div>
                <p className="text-[18px] font-bold tracking-tight text-white">
                  Platform
                </p>
                <ul className="mt-3.5 space-y-2 text-[14.5px] text-blue-100/90">
                  <li>
                    <button
                      type="button"
                      onClick={() => handleNavClick('platform')}
                      className="transition hover:text-white hover:underline"
                    >
                      FEFO Inventory
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => handleNavClick('platform')}
                      className="transition hover:text-white hover:underline"
                    >
                      Menu Engineering
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => handleNavClick('capabilities')}
                      className="transition hover:text-white hover:underline"
                    >
                      AI Profit Strategist
                    </button>
                  </li>
                </ul>
              </div>

              <div>
                <p className="text-[18px] font-bold tracking-tight text-white">
                  Workflows
                </p>
                <ul className="mt-3.5 space-y-2 text-[14.5px] text-blue-100/90">
                  <li>
                    <button
                      type="button"
                      onClick={() => handleNavClick('capabilities')}
                      className="transition hover:text-white hover:underline"
                    >
                      Margin Watchdog
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => handleNavClick('ecosystem')}
                      className="transition hover:text-white hover:underline"
                    >
                      Delivery Channels
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => handleNavClick('how-it-works')}
                      className="transition hover:text-white hover:underline"
                    >
                      Three-Step Setup
                    </button>
                  </li>
                </ul>
              </div>

              <div>
                <p className="text-[18px] font-bold tracking-tight text-white">
                  Workspace
                </p>
                <ul className="mt-3.5 space-y-2 text-[14.5px] text-blue-100/90">
                  <li>
                    <Link to="/login" className="transition hover:text-white hover:underline">
                      Sign in
                    </Link>
                  </li>
                  <li>
                    <Link to="/register" className="transition hover:text-white hover:underline">
                      Create store account
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/toko/kopi-ruang-rasa"
                      className="transition hover:text-white hover:underline"
                    >
                      Kopi Ruang Rasa
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/toko/roti-wangi-bakery"
                      className="transition hover:text-white hover:underline"
                    >
                      Roti Wangi Bakery
                    </Link>
                  </li>
                </ul>
              </div>
            </div>

            {/* Right: Inline Nudge-style Signup Block */}
            <div className="lg:col-span-5 lg:pl-6">
              <p className="text-[16px] font-medium text-white">
                Launch your F&amp;B profit workspace today.
              </p>
              <form
                onSubmit={handleFooterSubmit}
                className="mt-3.5 flex flex-col gap-2.5 sm:flex-row"
              >
                <label htmlFor="nudge-footer-email" className="sr-only">
                  Work email
                </label>
                <input
                  id="nudge-footer-email"
                  name="footerEmail"
                  type="email"
                  value={footerEmail}
                  onChange={(e) => setFooterEmail(e.target.value)}
                  placeholder="you@yourstore.com"
                  className="h-11 flex-1 rounded-[10px] border border-[#D5C7BA]/80 bg-white/5 px-3.5 text-[14px] text-white placeholder:text-blue-200/75 focus:border-white focus:outline-none"
                />
                <button
                  type="submit"
                  className="h-11 shrink-0 rounded-[8px] bg-white px-5 text-[12px] font-bold uppercase tracking-[0.06em] text-[#7C5649] transition hover:bg-[#F2ECE7]"
                >
                  Get Started
                </button>
              </form>
            </div>
          </div>

          {/* Middle Row: Oversized Interactive Wordmark with Cursor-Reactive Floating Badges */}
          <div
            ref={wordmarkRef}
            onMouseMove={handleWordmarkMouseMove}
            onMouseLeave={resetNudge}
            className="relative my-8 flex select-none items-center justify-center overflow-hidden py-8 sm:my-10 sm:py-12"
          >
            <div
              aria-hidden="true"
              className="w-full text-center text-[clamp(64px,16.5vw,224px)] font-extrabold leading-[0.86] tracking-[-0.048em] text-[#F5F3E6]"
            >
              NALARIS
            </div>

            {NUDGE_PIECES.map(({ id, label, icon: Icon, left, top, rotate, accent }) => {
              const offset = nudgeOffsets[id] ?? { x: 0, y: 0 };
              return (
                <div
                  key={id}
                  style={{
                    left,
                    top,
                    transform: `translate(-50%, -50%) translate3d(${offset.x}px, ${offset.y}px, 0) rotate(${rotate}deg)`,
                  }}
                  className={cn(
                    'pointer-events-none absolute hidden items-center gap-1.5 rounded-full border-2 px-3.5 py-2 text-[12px] font-bold shadow-[0_10px_24px_-8px_rgba(4,24,78,0.45)] transition-transform duration-300 ease-out md:inline-flex',
                    accent
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-nowrap">{label}</span>
                </div>
              );
            })}
          </div>

          {/* Bottom Legal Bar */}
          <div className="flex flex-col items-center justify-between gap-3 border-t border-white/15 pt-6 text-[13px] text-blue-100/90 sm:flex-row">
            <p>© 2026 NALARIS · Tech League 2026 · GDG on Campus IPB University</p>
            <div className="flex items-center gap-3 text-[13px]">
              <span>FEFO Atomic Sync</span>
              <span aria-hidden="true">·</span>
              <span>HITL Verified</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
