import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUpRight, BarChart3, CheckCircle2, LineChart, Search, ShieldCheck } from 'lucide-react';
import { PHOTOS, usePageTitle, useSlidingIndicator } from '@/components/ds';
import { useAuth } from '@/context/AuthContext';
import { formatRp } from '@/lib/formatters';
import { cn } from '@/lib/utils';

const SCENARIO = {
  store: 'Kopi Ruang Rasa',
  city: 'Bogor',
  item: 'Mini Milk Pudding',
  addOnPrice: 5_000,
  coffeeOrders: 80,
  surplusPortions: 40,
};

const RATES = [10, 20, 40] as const;

const STEPS = [
  {
    no: '01',
    title: 'Investigasi masalah',
    body: 'Agen memantau stok FEFO, lonjakan biaya bahan baku, dan peran menu penarik pelanggan untuk menemukan kebocoran laba sebelum terlambat.',
  },
  {
    no: '02',
    title: 'Susun & validasi strategi',
    body: 'Kandidat promo disaring terhadap 6 pagar keamanan (anti-kanibalisasi, batas margin, stok prioritas, dan kapasitas jam operasional) dengan hitungan deterministik.',
  },
  {
    no: '03',
    title: 'Setujui & terapkan ke toko',
    body: 'Tidak ada promo yang aktif tanpa izin Anda. Tinjau kuota lalu setujui lewat web atau Telegram agar langsung aktif di halaman toko QR.',
  },
  {
    no: '04',
    title: 'Ukur hasil & evaluasi',
    body: 'Setelah berjalan, sistem membandingkan transaksi nyata hingga Hari+3 terhadap rata-rata 7 hari sebelumnya serta mengingat preferensi penolakan Anda.',
  },
] as const;

const MOCK_NAV = ['Pusat Keputusan', 'Katalog & Stok', 'Strategi AI', 'Operasional'] as const;
const MOCK_STATS = [
  { label: 'Temuan aktif', value: '2' },
  { label: 'Stok berisiko', value: 'Rp120.000' },
  { label: 'Pagar keamanan', value: '6/6 lolos', positive: true },
  { label: 'Kendali', value: 'Menunggu Anda' },
] as const;

const MOCK_TRACE = [
  { no: '01', label: 'Pindai batch FEFO & margin menu', detail: 'Susu segar surplus 6 L (DTE 1 hari)' },
  { no: '02', label: 'Saring upsell & 6 aturan aman', detail: 'Laba bersih tertinggi, tanpa kanibalisasi' },
  { no: '03', label: 'Susun draf promo & kuota aman', detail: '40 porsi · 08.00 sampai 21.00 WIB' },
] as const;

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function PlatformCard({
  icon: Icon,
  title,
  body,
  children,
}: {
  icon: typeof Search;
  title: string;
  body: string;
  children: ReactNode;
}) {
  return (
    <article className="flex flex-col rounded-card border border-n-line bg-white p-6 sm:p-7">
      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-n-soft text-n-royal">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <h3 className="mt-5 text-[21px] font-bold tracking-[-0.02em] text-n-navy">{title}</h3>
      <p className="mt-2 text-[15px] leading-[23px] text-n-muted">{body}</p>
      <div className="mt-6 flex-1 rounded-tile bg-n-cream p-4">{children}</div>
    </article>
  );
}

export default function LandingPage() {
  usePageTitle('AI Agent untuk Bisnis F&B');
  const { user, store } = useAuth();
  const [rate, setRate] = useState<(typeof RATES)[number]>(40);
  const [openStep, setOpenStep] = useState<string | null>('01');
  const rateIndicator = useSlidingIndicator(String(rate));

  const addOnOrders = Math.min(SCENARIO.surplusPortions, Math.round((SCENARIO.coffeeOrders * rate) / 100));
  const projected = addOnOrders * SCENARIO.addOnPrice;
  const signedIn = Boolean(user && store);
  const primaryTo = signedIn ? '/dashboard' : '/login';

  return (
    <div className="overflow-hidden">
      {/* Hero */}
      <section className="bg-[linear-gradient(180deg,#FFFFFF_0%,#EEF4FD_100%)] px-4 pb-14 pt-[112px] sm:px-[35px] sm:pb-[90px] sm:pt-[150px]">
        <div className="mx-auto max-w-[1168px] text-center">
          <p className="inline-flex items-center rounded-full bg-n-soft px-4 py-1.5 text-[13px] font-bold text-n-royal">
            AI Agent untuk Bisnis F&amp;B
          </p>
          <h1 className="mt-5 text-[42px] font-medium leading-[1.06] tracking-[-0.04em] sm:text-[74px]">
            <span className="block text-n-navy">Keputusan bisnis yang tepat,</span>
            <span className="block text-n-royal">sebelum keuntungan bocor.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-[660px] text-[16px] leading-[25px] text-n-muted sm:mt-8 sm:text-[20px] sm:leading-[30px]">
            NALARIS membantu Anda menginvestigasi kondisi bisnis, menyusun strategi terukur, dan menjalankan keputusan dengan persetujuan Anda.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 sm:mt-10 sm:gap-4">
            <Link to={primaryTo} className="n-btn-primary h-[52px] px-8 text-[16px] sm:h-14 sm:px-9 sm:text-[17px]">
              {signedIn ? 'Buka ruang kerja' : 'Coba AI Agent'}
              <ArrowUpRight className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={() => scrollToId('how-it-works')}
              className="inline-flex h-[52px] items-center gap-2 rounded-full border border-n-line bg-white px-8 text-[16px] font-bold text-n-royal transition-colors hover:bg-n-soft sm:h-14 sm:px-9 sm:text-[17px]"
            >
              Lihat cara kerja
              <ArrowDown className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Pratinjau siklus agen (bukan bar chart penjualan generik) */}
        <div
          className="mx-auto mt-12 max-w-[1144px] overflow-hidden rounded-card border border-n-line bg-white shadow-[0_40px_80px_-40px_rgba(16,38,83,0.35)] sm:mt-16"
          aria-hidden="true"
        >
          <div className="relative flex h-10 items-center border-b border-n-line px-5">
            <span className="flex gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[#F28B82]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#F6C453]" />
              <span className="h-2.5 w-2.5 rounded-full bg-[#6CC79A]" />
            </span>
            <span className="absolute inset-x-0 text-center text-[12px] text-n-muted">Contoh alur kerja · {SCENARIO.store}</span>
          </div>
          <div className="flex text-left">
            <div className="hidden w-[212px] shrink-0 bg-n-sidebar px-3.5 pb-8 pt-6 text-white md:block">
              <p className="px-3 text-[26px] font-bold tracking-[-0.05em]">nalaris</p>
              <ul className="mt-6 space-y-1.5">
                {MOCK_NAV.map((item, idx) => (
                  <li
                    key={item}
                    className={cn(
                      'rounded-field px-[18px] py-3 text-[14px] font-bold',
                      idx === 0 ? 'bg-white text-n-royal' : 'text-white'
                    )}
                  >
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="min-w-0 flex-1 bg-n-cream p-4 sm:p-[30px]">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-[20px] font-bold tracking-[-0.02em] text-n-navy sm:text-[26px]">Pusat Keputusan</p>
                <p className="truncate text-[12px] text-n-muted sm:text-[14px]">Data contoh · {SCENARIO.store}</p>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-y-4 rounded-tile bg-white p-4 sm:mt-6 sm:grid-cols-4 sm:p-5">
                {MOCK_STATS.map((stat, idx) => (
                  <div key={stat.label} className={cn('px-1 sm:px-5', idx > 0 && 'sm:border-l sm:border-n-line')}>
                    <p className="text-[12px] text-n-muted sm:text-[14px]">{stat.label}</p>
                    <p
                      className={cn(
                        'mt-1 text-[17px] font-bold tracking-[-0.02em] sm:text-[22px]',
                        'positive' in stat ? 'text-n-success' : 'text-n-navy'
                      )}
                    >
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:mt-5 lg:grid-cols-[minmax(0,1fr)_340px]">
                <div className="rounded-tile bg-white p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[15px] font-bold text-n-navy sm:text-[16px]">Jejak Investigasi Agen</p>
                    <span className="rounded-full bg-n-success-bg px-2.5 py-0.5 text-[11px] font-bold text-n-success">
                      Selesai
                    </span>
                  </div>
                  <ol className="mt-4 space-y-2.5">
                    {MOCK_TRACE.map((step) => (
                      <li key={step.no} className="flex items-start gap-3 rounded-field bg-n-cream px-3.5 py-2.5">
                        <span className="mt-0.5 text-[12px] font-bold tabular-nums text-n-royal">{step.no}</span>
                        <div className="min-w-0">
                          <p className="text-[13.5px] font-bold text-n-navy">{step.label}</p>
                          <p className="mt-0.5 text-[12px] text-n-muted">{step.detail}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
                <div className="rounded-tile bg-white p-4 sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[15px] font-bold text-n-navy sm:text-[16px]">Keputusan Pemilik</p>
                    <span className="rounded-full bg-n-warn-bg px-2.5 py-0.5 text-[11px] font-bold text-n-warn">
                      Menunggu persetujuan
                    </span>
                  </div>
                  <div className="mt-4 flex items-center gap-3.5">
                    <img src={PHOTOS.latte} alt="" className="h-[64px] w-[64px] rounded-field object-cover" />
                    <div className="min-w-0">
                      <p className="truncate text-[14.5px] font-bold text-n-navy">Es Kopi Susu Aren</p>
                      <p className="mt-0.5 truncate text-[13px] text-n-muted">+ {SCENARIO.item}</p>
                    </div>
                  </div>
                  <div className="mt-4 space-y-2 rounded-field bg-n-soft px-4 py-3 text-[13px]">
                    <div className="flex items-center justify-between">
                      <span className="text-n-muted">Harga add-on</span>
                      <span className="font-bold text-n-royal">+{formatRp(SCENARIO.addOnPrice)}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-n-muted">Kuota aman</span>
                      <span className="font-bold text-n-navy">{SCENARIO.surplusPortions} porsi</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Empat kapabilitas utama */}
      <section id="platform" className="scroll-mt-28 px-4 py-14 sm:px-[35px] sm:py-[100px]">
        <div className="mx-auto max-w-[1168px]">
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-n-royal sm:text-[13px]">Empat kapabilitas utama</p>
          <h2 className="mt-3 text-[34px] font-medium leading-[1.06] tracking-[-0.04em] text-n-navy sm:mt-4 sm:text-[56px]">
            Satu siklus dari temuan ke hasil.
          </h2>
          <div className="mt-8 grid grid-cols-1 gap-4 sm:mt-12 sm:grid-cols-2 sm:gap-5 xl:grid-cols-4">
            <PlatformCard
              icon={Search}
              title="Investigasi Proaktif"
              body="Pantau batch FEFO, lonjakan biaya bahan, dan menu penarik pelanggan sebelum margin tergerus."
            >
              <ul className="space-y-2">
                <li className="flex items-center justify-between gap-2 rounded-field bg-white px-3 py-2 text-[13px]">
                  <span className="truncate font-bold text-n-navy">Susu segar</span>
                  <span className="shrink-0 rounded-full bg-n-warn-bg px-2.5 py-0.5 text-[11px] font-bold text-n-warn">DTE 1 hari</span>
                </li>
                <li className="flex items-center justify-between gap-2 rounded-field bg-white px-3 py-2 text-[13px]">
                  <span className="truncate font-bold text-n-navy">Biji kopi</span>
                  <span className="shrink-0 rounded-full bg-n-success-bg px-2.5 py-0.5 text-[11px] font-bold text-n-success">18 hari</span>
                </li>
              </ul>
            </PlatformCard>

            <PlatformCard
              icon={BarChart3}
              title="Perencanaan Strategi"
              body="Saring upsell anti-kanibalisasi, hitung proyeksi 3 skenario, dan siapkan draf PO restok berbasis data."
            >
              <div className="flex items-center gap-3">
                <img src={PHOTOS.croissant} alt="" className="h-14 w-14 shrink-0 rounded-field object-cover" loading="lazy" />
                <div className="min-w-0 text-[13px]">
                  <p className="text-n-muted">Rekomendasi tervalidasi</p>
                  <p className="font-bold text-n-navy">Laba bersih tertinggi</p>
                  <p className="mt-0.5 font-bold text-n-royal">Kuota aman harian</p>
                </div>
              </div>
            </PlatformCard>

            <PlatformCard
              icon={ShieldCheck}
              title="Eksekusi Terkendali"
              body="Setiap draf melewati 6 pagar keamanan dan menunggu persetujuan pemilik via web atau Telegram."
            >
              <dl className="space-y-2 text-[13px]">
                <div className="flex justify-between gap-2">
                  <dt className="text-n-muted">Audit keamanan</dt>
                  <dd className="font-bold text-n-success">6/6 lolos</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-n-muted">Kanal toko</dt>
                  <dd className="font-bold text-n-navy">Web &amp; QR</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-n-muted">Status</dt>
                  <dd className="rounded-full bg-n-soft px-2.5 py-0.5 text-[11px] font-bold text-n-royal">Persetujuan pemilik</dd>
                </div>
              </dl>
            </PlatformCard>

            <PlatformCard
              icon={LineChart}
              title="Evaluasi & Umpan Balik"
              body="Bandingkan transaksi nyata hingga Hari+3 terhadap baseline 7 hari dan simpan preferensi pemilik."
            >
              <div className="space-y-2 text-[13px]">
                <div className="flex items-center gap-2 font-bold text-n-navy">
                  <CheckCircle2 className="h-4 w-4 text-n-success" />
                  <span>Anti-kanibalisasi terukur</span>
                </div>
                <div className="flex justify-between text-n-muted">
                  <span>Jendela evaluasi</span>
                  <span className="font-bold text-n-navy">Hari+3</span>
                </div>
                <p className="text-[12px] text-n-muted">Tercatat jujur dari struk aktual toko.</p>
              </div>
            </PlatformCard>
          </div>
        </div>
      </section>

      {/* Simulasi dampak */}
      <section id="simulator" className="scroll-mt-28 px-4 sm:px-[35px]">
        <div className="mx-auto max-w-[1168px] rounded-card bg-n-royal px-5 py-8 text-white sm:rounded-section sm:px-[70px] sm:py-16">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-16">
            <div>
              <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-n-mint sm:text-[13px]">Simulasi ilustrasi</p>
              <h2 className="mt-4 text-[32px] font-medium leading-[1.06] tracking-[-0.04em] sm:mt-6 sm:text-[52px]">
                Bagaimana jika sebagian pelanggan menambah menu pasangan?
              </h2>
              <p className="mt-5 max-w-[440px] text-[16px] leading-[25px] text-[#DFEBFF] sm:mt-7 sm:text-[18px] sm:leading-[28px]">
                Kuota aman {SCENARIO.surplusPortions} porsi {SCENARIO.item} dari {SCENARIO.coffeeOrders} pesanan kopi harian. Pilih asumsi konversi di bawah.
              </p>
              <div
                ref={rateIndicator.containerRef}
                className="relative mt-6 grid grid-cols-3 gap-3 sm:mt-10 sm:flex"
                role="group"
                aria-label="Asumsi tingkat konversi"
              >
                {rateIndicator.rect && (
                  <span
                    aria-hidden="true"
                    style={{
                      width: rateIndicator.rect.width,
                      height: rateIndicator.rect.height,
                      transform: `translate3d(${rateIndicator.rect.left}px, ${rateIndicator.rect.top}px, 0)`,
                      transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    className={cn(
                      'pointer-events-none absolute left-0 top-0 z-10 rounded-full bg-n-mint will-change-transform motion-reduce:transition-none',
                      rateIndicator.animate && 'transition-[transform,width,height] duration-300'
                    )}
                  />
                )}
                {RATES.map((r) => (
                  <button
                    key={r}
                    ref={(el) => rateIndicator.setItemRef(String(r), el)}
                    type="button"
                    aria-pressed={rate === r}
                    onClick={() => setRate(r)}
                    className={cn(
                      'h-[52px] rounded-full bg-[#2455D0] text-[18px] font-bold transition-colors active:transform-none sm:h-[58px] sm:w-[136px] sm:text-[20px]',
                      rate === r ? 'text-n-navy' : 'text-white hover:bg-[#2C60DE]'
                    )}
                  >
                    <span className="relative z-20">{r}%</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="rounded-card bg-[#EFF5FD] px-5 pb-7 pt-7 text-n-navy sm:px-8 sm:pt-9">
              <p className="text-center text-[22px] font-bold tracking-[-0.03em] sm:text-[26px]">{SCENARIO.store}</p>
              <p className="mt-2 text-center text-[11px] font-bold uppercase tracking-[0.08em] text-n-muted sm:text-[12px]">
                {SCENARIO.city}
                <span className="mx-3">/</span>
                Pratinjau promo
              </p>
              <div className="mt-5 border-t-2 border-dashed border-n-mist pt-5 sm:mt-6">
                <div className="flex justify-between text-[15px] sm:text-[16px]">
                  <span>{SCENARIO.item}</span>
                  <span className="font-bold tabular-nums">+{formatRp(SCENARIO.addOnPrice)}</span>
                </div>
                <div className="mt-3 flex justify-between text-[15px] sm:text-[16px]">
                  <span>Pesanan dengan tambahan</span>
                  <span className="font-bold tabular-nums">
                    {addOnOrders} / {SCENARIO.coffeeOrders}
                  </span>
                </div>
              </div>
              <div className="mt-5 border-t-2 border-dashed border-n-mist pt-5">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-n-royal sm:text-[12px]">Estimasi tambahan omzet kotor</p>
                <p
                  className="mt-2 text-[40px] font-bold leading-none tracking-[-0.04em] tabular-nums text-n-royal sm:text-[52px]"
                  aria-live="polite"
                >
                  +{formatRp(projected)}
                </p>
                <p className="mt-3 text-[13px] text-n-muted">
                  Simulasi ilustrasi · Sebelum biaya bahan tambahan dan komisi kanal
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Cara kerja */}
      <section id="how-it-works" className="mt-14 scroll-mt-28 bg-[#EFF5FD] px-4 py-14 sm:mt-[100px] sm:px-[35px] sm:py-[100px]">
        <div className="mx-auto grid max-w-[1168px] grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,520fr)_minmax(0,600fr)] lg:gap-[90px]">
          <div className="aspect-[520/500] overflow-hidden rounded-card sm:rounded-section">
            <img src={PHOTOS.barista} alt="Barista menyiapkan pesanan kopi dan pastry" className="h-full w-full object-cover" />
          </div>
          <div>
            <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-n-royal sm:text-[13px]">Cara kerja</p>
            <h2 className="mt-3 text-[34px] font-medium leading-[1.06] tracking-[-0.04em] text-n-navy sm:mt-4 sm:text-[54px]">
              Empat langkah dalam satu siklus.
            </h2>
            <ol className="mt-6 sm:mt-10">
              {STEPS.map((step) => {
                const open = openStep === step.no;
                return (
                  <li key={step.no} className="border-t border-n-mist">
                    <button
                      type="button"
                      aria-expanded={open}
                      onClick={() => setOpenStep(open ? null : step.no)}
                      className="flex w-full items-center gap-6 py-5 text-left sm:gap-10 sm:py-7"
                    >
                      <span className="w-6 text-[15px] font-bold text-n-royal sm:text-[18px]">{step.no}</span>
                      <span className="flex-1 text-[19px] font-bold tracking-[-0.02em] text-n-navy sm:text-[24px]">{step.title}</span>
                      <ArrowUpRight
                        className={cn('h-5 w-5 shrink-0 text-n-royal transition-transform', open && 'rotate-90')}
                        aria-hidden="true"
                      />
                    </button>
                    {open && (
                      <p className="-mt-2 pb-6 pl-12 text-[15px] leading-[23px] text-n-muted sm:-mt-3 sm:pb-8 sm:pl-16 sm:text-[16px] sm:leading-[25px]">
                        {step.body}
                      </p>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
      </section>

      <div className="h-14 sm:h-[100px]" />
    </div>
  );
}
