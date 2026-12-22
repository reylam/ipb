import type { CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Coffee,
  Croissant,
  CupSoda,
  UtensilsCrossed,
} from 'lucide-react';
import Reveal from '@/components/ui/Reveal';
import { cn } from '@/lib/utils';

const BUSINESS_CARDS = [
  {
    type: 'COFFEE_SHOP',
    icon: Coffee,
    title: 'Kedai Kopi / Kafe',
    subtitle: 'Kopi susu, espresso, snack & dessert',
    titleClass: 'text-[#043FA5]',
    glowColor: 'rgba(4, 63, 165, 0.16)',
  },
  {
    type: 'BAKERY_PASTRY',
    icon: Croissant,
    title: 'Bakery & Pastry',
    subtitle: 'Croissant, roti, cake & krim segar',
    titleClass: 'text-[#15803D]',
    glowColor: 'rgba(34, 197, 94, 0.17)',
  },
  {
    type: 'FAST_CASUAL',
    icon: UtensilsCrossed,
    title: 'Resto & Rice Bowl',
    subtitle: 'Ayam, nasi bowl, sambal & minuman',
    titleClass: 'text-[#991B1B]',
    glowColor: 'rgba(239, 68, 68, 0.15)',
  },
  {
    type: 'BEVERAGE_BAR',
    icon: CupSoda,
    title: 'Minuman Kekinian',
    subtitle: 'Boba, matcha, teh buah & topping',
    titleClass: 'text-slate-700',
    glowColor: 'rgba(100, 116, 139, 0.16)',
  },
] as const;

const TIMELINE_STEPS = [
  {
    id: 'step-1',
    title: '1. Catat Bahan & Resep',
    description:
      'Masukkan bahan baku, harga terbaru, stok per batch dengan tanggal kedaluwarsa, dan takaran resep tiap menu.',
    desktopSide: 'left' as const,
  },
  {
    id: 'step-2',
    title: '2. Analisis Agen AI',
    description:
      'Saat biaya naik atau stok menumpuk, agen menghitung HPP, margin, dan skenario promo secara deterministik.',
    desktopSide: 'right' as const,
  },
  {
    id: 'step-3',
    title: '3. Setujui & Jalankan di Toko',
    description:
      'Tidak ada promo aktif sebelum Anda tekan Approve. Setelah disetujui, penawaran langsung berjalan di halaman toko Anda.',
    desktopSide: 'left' as const,
  },
] as const;

export default function LandingPage() {
  return (
    <div className="bg-white">
      {/* HERO BANNER — exact PATRA blue gradient + staggered text entrance + cloud wave */}
      <section
        id="beranda"
        className="relative scroll-mt-16 overflow-x-clip bg-[#043FA5]"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute inset-0 bg-gradient-to-r from-[#043FA5] via-[#0C4AB2] to-[#1559C4]" />
          <div className="absolute -right-20 -top-24 h-80 w-80 rounded-full bg-[#73A6E9]/25 blur-3xl" />
          <div className="absolute bottom-6 left-10 h-60 w-60 rounded-full bg-white/10 blur-3xl" />
        </div>

        <div className="relative mx-auto max-w-7xl px-4 pb-24 pt-12 sm:px-6 sm:pb-28 sm:pt-16 lg:px-10 lg:pb-32 lg:pt-20">
          <div className="max-w-2xl">
            <h1
              style={{ '--enter-delay': '40ms' } as CSSProperties}
              className="animate-hero-text text-[28px] font-extrabold leading-[1.13] tracking-[-0.02em] text-white sm:text-[40px] lg:text-[46px]"
            >
              Kendalikan Margin &amp; Stok Usaha F&amp;B Bersama Agen AI
            </h1>
            <p
              style={{ '--enter-delay': '160ms' } as CSSProperties}
              className="animate-hero-text mt-4 max-w-[520px] text-xs leading-relaxed text-white/90 sm:text-sm"
            >
              Hubungkan harga bahan baku dan stok kedaluwarsa langsung ke strategi promo toko Anda — terhitung akurat dan tetap di bawah persetujuan pemilik.
            </p>

            <div
              style={{ '--enter-delay': '280ms' } as CSSProperties}
              className="animate-hero-text mt-7 flex flex-wrap items-center gap-3"
            >
              <Link
                to="/register"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-white px-5 text-xs font-bold text-[#043FA5] shadow-md transition hover:bg-slate-100 sm:text-sm"
              >
                <span>Daftar Usaha</span>
                <ArrowRight className="h-4 w-4 text-[#043FA5]" />
              </Link>
              <Link
                to="/login"
                className="inline-flex min-h-[44px] items-center justify-center rounded-lg border border-white/50 bg-white/10 px-5 text-xs font-semibold text-white transition hover:bg-white/20 sm:text-sm"
              >
                Masuk ke Akun
              </Link>
            </div>
          </div>
        </div>

        <svg
          viewBox="0 0 1440 120"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -bottom-px z-20 h-14 w-full sm:h-20 lg:h-24"
        >
          <path
            d="M0,120 L0,64
               C28,38 72,38 102,60
               C126,28 178,24 210,56
               C238,34 282,36 306,64
               C338,44 386,48 412,72
               C446,52 496,54 526,76
               C558,54 612,52 644,74
               C678,56 728,58 756,78
               C792,50 848,48 880,72
               C914,42 968,42 1000,68
               C1036,34 1094,32 1126,64
               C1160,28 1222,26 1256,58
               C1292,22 1356,22 1392,56
               C1414,42 1430,44 1440,56
               L1440,120 Z"
            fill="#FFFFFF"
          />
        </svg>
      </section>

      {/* SECTION 2 — 4-Card Radial-Glow Grid with staggered scroll Reveal */}
      <section
        id="jenis-usaha"
        className="mx-auto max-w-7xl scroll-mt-16 px-4 pb-10 pt-6 sm:px-6 sm:pb-12 sm:pt-8 lg:px-10"
      >
        <Reveal>
          <h2 className="text-lg font-extrabold tracking-tight text-[#043FA5] sm:text-2xl">
            Pilih Jenis Usaha F&amp;B
          </h2>
        </Reveal>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:gap-4 lg:mt-5 lg:grid-cols-4 lg:gap-5">
          {BUSINESS_CARDS.map(
            ({ type, icon: Icon, title, subtitle, titleClass, glowColor }, idx) => (
              <Reveal key={type} delay={idx * 80} className="h-full">
                <Link
                  to={`/register?type=${type}`}
                  style={{
                    backgroundImage: `radial-gradient(circle at 86% 14%, ${glowColor}, transparent 68%)`,
                  }}
                  className="card-lift flex h-full flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_6px_22px_-10px_rgba(15,23,42,0.14)] hover:shadow-[0_14px_30px_-12px_rgba(15,23,42,0.22)] sm:p-5"
                >
                  <div>
                    <Icon className={cn('h-5 w-5', titleClass)} />
                    <h3
                      className={cn(
                        'mt-3 text-xs font-extrabold leading-snug sm:text-sm',
                        titleClass
                      )}
                    >
                      {title}
                    </h3>
                    <p className="mt-1 text-[11px] leading-snug text-slate-500">
                      {subtitle}
                    </p>
                  </div>
                  <span className="mt-4 inline-flex items-center gap-1 text-[11px] font-bold text-[#043FA5]">
                    <span>Mulai</span>
                    <ArrowRight className="h-3 w-3" />
                  </span>
                </Link>
              </Reveal>
            )
          )}
        </div>
      </section>

      {/* SECTION 3 — Zigzag Speech-Bubble Timeline with Reveal + spring node pop */}
      <section
        id="alur-kerja"
        className="scroll-mt-16 overflow-hidden bg-gradient-to-b from-white via-[#F1F6FE] to-[#DCEBFF] pb-16 pt-8 sm:pb-20 sm:pt-10"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-10">
          <Reveal>
            <h2 className="text-lg font-extrabold tracking-tight text-[#043FA5] sm:text-2xl">
              Alur Kerja Terpadu
            </h2>
          </Reveal>

          <div className="relative mx-auto mt-8 max-w-5xl sm:mt-10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-6 left-[25px] top-6 z-0 w-5 rounded-full bg-slate-200/95 sm:left-[29px] sm:w-6 md:left-1/2 md:w-8 md:-translate-x-1/2"
            />

            <div>
              {TIMELINE_STEPS.map((step, index) => {
                const isRightDesktop = step.desktopSide === 'right';
                return (
                  <Reveal
                    key={step.id}
                    from={isRightDesktop ? 'right' : 'left'}
                    delay={index * 70}
                  >
                    <div
                      className={cn(
                        'relative grid grid-cols-[56px_1fr] items-center gap-3.5 sm:grid-cols-[64px_1fr] sm:gap-5 md:grid-cols-[1fr_92px_1fr] md:gap-6',
                        index < TIMELINE_STEPS.length - 1 ? 'pb-7 sm:pb-9 md:pb-12' : ''
                      )}
                    >
                      <div className="relative z-10 flex justify-center md:col-start-2 md:row-start-1">
                        <span className="reveal-node h-11 w-11 rounded-full border-[4px] border-[#043FA5] bg-[#649EEB] shadow-[0_6px_16px_-4px_rgba(4,63,165,0.45)] sm:h-12 sm:w-12 md:h-14 md:w-14 md:border-[5px]" />
                      </div>

                      <div
                        className={cn(
                          'card-lift relative z-10 rounded-2xl border border-slate-200/80 bg-white p-4 shadow-[0_12px_28px_-14px_rgba(4,63,165,0.22)] sm:p-5 md:row-start-1 md:p-6',
                          isRightDesktop ? 'md:col-start-3' : 'md:col-start-1'
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'pointer-events-none absolute top-1/2 h-0 w-0 -translate-y-1/2 border-y-[10px] border-y-transparent md:border-y-[12px]',
                            isRightDesktop
                              ? '-left-3.5 border-r-[15px] border-r-white md:-left-4 md:border-r-[18px]'
                              : '-left-3.5 border-r-[15px] border-r-white md:left-auto md:-right-4 md:border-l-[18px] md:border-r-0 md:border-l-white'
                          )}
                        />

                        <h3 className="text-sm font-extrabold text-[#043FA5] sm:text-base lg:text-lg">
                          {step.title}
                        </h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#043FA5]/80 lg:text-[13px]">
                          {step.description}
                        </p>
                      </div>
                    </div>
                  </Reveal>
                );
              })}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
