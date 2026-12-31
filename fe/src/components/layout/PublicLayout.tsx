import { useEffect, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { Link, Outlet, useNavigate } from 'react-router-dom';
import { ArrowUp, ArrowUpRight, QrCode, ShieldCheck, TrendingUp } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { id: 'platform', label: 'Kapabilitas' },
  { id: 'simulator', label: 'Simulasi dampak' },
  { id: 'how-it-works', label: 'Cara kerja' },
] as const;

type FooterLink = { label: string; section: string } | { label: string; to: string };

const FOOTER_COLUMNS: { title: string; links: FooterLink[] }[] = [
  {
    title: 'Kapabilitas',
    links: [
      { label: 'Investigasi proaktif', section: 'platform' },
      { label: 'Perencanaan strategi', section: 'platform' },
      { label: 'Eksekusi terkendali', section: 'platform' },
      { label: 'Evaluasi & umpan balik', section: 'platform' },
    ],
  },
  {
    title: 'Siklus Agen',
    links: [
      { label: 'Simulasi dampak', section: 'simulator' },
      { label: 'Cara kerja', section: 'how-it-works' },
    ],
  },
  {
    title: 'Ruang Kerja',
    links: [
      { label: 'Masuk', to: '/login' },
      { label: 'Buat akun toko', to: '/register' },
      { label: 'Kopi Ruang Rasa', to: '/toko/kopi-ruang-rasa' },
      { label: 'Roti Wangi Bakery', to: '/toko/roti-wangi-bakery' },
    ],
  },
];

/** Lencana yang mengambang di atas wordmark footer dan menghindar saat didekati kursor. */
const NUDGE_PIECES = [
  { id: 'fefo', label: 'Sinkronisasi FEFO', icon: ShieldCheck, left: '18%', top: '24%', rotate: -7, accent: 'bg-white text-n-royal' },
  { id: 'margin', label: '6 Pagar Keamanan', icon: TrendingUp, left: '50%', top: '54%', rotate: -3, accent: 'bg-n-mint text-n-navy' },
  { id: 'qr', label: 'Toko QR', icon: QrCode, left: '82%', top: '26%', rotate: 6, accent: 'bg-n-soft text-n-royal' },
] as const;

function scrollToSection(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** Kerangka landing (Page 1, D01): navbar gradasi biru (bar penuh lalu pill saat digulir), footer dengan kolom tautan, formulir mulai, dan wordmark interaktif. */
export default function PublicLayout() {
  const { user, store } = useAuth();
  const navigate = useNavigate();
  const [isScrolled, setIsScrolled] = useState(false);
  const [footerEmail, setFooterEmail] = useState('');
  const [nudgeOffsets, setNudgeOffsets] = useState<Record<string, { x: number; y: number }>>({});
  const wordmarkRef = useRef<HTMLDivElement | null>(null);
  const signedIn = Boolean(user && store);

  const handleFooterSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = footerEmail.trim();
    navigate(cleaned ? `/register?email=${encodeURIComponent(cleaned)}` : '/register');
  };

  const handleWordmarkMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = wordmarkRef.current?.getBoundingClientRect();
    if (!rect) return;
    const mx = ((e.clientX - rect.left) / rect.width) * 100;
    const my = ((e.clientY - rect.top) / rect.height) * 100;
    const next: Record<string, { x: number; y: number }> = {};
    for (const piece of NUDGE_PIECES) {
      const dx = parseFloat(piece.left) - mx;
      const dy = parseFloat(piece.top) - my;
      const dist = Math.hypot(dx, dy);
      if (dist < 26 && dist > 0.1) {
        const force = ((26 - dist) / 26) * 26;
        next[piece.id] = { x: (dx / dist) * force, y: (dy / dist) * force };
      } else {
        next[piece.id] = { x: 0, y: 0 };
      }
    }
    setNudgeOffsets(next);
  };

  useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-white font-sans text-n-navy">
      {/* Di posisi teratas navbar berupa bar persegi panjang selebar layar; saat digulir menyusut jadi pill mengambang. */}
      <header
        className={cn(
          'pointer-events-none fixed inset-x-0 top-0 z-40 transition-[padding] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]',
          isScrolled ? 'px-3 pt-3 sm:px-6 sm:pt-[22px]' : 'px-0 pt-0'
        )}
      >
        <div
          className={cn(
            'pointer-events-auto relative mx-auto flex items-center justify-between gap-3 border-b transition-[max-width,border-radius,padding,height,box-shadow,background-color,border-color,color] duration-500 [transition-timing-function:cubic-bezier(0.22,1,0.36,1)]',
            isScrolled
              ? 'h-[60px] max-w-[1168px] rounded-[40px] border-transparent bg-transparent pl-5 pr-2 text-white shadow-[0_18px_40px_-18px_rgba(12,40,103,0.55)] sm:h-[68px] sm:pl-8 sm:pr-3'
              : 'h-[68px] max-w-[100vw] rounded-none border-n-line bg-white px-[max(20px,calc((100vw_-_1168px)/2_+_32px))] text-n-navy shadow-none sm:h-[80px]'
          )}
        >
          {/* Lapisan gradasi muncul perlahan saat bar menyusut jadi pill */}
          <span
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-0 rounded-[inherit] bg-n-hero transition-opacity duration-500',
              isScrolled ? 'opacity-100' : 'opacity-0'
            )}
          />
          <Link
            to="/"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className={cn(
              'relative text-[26px] font-bold leading-none tracking-[-0.05em] transition-colors duration-500 sm:text-[32px]',
              isScrolled ? 'text-white' : 'text-n-royal'
            )}
          >
            nalaris
          </Link>

          <nav aria-label="Navigasi utama" className="relative hidden items-center gap-2 md:flex">
            {NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className={cn(
                  'h-12 rounded-full px-[29px] text-[15px] font-bold transition-colors',
                  isScrolled ? 'hover:bg-white/10' : 'hover:bg-n-soft hover:text-n-royal'
                )}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="relative flex items-center gap-1 sm:gap-2">
            {signedIn && store ? (
              <Link
                to="/dashboard"
                className={cn(
                  'inline-flex h-11 max-w-[220px] items-center gap-2 rounded-full px-5 text-[14px] font-bold transition-colors sm:h-12 sm:px-8 sm:text-[15px]',
                  isScrolled ? 'bg-white text-n-royal hover:bg-n-soft' : 'bg-n-royal text-white hover:bg-n-royal-hover'
                )}
              >
                <span className="truncate">{store.name}</span>
                <ArrowUpRight className="h-4 w-4 shrink-0" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className={cn(
                    'h-11 rounded-full px-4 text-[14px] font-bold leading-[44px] transition-colors sm:h-12 sm:px-7 sm:text-[15px] sm:leading-[48px]',
                    isScrolled ? 'hover:bg-white/10' : 'hover:bg-n-soft hover:text-n-royal'
                  )}
                >
                  Masuk
                </Link>
                <Link
                  to="/login"
                  className={cn(
                    'inline-flex h-11 items-center rounded-full px-5 text-[14px] font-bold transition-colors sm:h-12 sm:px-10 sm:text-[15px]',
                    isScrolled ? 'bg-white text-n-royal hover:bg-n-soft' : 'bg-n-royal text-white hover:bg-n-royal-hover'
                  )}
                >
                  Coba AI Agent
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="n-footer">
        <div className="mx-auto max-w-[1168px] px-5 pb-6 pt-9 sm:px-8 sm:pt-11">
          {/* Baris atas: tiga kolom tautan + formulir mulai */}
          <div className="grid grid-cols-1 gap-7 lg:grid-cols-12 lg:gap-6">
            <div className="grid grid-cols-2 gap-6 sm:grid-cols-3 lg:col-span-7">
              {FOOTER_COLUMNS.map((col) => (
                <div key={col.title}>
                  <p className="text-[15px] font-bold">{col.title}</p>
                  <ul className="mt-3 space-y-2 text-[14px] text-n-cloud">
                    {col.links.map((link) => (
                      <li key={link.label}>
                        {'to' in link ? (
                          <Link to={link.to} className="transition-colors hover:text-white hover:underline">
                            {link.label}
                          </Link>
                        ) : (
                          <button
                            type="button"
                            onClick={() => scrollToSection(link.section)}
                            className="text-left transition-colors hover:text-white hover:underline"
                          >
                            {link.label}
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            <div className="lg:col-span-5 lg:pl-6">
              <p className="text-[20px] font-medium leading-tight tracking-[-0.02em] sm:text-[22px]">Siap menjaga laba bisnis Anda?</p>
              {signedIn ? (
                <Link
                  to="/dashboard"
                  className="mt-3.5 inline-flex h-11 items-center gap-2 rounded-full bg-white px-7 text-[14px] font-bold text-n-royal transition-colors hover:bg-n-soft"
                >
                  Buka ruang kerja
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
              ) : (
                <form onSubmit={handleFooterSubmit} className="mt-3.5 flex flex-col gap-2.5 sm:flex-row">
                  <label htmlFor="footer-email" className="sr-only">
                    Email usaha
                  </label>
                  <input
                    id="footer-email"
                    name="footerEmail"
                    type="email"
                    value={footerEmail}
                    onChange={(e) => setFooterEmail(e.target.value)}
                    placeholder="anda@usahaanda.com"
                    className="h-11 w-full min-w-0 shrink-0 rounded-full border border-white/30 bg-white/10 px-4 text-[14px] text-white outline-none transition-colors placeholder:text-n-mist focus:border-white sm:w-auto sm:flex-1"
                  />
                  <button
                    type="submit"
                    className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-white px-6 text-[14px] font-bold text-n-royal transition-colors hover:bg-n-soft"
                  >
                    Mulai gratis
                    <ArrowUpRight className="h-4 w-4" />
                  </button>
                </form>
              )}
              <p className="mt-2.5 text-[12.5px] text-n-mist">Mulai dari 0 menu atau impor data stok dalam beberapa menit.</p>
            </div>
          </div>

          {/* Baris tengah: wordmark dengan lencana yang menghindar dari kursor */}
          <div
            ref={wordmarkRef}
            onMouseMove={handleWordmarkMouseMove}
            onMouseLeave={() => setNudgeOffsets({})}
            className="relative my-4 flex select-none items-center justify-center overflow-hidden py-3 sm:my-6 sm:py-4"
          >
            <p
              aria-hidden="true"
              className="w-full text-center text-[clamp(64px,16vw,184px)] font-bold leading-[0.9] tracking-[-0.06em] text-white"
            >
              nalaris
            </p>
            {NUDGE_PIECES.map(({ id, label, icon: Icon, left, top, rotate, accent }) => {
              const offset = nudgeOffsets[id] ?? { x: 0, y: 0 };
              return (
                <span
                  key={id}
                  aria-hidden="true"
                  style={{
                    left,
                    top,
                    transform: `translate(-50%, -50%) translate3d(${offset.x}px, ${offset.y}px, 0) rotate(${rotate}deg)`,
                  }}
                  className={cn(
                    'pointer-events-none absolute hidden items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12px] font-bold shadow-[0_12px_28px_-10px_rgba(6,24,70,0.55)] transition-transform duration-300 ease-out md:inline-flex',
                    accent
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-nowrap">{label}</span>
                </span>
              );
            })}
          </div>

          {/* Baris bawah */}
          <div className="flex flex-col items-center justify-between gap-3 border-t border-white/15 pt-4 text-[12.5px] text-n-cloud sm:flex-row">
            <p className="text-center sm:text-left">© 2026 Nalaris · Tech League 2026 · GDG on Campus IPB University</p>
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
              <span>Sinkronisasi stok FEFO</span>
              <span aria-hidden="true">·</span>
              <span>Persetujuan pemilik</span>
              <button
                type="button"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                className="inline-flex items-center gap-1.5 font-bold text-white hover:underline sm:ml-2"
              >
                Ke atas
                <ArrowUp className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
