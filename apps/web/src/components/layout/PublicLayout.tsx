import { useEffect, useState } from 'react';
import { Link, Outlet } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { BrandWordmark } from '@/components/ui/BrandLogo';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';

type SectionId = 'beranda' | 'jenis-usaha' | 'alur-kerja';

const NAV_ITEMS: { id: SectionId; label: string; href: string }[] = [
  { id: 'beranda', label: 'Beranda', href: '#beranda' },
  { id: 'jenis-usaha', label: 'Jenis Usaha', href: '#jenis-usaha' },
  { id: 'alur-kerja', label: 'Alur Kerja', href: '#alur-kerja' },
];

export default function PublicLayout() {
  const { user, store } = useAuth();
  const [activeSection, setActiveSection] = useState<SectionId>('beranda');

  useEffect(() => {
    const sections = NAV_ITEMS.map((n) => document.getElementById(n.id)).filter(
      (el): el is HTMLElement => Boolean(el)
    );
    if (sections.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target.id) {
          setActiveSection(visible[0].target.id as SectionId);
        }
      },
      { rootMargin: '-25% 0px -50% 0px', threshold: [0.1, 0.3, 0.6] }
    );
    sections.forEach((s) => observer.observe(s));
    return () => observer.disconnect();
  }, []);

  const handleNavClick = (id: SectionId) => {
    setActiveSection(id);
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="flex min-h-screen flex-col bg-white text-slate-900">
      <header className="sticky top-0 z-40 border-b border-slate-100 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-10">
          <Link
            to="/"
            onClick={() => handleNavClick('beranda')}
            className="shrink-0"
          >
            <BrandWordmark compact subtitle="Agen Profit UMKM F&B" />
          </Link>

          <div className="flex items-center gap-5 lg:gap-7">
            <nav
              aria-label="Navigasi Utama"
              className="hidden h-16 items-stretch gap-6 md:flex"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={cn(
                      'relative inline-flex items-center px-1 text-[13px] font-semibold transition-colors',
                      isActive ? 'text-[#043FA5]' : 'text-slate-400 hover:text-[#043FA5]'
                    )}
                  >
                    <span>{item.label}</span>
                    {isActive && (
                      <span
                        className="absolute inset-x-0 bottom-0 h-[2.5px] rounded-full bg-[#043FA5] transition-all duration-200"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="flex items-center gap-2 sm:gap-2.5">
              {user && store ? (
                <Link
                  to="/dashboard"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#002870] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#043FA5]"
                >
                  <span className="max-w-[140px] truncate">{store.name}</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    className="rounded-lg px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-[#043FA5]"
                  >
                    Masuk
                  </Link>
                  <Link
                    to="/register"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#002870] px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#043FA5] sm:px-4"
                  >
                    <span>Daftar Usaha</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-100 bg-white py-5">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-10">
          <p className="font-bold text-[#043FA5]">NALARIS</p>
          <p>Tech League 2026 — GDG on Campus IPB University</p>
        </div>
      </footer>
    </div>
  );
}
