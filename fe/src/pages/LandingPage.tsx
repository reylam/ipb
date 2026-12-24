import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  Bot,
  Check,
  ChevronRight,
  Coffee,
  Croissant,
  CupSoda,
  Database,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Globe,
  Hash,
  Layers,
  LayoutDashboard,
  LayoutGrid,
  Lock,
  MessageSquare,
  Package,
  QrCode,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Store,
  Table2,
  TrendingUp,
  Truck,
  UtensilsCrossed,
  Webhook,
  Workflow,
} from 'lucide-react';
import { BrandMark } from '@/components/ui/BrandLogo';
import Reveal from '@/components/ui/Reveal';
import { cn } from '@/lib/utils';

type ChannelKey = 'DIRECT_WEB' | 'SHOPEEFOOD' | 'GOFOOD' | 'GRABFOOD';

const CHANNELS: Record<
  ChannelKey,
  { label: string; commission: number; badge: string }
> = {
  DIRECT_WEB: { label: 'Direct Storefront', commission: 0, badge: '0% fee' },
  SHOPEEFOOD: { label: 'ShopeeFood', commission: 0.15, badge: '15% fee' },
  GOFOOD: { label: 'GoFood', commission: 0.2, badge: '20% fee' },
  GRABFOOD: { label: 'GrabFood', commission: 0.2, badge: '20% fee' },
};

const HERO_BAR_DATA = [
  { day: 'Mon', height: 46, value: 'Rp 1.8M' },
  { day: 'Tue', height: 58, value: 'Rp 2.1M' },
  { day: 'Wed', height: 92, value: 'Rp 2.9M', highlight: true },
  { day: 'Thu', height: 84, value: 'Rp 2.6M', highlight: true },
  { day: 'Fri', height: 64, value: 'Rp 2.2M' },
  { day: 'Sat', height: 70, value: 'Rp 2.4M' },
  { day: 'Sun', height: 54, value: 'Rp 1.9M' },
  { day: 'Mon+', height: 48, value: 'Rp 1.8M' },
];

const BUSINESS_FORMATS = [
  { label: 'Coffee Shops', type: 'COFFEE_SHOP', icon: Coffee },
  { label: 'Bakery & Pastry', type: 'BAKERY_PASTRY', icon: Croissant },
  { label: 'Fast Casual', type: 'FAST_CASUAL', icon: UtensilsCrossed },
  { label: 'Beverage Bars', type: 'BEVERAGE_BAR', icon: CupSoda },
  { label: 'Multi-Outlet Kitchens', type: 'CUSTOM', icon: Store },
] as const;

const METRICS = [
  {
    value: '<5ms',
    title: 'Local ML inference speed',
    subtitle: 'Holt-Winters, Z-Score & basket lift run locally at zero LLM cost',
  },
  {
    value: '7',
    title: 'Deterministic analytics tools',
    subtitle: 'Every HPP, FEFO, and scenario calculation verified in code',
  },
  {
    value: '5',
    title: 'Finance & risk guardrails',
    subtitle: 'Automated critic audit before any promo reaches your approval queue',
  },
  {
    value: '100%',
    title: 'Owner-approved actions',
    subtitle: 'Nothing goes live on your storefront until you click Approve',
  },
] as const;

const ECOSYSTEM_TILES: readonly {
  label: string;
  icon?: typeof FileSpreadsheet;
  muted?: boolean;
  center?: boolean;
}[] = [
  { label: 'GoFood', icon: Truck, muted: true },
  { label: 'GrabFood', icon: ShoppingBag, muted: false },
  { label: 'ShopeeFood', icon: ShoppingBag, muted: false },
  { label: 'Direct Web', icon: Globe, muted: true },
  { label: 'Excel .xlsx', icon: FileSpreadsheet, muted: false },
  { label: 'Google Sheets', icon: Table2, muted: false },
  { label: 'POS CSV', icon: Receipt, muted: false },
  { label: 'QR Menu', icon: QrCode, muted: false },
  { label: 'FEFO Ledger', icon: Package, muted: false },
  { label: 'NALARIS', center: true },
  { label: 'Discord Hook', icon: MessageSquare, muted: false },
  { label: 'Slack Hook', icon: Hash, muted: false },
  { label: 'n8n Flow', icon: Workflow, muted: true },
  { label: 'PDF Report', icon: FileText, muted: false },
  { label: 'Kasavana Matrix', icon: LayoutGrid, muted: false },
  { label: 'Supabase DB', icon: Database, muted: true },
];

function formatIdr(value: number): string {
  return `Rp ${Math.round(value).toLocaleString('id-ID')}`;
}

function EmailCaptureForm({
  id,
  ctaLabel = 'Get started free',
}: {
  id: string;
  ctaLabel?: string;
}) {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = email.trim();
    if (cleaned) {
      navigate(`/register?email=${encodeURIComponent(cleaned)}`);
    } else {
      navigate('/register');
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto flex w-full max-w-[460px] flex-col gap-2 rounded-[18px] border border-slate-200/90 bg-white p-1.5 shadow-[0_10px_30px_-10px_rgba(4,63,165,0.12)] sm:flex-row sm:items-center"
    >
      <label htmlFor={id} className="sr-only">
        Work email
      </label>
      <input
        id={id}
        type="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="Enter your work email"
        className="h-11 flex-1 rounded-xl bg-transparent px-4 text-[14px] text-slate-900 placeholder:text-slate-400 focus:outline-none"
      />
      <button
        type="submit"
        className="inline-flex h-11 shrink-0 items-center justify-center rounded-[13px] bg-[#043FA5] px-5 text-[14px] font-medium text-white transition hover:bg-[#033285]"
      >
        {ctaLabel}
      </button>
    </form>
  );
}

export default function LandingPage() {
  const [channel, setChannel] = useState<ChannelKey>('DIRECT_WEB');
  const [milkShock, setMilkShock] = useState(false);

  const menuPrice = 24000;
  const baseHpp = milkShock ? 12800 : 10900;
  const commissionRp = menuPrice * CHANNELS[channel].commission;
  const netMarginRp = menuPrice - commissionRp - baseHpp;
  const marginPct = Math.round((netMarginRp / menuPrice) * 1000) / 10;

  return (
    <div className="bg-white text-slate-900">
      {/* 1. HERO + INTERACTIVE BROWSER-FRAMED DASHBOARD PREVIEW */}
      <section className="relative overflow-hidden bg-white pb-16 pt-14 sm:pb-24 sm:pt-20 lg:pt-24">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-[210px] h-[540px]"
          style={{
            background:
              'radial-gradient(62% 58% at 50% 42%, rgba(169, 212, 255, 0.36) 0%, rgba(220, 235, 255, 0.42) 38%, rgba(244, 247, 252, 0.25) 68%, rgba(255, 255, 255, 0) 100%)',
          }}
        />

        <div className="relative mx-auto max-w-[1312px] px-5 sm:px-8 lg:px-12">
          <div className="mx-auto max-w-[780px] text-center">
            <h1 className="animate-hero-text text-[38px] font-normal leading-[1.08] tracking-[-0.035em] text-slate-900 sm:text-[52px] lg:text-[60px]">
              The profit operating system for modern F&amp;B teams
            </h1>
            <p
              style={{ '--enter-delay': '90ms' } as React.CSSProperties}
              className="animate-hero-text mx-auto mt-5 max-w-[600px] text-[16px] font-normal leading-[1.5] text-slate-600 sm:text-[18px]"
            >
              NALARIS connects ingredient costs, FEFO batch expiry, and AI
              merchandising into one real-time dashboard, keeping margins
              protected under owner control.
            </p>

            <div
              style={{ '--enter-delay': '170ms' } as React.CSSProperties}
              className="animate-hero-text mt-8"
            >
              <EmailCaptureForm id="hero-email" />
              <p className="mt-3.5 text-[13px] text-slate-500">
                Start from 0 SKUs or import Excel · Owner approval before every live promo
              </p>
            </div>
          </div>

          {/* macOS Browser-Framed Product Dashboard Preview */}
          <Reveal delay={120} className="mt-12 sm:mt-14">
            <div className="overflow-hidden rounded-[20px] border border-slate-200/90 bg-white shadow-[0_24px_70px_-24px_rgba(4,63,165,0.16)]">
              <div className="flex h-10 items-center justify-between border-b border-slate-100 bg-[#F8FAFC] px-4">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#FEBC2E]" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
                </div>
                <div className="hidden items-center gap-1.5 rounded-md border border-slate-200/80 bg-white px-8 py-1 text-[11px] text-slate-500 sm:flex">
                  <Lock className="h-3 w-3 text-slate-400" />
                  <span>https://app.nalaris.id/dashboard</span>
                </div>
                <div className="w-12" />
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12">
                <aside className="hidden border-r border-slate-100 bg-white p-4 lg:col-span-2 lg:block">
                  <div className="flex items-center gap-2 px-2 pb-5 pt-1">
                    <BrandMark className="h-6 w-6 rounded-md" />
                    <span className="text-[14px] font-semibold tracking-tight text-[#043FA5]">
                      nalaris
                    </span>
                  </div>
                  <div className="space-y-1 text-[12px]">
                    {[
                      { icon: LayoutDashboard, label: 'Dashboard', active: true },
                      { icon: Package, label: 'Catalog & FEFO' },
                      { icon: Bot, label: 'AI Strategist' },
                      { icon: FlaskConical, label: 'R&D Lab' },
                      { icon: Activity, label: 'Live Operations' },
                      { icon: BarChart3, label: 'Evaluations' },
                      { icon: Store, label: 'Storefront' },
                    ].map(({ icon: Icon, label, active }) => (
                      <div
                        key={label}
                        className={cn(
                          'flex items-center gap-2.5 rounded-lg px-2.5 py-2 font-medium',
                          active ? 'bg-[#EEF5FF] text-[#043FA5]' : 'text-slate-500'
                        )}
                      >
                        <Icon className="h-3.5 w-3.5" />
                        <span>{label}</span>
                      </div>
                    ))}
                  </div>
                </aside>

                <div className="bg-[#F8FAFC] p-4 sm:p-6 lg:col-span-10">
                  <div className="flex items-center justify-between pb-5">
                    <div>
                      <p className="text-[15px] font-semibold text-slate-900">
                        Dashboard
                      </p>
                      <p className="text-[12px] text-slate-500">
                        Kopi Ruang Rasa · Live telemetry
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="hidden rounded-full border border-[#C7DCFA] bg-[#EEF5FF] px-3 py-1 text-[11px] font-medium text-[#043FA5] sm:inline-flex">
                        FEFO Active
                      </span>
                      <span className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-500">
                        <Bell className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 divide-y divide-slate-200/80 rounded-xl border border-slate-200/80 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
                    {[
                      {
                        label: 'Net Contribution (7d)',
                        value: 'Rp 14.82M',
                        delta: '6.4% vs last week',
                        positive: true,
                      },
                      {
                        label: 'Avg Food Cost (HPP)',
                        value: '31.4%',
                        delta: '2.1% below cap',
                        positive: true,
                      },
                      {
                        label: 'Expiring Stock (DTE)',
                        value: '2 Batches',
                        delta: 'Fresh Milk · 36h left',
                        positive: false,
                      },
                      {
                        label: 'Smart Upsell Lift',
                        value: '+18.2%',
                        delta: '14 / 25 daily quota',
                        positive: true,
                      },
                    ].map((kpi) => (
                      <div key={kpi.label} className="px-4 py-3.5">
                        <p className="text-[11px] text-slate-500">{kpi.label}</p>
                        <p className="mt-1 text-[19px] font-semibold tracking-tight text-slate-900 tabular-nums">
                          {kpi.value}
                        </p>
                        <p
                          className={cn(
                            'mt-1 inline-flex items-center gap-0.5 text-[11px] font-medium',
                            kpi.positive ? 'text-emerald-600' : 'text-rose-600'
                          )}
                        >
                          {kpi.positive ? (
                            <ArrowUpRight className="h-3 w-3" />
                          ) : (
                            <ArrowDownRight className="h-3 w-3" />
                          )}
                          <span>{kpi.delta}</span>
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
                    <div className="rounded-xl border border-slate-200/80 bg-white p-5 lg:col-span-7">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[12px] text-slate-500">
                            Projected Net Margin (Holt-Winters 7d)
                          </p>
                          <div className="mt-1 flex items-baseline gap-2">
                            <span className="text-[24px] font-semibold tracking-tight text-slate-900 tabular-nums">
                              Rp 14.82M
                            </span>
                            <span className="text-[12px] text-slate-500">
                              from Rp 13.92M
                            </span>
                          </div>
                        </div>
                        <span className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-600">
                          Next 7 Days
                        </span>
                      </div>

                      <div className="mt-7 grid h-[175px] grid-cols-8 items-end gap-2.5 sm:gap-4">
                        {HERO_BAR_DATA.map((bar) => (
                          <div
                            key={bar.day}
                            className="group flex h-full flex-col items-center justify-end gap-2"
                          >
                            <div
                              style={{ height: `${bar.height}%` }}
                              className={cn(
                                'w-full max-w-[26px] rounded-t-md transition-all duration-300',
                                bar.highlight
                                  ? 'bg-gradient-to-t from-[#3B82F6] to-[#043FA5]'
                                  : 'bg-gradient-to-t from-[#DBEAFE] to-[#73A6E9]'
                              )}
                              title={`${bar.day}: ${bar.value}`}
                            />
                            <span className="text-[10px] text-slate-500">
                              {bar.day}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl border border-slate-200/80 bg-white p-5 lg:col-span-5">
                      <div className="flex items-center justify-between">
                        <p className="text-[13px] font-semibold text-slate-900">
                          What-If Margin Simulator
                        </p>
                        <span className="rounded-md bg-[#EEF5FF] px-2 py-0.5 text-[11px] font-medium text-[#043FA5]">
                          Interactive
                        </span>
                      </div>

                      <p className="mt-2 text-[11px] text-slate-500">
                        Iced Aren Latte · Menu price {formatIdr(menuPrice)}
                      </p>

                      <div className="mt-3 grid grid-cols-2 gap-1.5">
                        {(Object.keys(CHANNELS) as ChannelKey[]).map((key) => (
                          <button
                            key={key}
                            type="button"
                            onClick={() => setChannel(key)}
                            className={cn(
                              'flex items-center justify-between rounded-lg border px-2.5 py-2 text-left text-[11px] transition',
                              channel === key
                                ? 'border-[#043FA5] bg-[#EEF5FF] font-medium text-[#043FA5]'
                                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            )}
                          >
                            <span>{CHANNELS[key].label}</span>
                            <span className="text-[10px] opacity-75">
                              {CHANNELS[key].badge}
                            </span>
                          </button>
                        ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setMilkShock((v) => !v)}
                        className={cn(
                          'mt-3 flex w-full items-center justify-between rounded-lg border px-3 py-2 text-[12px] transition',
                          milkShock
                            ? 'border-amber-300 bg-amber-50/70 text-amber-900'
                            : 'border-slate-200 bg-[#F8FAFC] text-slate-600 hover:border-slate-300'
                        )}
                      >
                        <span>Simulate +20% Fresh Milk cost spike</span>
                        <span
                          className={cn(
                            'rounded px-1.5 py-0.5 text-[10px] font-semibold',
                            milkShock
                              ? 'bg-amber-200/80 text-amber-950'
                              : 'bg-slate-200/80 text-slate-600'
                          )}
                        >
                          {milkShock ? 'ON' : 'OFF'}
                        </span>
                      </button>

                      <div className="mt-3.5 rounded-xl bg-[#F4F7FC] p-3.5">
                        <div className="flex items-center justify-between text-[11px] text-slate-600">
                          <span>Recipe HPP + Channel Fee</span>
                          <span className="font-mono tabular-nums">
                            {formatIdr(baseHpp + commissionRp)}
                          </span>
                        </div>
                        <div className="mt-2 flex items-baseline justify-between border-t border-slate-200/80 pt-2">
                          <span className="text-[12px] font-medium text-slate-900">
                            Net Margin / Cup
                          </span>
                          <div className="text-right">
                            <span className="text-[17px] font-semibold text-[#043FA5] tabular-nums">
                              {formatIdr(netMarginRp)}
                            </span>
                            <span
                              className={cn(
                                'ml-1.5 rounded px-1.5 py-0.5 text-[11px] font-medium tabular-nums',
                                marginPct >= 30
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-amber-100 text-amber-800'
                              )}
                            >
                              {marginPct}%
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 2. TRUSTED FORMATS STRIP */}
      <section className="border-y border-slate-100 bg-white py-12">
        <div className="mx-auto max-w-[1312px] px-5 sm:px-8 lg:px-12">
          <p className="text-center text-[13px] text-slate-500">
            Purpose-built for multi-format F&amp;B operators. Start with a tailored template or build from zero SKUs.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-x-9 gap-y-4">
            {BUSINESS_FORMATS.map(({ label, type, icon: Icon }) => (
              <Link
                key={type}
                to={`/register?type=${type}`}
                className="group inline-flex items-center gap-2 text-[15px] font-medium text-slate-500 transition hover:text-[#043FA5]"
              >
                <Icon className="h-4 w-4 text-slate-400 transition group-hover:text-[#043FA5]" />
                <span>{label}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 3. PLATFORM OVERVIEW (2x2 Bento Grid) */}
      <section id="platform" className="scroll-mt-24 bg-white py-20 sm:py-24">
        <div className="mx-auto max-w-[1312px] px-5 sm:px-8 lg:px-12">
          <Reveal className="mx-auto max-w-[680px] text-center">
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#043FA5]">
              Everything your F&amp;B operation needs
            </p>
            <h2 className="mt-3 text-[32px] font-normal leading-[1.15] tracking-[-0.03em] text-slate-900 sm:text-[44px] lg:text-[48px]">
              One platform. Every profit workflow.
            </h2>
            <p className="mt-4 text-[16px] leading-relaxed text-slate-600">
              One workspace for batch-level inventory, recipe costing, local ML
              forecasting, and customer storefront promos.
            </p>
          </Reveal>

          <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-2">
            {/* Bento 1 */}
            <Reveal delay={40}>
              <div className="flex h-full flex-col justify-between rounded-[22px] border border-slate-200/70 bg-[#F4F7FC] p-7 sm:p-8">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#E4EEFF] text-[#043FA5]">
                      <Package className="h-4 w-4" />
                    </span>
                    <h3 className="text-[18px] font-medium text-slate-900">
                      FEFO Batch &amp; Cost Tracking
                    </h3>
                  </div>
                  <p className="mt-3 max-w-md text-[14px] leading-relaxed text-slate-600">
                    Track ingredient unit prices and expiry batches. Every order
                    deducts the earliest-expiring stock atomically before waste occurs.
                  </p>
                  <Link
                    to="/register"
                    className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-[#043FA5] transition hover:text-[#033285]"
                  >
                    <span>Explore catalog</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="mt-8 space-y-2.5">
                  {[
                    {
                      name: 'Fresh Milk 1L · Batch B-14',
                      meta: '12.4 L left · Expires in 36h',
                      tag: 'Priority FEFO',
                      tone: 'bg-amber-50 text-amber-700 border-amber-200',
                    },
                    {
                      name: 'Arabica Espresso Roast · B-09',
                      meta: '6.8 kg left · Expires in 18d',
                      tag: 'Healthy',
                      tone: 'bg-emerald-50 text-emerald-700 border-emerald-200',
                    },
                    {
                      name: 'French Butter Sheet · B-21',
                      meta: '4.2 kg left · Expires in 48h',
                      tag: 'Watch DTE',
                      tone: 'bg-blue-50 text-[#043FA5] border-blue-200',
                    },
                  ].map((item) => (
                    <div
                      key={item.name}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-white px-4 py-3 shadow-[0_4px_14px_rgba(4,63,165,0.03)]"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-medium text-slate-900">
                          {item.name}
                        </p>
                        <p className="text-[11px] text-slate-500">{item.meta}</p>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-medium',
                          item.tone
                        )}
                      >
                        {item.tag}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>

            {/* Bento 2 */}
            <Reveal delay={100}>
              <div className="flex h-full flex-col justify-between rounded-[22px] border border-slate-200/70 bg-[#F4F7FC] p-7 sm:p-8">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                      <TrendingUp className="h-4 w-4" />
                    </span>
                    <h3 className="text-[18px] font-medium text-slate-900">
                      Kasavana-Smith Menu Control
                    </h3>
                  </div>
                  <p className="mt-3 max-w-md text-[14px] leading-relaxed text-slate-600">
                    Classify every SKU into Stars, Plowhorses, Puzzles, and Dogs
                    using live recipe HPP across Direct, GoFood, GrabFood, and ShopeeFood.
                  </p>
                  <Link
                    to="/register"
                    className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-[#043FA5] transition hover:text-[#033285]"
                  >
                    <span>See menu matrix</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="mt-8 rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_4px_14px_rgba(4,63,165,0.03)]">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="font-medium text-slate-900">
                      Iced Aren Latte
                    </span>
                    <span className="rounded bg-[#EEF5FF] px-2 py-0.5 text-[11px] font-medium text-[#043FA5]">
                      Star Menu
                    </span>
                  </div>
                  <div className="mt-4 space-y-3">
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>Contribution Margin</span>
                        <span className="font-medium text-slate-900 tabular-nums">
                          54.6% (Rp 13.100)
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full w-[78%] rounded-full bg-[#043FA5]" />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>Almond Croissant · Puzzle (Upsell Target)</span>
                        <span className="font-medium text-slate-900 tabular-nums">
                          61.2% margin
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full w-[62%] rounded-full bg-[#73A6E9]" />
                      </div>
                    </div>
                    <div>
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>Classic Americano · Plowhorse (Traffic Driver)</span>
                        <span className="font-medium text-slate-900 tabular-nums">
                          48.0% margin
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full w-[48%] rounded-full bg-slate-400" />
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </Reveal>

            {/* Bento 3 */}
            <Reveal delay={140}>
              <div className="flex h-full flex-col justify-between rounded-[22px] border border-slate-200/70 bg-[#F4F7FC] p-7 sm:p-8">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
                      <BarChart3 className="h-4 w-4" />
                    </span>
                    <h3 className="text-[18px] font-medium text-slate-900">
                      Local Quantitative ML Engine
                    </h3>
                  </div>
                  <p className="mt-3 max-w-md text-[14px] leading-relaxed text-slate-600">
                    Run 7-day Holt-Winters demand forecasting, Z-Score + MAD anomaly
                    detection, and market basket lift mining locally in milliseconds.
                  </p>
                  <Link
                    to="/register"
                    className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-[#043FA5] transition hover:text-[#033285]"
                  >
                    <span>Explore analytics</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="mt-8 grid grid-cols-2 gap-3">
                  <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_14px_rgba(4,63,165,0.03)]">
                    <p className="text-[11px] text-slate-500">Basket Lift</p>
                    <p className="mt-1 text-[20px] font-semibold text-slate-900 tabular-nums">
                      2.4×
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      Aren Latte → Butter Croissant
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-[0_4px_14px_rgba(4,63,165,0.03)]">
                    <p className="text-[11px] text-slate-500">Z-Score Watch</p>
                    <p className="mt-1 text-[20px] font-semibold text-[#043FA5] tabular-nums">
                      +2.8σ
                    </p>
                    <p className="mt-1 text-[11px] text-slate-600">
                      Milk unit cost spike detected
                    </p>
                  </div>
                </div>
              </div>
            </Reveal>

            {/* Bento 4 */}
            <Reveal delay={180}>
              <div className="flex h-full flex-col justify-between rounded-[22px] border border-slate-200/70 bg-[#F4F7FC] p-7 sm:p-8">
                <div>
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
                      <QrCode className="h-4 w-4" />
                    </span>
                    <h3 className="text-[18px] font-medium text-slate-900">
                      Live Storefront &amp; Smart Upsell
                    </h3>
                  </div>
                  <p className="mt-3 max-w-md text-[14px] leading-relaxed text-slate-600">
                    Publish approved offers straight to your public store URL with
                    downloadable QR codes, atomic quota limits, and real-time receipts.
                  </p>
                  <Link
                    to="/toko/kopi-ruang-rasa"
                    className="mt-4 inline-flex items-center gap-1 text-[13px] font-medium text-[#043FA5] transition hover:text-[#033285]"
                  >
                    <span>Open public storefront</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Link>
                </div>

                <div className="mt-8 flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white p-5 shadow-[0_4px_14px_rgba(4,63,165,0.03)]">
                  {[
                    { icon: ShieldCheck, label: 'Approved Rule' },
                    { icon: Store, label: '/toko/:slug' },
                    { icon: Layers, label: 'FEFO Deduct' },
                  ].map(({ icon: Icon, label }, i) => (
                    <div key={label} className="flex flex-1 items-center gap-2">
                      <div className="flex flex-1 flex-col items-center text-center">
                        <span
                          className={cn(
                            'flex h-10 w-10 items-center justify-center rounded-xl border',
                            i === 1
                              ? 'border-[#043FA5] bg-[#043FA5] text-white'
                              : 'border-slate-200 bg-[#F4F7FC] text-[#043FA5]'
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </span>
                        <span className="mt-2 text-[11px] font-medium text-slate-600">
                          {label}
                        </span>
                      </div>
                      {i < 2 && (
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-300" />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* 4. FEATURE DETAILS (3 Stacked Alternating White Cards) */}
      <section id="capabilities" className="scroll-mt-24 bg-[#F8FAFC] py-20 sm:py-24">
        <div className="mx-auto max-w-[1312px] space-y-8 px-5 sm:px-8 lg:px-12">
          {/* Card 1 */}
          <Reveal>
            <div className="grid grid-cols-1 items-center gap-10 rounded-[24px] border border-slate-200/70 bg-white p-7 shadow-[0_6px_24px_rgba(4,63,165,0.03)] sm:p-10 lg:grid-cols-12 lg:p-12">
              <div className="lg:col-span-6">
                <div className="inline-flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#043FA5]">
                  <Activity className="h-3.5 w-3.5" />
                  <span>Real-time visibility</span>
                </div>
                <h3 className="mt-3 text-[28px] font-normal leading-[1.18] tracking-[-0.03em] text-slate-900 sm:text-[36px]">
                  See every margin leak. The moment it happens.
                </h3>
                <p className="mt-4 text-[15px] leading-relaxed text-slate-600">
                  Most F&amp;B owners spot ingredient spikes or expiring stock after
                  money is already lost. NALARIS monitors DOI vs. DTE and recipe
                  costs continuously.
                </p>
                <ul className="mt-7 space-y-3 text-[14px]">
                  {[
                    'Instant cost-spike impact mapped across every affected recipe',
                    'Perishable radar comparing Days of Inventory against Days to Expiry',
                    'Bulk import ingredients from Excel (.xlsx), Google Sheets, or POS CSV',
                    'Export executive profit & promo evaluation reports as PDF in one click',
                  ].map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#043FA5]" />
                      <span className="text-slate-600">{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-[18px] bg-[#F4F7FC] p-5 sm:p-8 lg:col-span-6">
                <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-semibold text-slate-900">
                      Live anomaly watchdog
                    </span>
                    <span className="text-[11px] text-slate-400">Just now</span>
                  </div>
                  <div className="mt-3 space-y-2.5">
                    <div className="flex items-start gap-3 rounded-lg bg-[#F8FAFC] p-2.5">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
                        <AlertTriangle className="h-3.5 w-3.5" />
                      </span>
                      <div>
                        <p className="text-[12px] font-medium text-slate-900">
                          Fresh Milk price rose +18% (Rp 24.000/L)
                        </p>
                        <p className="text-[11px] text-slate-500">
                          4 dairy beverages affected · Margin down Rp 1.450/cup
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 rounded-lg bg-[#F8FAFC] p-2.5">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#E4EEFF] text-[#043FA5]">
                        <Package className="h-3.5 w-3.5" />
                      </span>
                      <div>
                        <p className="text-[12px] font-medium text-slate-900">
                          Overstock alert · Batch #B14 expires in 36h
                        </p>
                        <p className="text-[11px] text-slate-500">
                          DOI 3.8d exceeds DTE 1.5d · Smart upsell staged
                        </p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 rounded-lg bg-[#F8FAFC] p-2.5">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
                        <FileText className="h-3.5 w-3.5" />
                      </span>
                      <div>
                        <p className="text-[12px] font-medium text-slate-900">
                          Executive PDF report ready
                        </p>
                        <p className="text-[11px] text-slate-500">
                          3-day promo lift &amp; saved food waste summary
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>

          {/* Card 2 */}
          <Reveal>
            <div className="grid grid-cols-1 items-center gap-10 rounded-[24px] border border-slate-200/70 bg-white p-7 shadow-[0_6px_24px_rgba(4,63,165,0.03)] sm:p-10 lg:grid-cols-12 lg:p-12">
              <div className="order-2 rounded-[18px] bg-[#F4F7FC] p-5 sm:p-8 lg:order-1 lg:col-span-6">
                <div className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#EEF5FF] px-2.5 py-1 text-[11px] font-medium text-[#043FA5]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      <span>Finance Critic · 5/5 Guardrails Passed</span>
                    </span>
                    <span className="text-[11px] text-slate-400">HITL Gate</span>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-[11px] text-slate-500">Projected Lift</p>
                      <p className="mt-0.5 text-[24px] font-semibold text-slate-900 tabular-nums">
                        +Rp 640K
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] text-slate-500">Daily Quota Cap</p>
                      <p className="mt-0.5 text-[24px] font-semibold text-slate-900 tabular-nums">
                        25 <span className="text-[12px] font-normal text-slate-500">cups/day</span>
                      </p>
                    </div>
                  </div>

                  <div className="mt-5">
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <span>Margin floor protection</span>
                      <span className="font-medium text-[#043FA5] tabular-nums">
                        34.2% net margin (min 25%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full w-[82%] rounded-full bg-gradient-to-r from-[#043FA5] to-[#60A5FA]" />
                    </div>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4 text-[12px]">
                    <span className="text-slate-600">Physical stock check confirmed</span>
                    <span className="rounded-lg bg-[#043FA5] px-3 py-1.5 font-medium text-white">
                      Approve &amp; Publish
                    </span>
                  </div>
                </div>
              </div>

              <div className="order-1 lg:order-2 lg:col-span-6">
                <div className="inline-flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#043FA5]">
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Human-in-the-loop controls</span>
                </div>
                <h3 className="mt-3 text-[28px] font-normal leading-[1.18] tracking-[-0.03em] text-slate-900 sm:text-[36px]">
                  Set the guardrails once. NALARIS enforces them always.
                </h3>
                <p className="mt-4 text-[15px] leading-relaxed text-slate-600">
                  Autonomous analysis should never mean reckless discounting. Every
                  recommendation passes a deterministic Finance Critic before
                  asking for your final sign-off.
                </p>
                <ul className="mt-7 space-y-3 text-[14px]">
                  {[
                    '5 hard Finance & Risk Critic checks block margin-negative promos',
                    '1-minute physical stock confirmation & editable daily quota before launch',
                    'Reject with feedback to trigger an immediate AI re-plan',
                    'Pause or resume live storefront promos & send Discord/Slack/n8n webhooks',
                  ].map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#043FA5]" />
                      <span className="text-slate-600">{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </Reveal>

          {/* Card 3 */}
          <Reveal>
            <div className="grid grid-cols-1 items-center gap-10 rounded-[24px] border border-slate-200/70 bg-white p-7 shadow-[0_6px_24px_rgba(4,63,165,0.03)] sm:p-10 lg:grid-cols-12 lg:p-12">
              <div className="lg:col-span-6">
                <div className="inline-flex items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.08em] text-[#043FA5]">
                  <Bot className="h-3.5 w-3.5" />
                  <span>AI Strategist &amp; R&amp;D Lab</span>
                </div>
                <h3 className="mt-3 text-[28px] font-normal leading-[1.18] tracking-[-0.03em] text-slate-900 sm:text-[36px]">
                  Your store&apos;s profit strategist works 24/7.
                </h3>
                <p className="mt-4 text-[15px] leading-relaxed text-slate-600">
                  Ask in plain language or trigger a full store audit. The agent
                  calls 7 verified tools, explains rejected candidates, and even
                  designs new seasonal menu concepts with instant BOM costing.
                </p>
                <ul className="mt-7 space-y-3 text-[14px]">
                  {[
                    '7 deterministic tools for HPP, stock, elasticity, PO restock & staging',
                    'Transparent Agent Trace showing every fact and rejected candidate',
                    'R&D Product Ideation grounded in market trends and current stock',
                    'One-click apply from R&D recipe blueprint straight into your catalog',
                  ].map((bullet) => (
                    <li key={bullet} className="flex items-start gap-2.5">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-[#043FA5]" />
                      <span className="text-slate-600">{bullet}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-[18px] bg-[#F4F7FC] p-5 sm:p-8 lg:col-span-6">
                <div className="space-y-4">
                  <div className="grid grid-cols-4 gap-2.5">
                    {[
                      { icon: Package, label: 'FEFO Scan' },
                      { icon: BarChart3, label: 'HPP Audit' },
                      { icon: FlaskConical, label: 'R&D BOM' },
                      { icon: Webhook, label: 'Webhook' },
                    ].map(({ icon: Icon, label }) => (
                      <div
                        key={label}
                        className="flex flex-col items-center rounded-xl border border-slate-200/80 bg-white px-2 py-3 text-center shadow-xs"
                      >
                        <Icon className="h-4 w-4 text-[#043FA5]" />
                        <span className="mt-1.5 text-[11px] font-medium text-slate-600">
                          {label}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="rounded-xl border border-slate-200/80 bg-white p-4 shadow-xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <BrandMark className="h-6 w-6 rounded-md" />
                        <span className="text-[13px] font-semibold text-slate-900">
                          NALARIS Strategist
                        </span>
                      </div>
                      <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                        3 scenarios verified
                      </span>
                    </div>
                    <p className="mt-3 text-[12px] leading-relaxed text-slate-600">
                      Staged off-peak bundle &amp; smart upsell to clear 12.4 L
                      Fresh Milk before expiry while lifting contribution margin by
                      +Rp 640.000 over 3 days.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* 5. METRICS STRIP */}
      <section className="bg-white py-20 sm:py-24">
        <div className="mx-auto max-w-[1312px] px-5 sm:px-8 lg:px-12">
          <div className="grid grid-cols-2 gap-x-8 gap-y-10 lg:grid-cols-4">
            {METRICS.map((item, idx) => (
              <Reveal key={item.title} delay={idx * 60}>
                <div className="text-center lg:text-left">
                  <p className="text-[44px] font-normal leading-[1.1] tracking-[-0.03em] text-[#043FA5] tabular-nums sm:text-[56px]">
                    {item.value}
                  </p>
                  <p className="mt-3 text-[15px] font-semibold text-slate-900">
                    {item.title}
                  </p>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
                    {item.subtitle}
                  </p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* 6. CHANNELS & ECOSYSTEM SPLIT */}
      <section id="ecosystem" className="scroll-mt-24 border-t border-slate-100 bg-white py-20 sm:py-24">
        <div className="mx-auto grid max-w-[1312px] grid-cols-1 items-center gap-12 px-5 sm:px-8 lg:grid-cols-12 lg:px-12">
          <Reveal className="lg:col-span-5">
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#043FA5]">
              Channels &amp; Data Sources
            </p>
            <h2 className="mt-3 text-[32px] font-normal leading-[1.15] tracking-[-0.03em] text-slate-900 sm:text-[44px]">
              Works with the tools your store already uses
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-slate-600">
              Import inventory from Excel or Google Sheets, upload POS CSV
              exports, model delivery commissions, and dispatch approval webhooks
              to Discord, Slack, or n8n.
            </p>
            <div className="mt-7">
              <Link
                to="/register"
                className="inline-flex h-11 items-center gap-2 rounded-[12px] bg-[#043FA5] px-5 text-[14px] font-medium text-white transition hover:bg-[#033285]"
              >
                <span>Connect your store</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </Reveal>

          <Reveal delay={100} className="lg:col-span-7">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {ECOSYSTEM_TILES.map((tile) => {
                const isCenter = Boolean(tile.center);
                const TileIcon = tile.icon ?? FileSpreadsheet;
                return (
                  <div
                    key={tile.label}
                    className={cn(
                      'flex h-24 flex-col items-center justify-center rounded-2xl border px-3 text-center transition',
                      isCenter
                        ? 'border-[#043FA5] bg-[#043FA5] text-white shadow-[0_12px_30px_-10px_rgba(4,63,165,0.45)]'
                        : tile.muted
                          ? 'border-slate-100 bg-[#F8FAFC] text-slate-500'
                          : 'border-slate-200/80 bg-[#F4F7FC] text-slate-900'
                    )}
                  >
                    {isCenter ? (
                      <BrandMark className="h-8 w-8 bg-white/15" />
                    ) : (
                      <TileIcon className="h-4 w-4 text-[#043FA5]/75" />
                    )}
                    <span
                      className={cn(
                        'mt-2 text-[12px] font-medium',
                        isCenter && 'tracking-tight text-white'
                      )}
                    >
                      {tile.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </Reveal>
        </div>
      </section>

      {/* 7. HOW IT WORKS (3 Numbered Cards) */}
      <section id="how-it-works" className="scroll-mt-24 bg-white py-20 sm:py-24">
        <div className="mx-auto max-w-[1312px] px-5 sm:px-8 lg:px-12">
          <Reveal className="mx-auto max-w-[640px] text-center">
            <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#043FA5]">
              How it works
            </p>
            <h2 className="mt-3 text-[32px] font-normal leading-[1.15] tracking-[-0.03em] text-slate-900 sm:text-[44px] lg:text-[48px]">
              Up and running in three steps
            </h2>
            <p className="mt-3 text-[16px] text-slate-600">
              Launch from zero SKUs or import your ingredient sheet in minutes.
            </p>
          </Reveal>

          <div className="mt-14 grid grid-cols-1 gap-6 md:grid-cols-3">
            {[
              {
                num: '01',
                title: 'Import ingredients & recipes',
                description:
                  'Upload Excel (.xlsx), paste a Google Sheet link, or log perishable batches with expiry dates directly.',
                visual: (
                  <div className="flex flex-col items-center gap-2">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#E4EEFF] text-[#043FA5]">
                      <FileSpreadsheet className="h-5 w-5" />
                    </div>
                    <div className="flex gap-1.5 text-[11px] text-slate-600">
                      <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5">
                        .xlsx
                      </span>
                      <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5">
                        Sheets
                      </span>
                      <span className="rounded-md border border-slate-200 bg-white px-2 py-0.5">
                        POS CSV
                      </span>
                    </div>
                  </div>
                ),
              },
              {
                num: '02',
                title: 'Run AI profit audit',
                description:
                  'Trigger a full store audit or ask in plain English. Deterministic tools model scenarios and pass 5 Finance Critic rules.',
                visual: (
                  <div className="w-full max-w-[220px] rounded-xl border border-slate-200/80 bg-white p-3.5 text-center shadow-xs">
                    <span className="inline-block rounded-md bg-[#EEF5FF] px-2.5 py-1 text-[11px] font-medium text-[#043FA5]">
                      Guardrail Check
                    </span>
                    <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-100">
                      <div className="h-full w-4/5 rounded-full bg-[#043FA5]" />
                    </div>
                    <span className="mt-2.5 inline-block rounded-md bg-[#043FA5] px-3 py-1 text-[11px] font-medium text-white">
                      Stage Recommendation
                    </span>
                  </div>
                ),
              },
              {
                num: '03',
                title: 'Approve & go live',
                description:
                  'Verify physical stock, confirm daily quota, and publish promos straight to /toko/:slug with atomic FEFO sync.',
                visual: (
                  <div className="w-full max-w-[220px] rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-xs">
                    <div className="flex items-center justify-center gap-2.5">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-[#F4F7FC] text-[#043FA5]">
                        <QrCode className="h-4 w-4" />
                      </span>
                      <ArrowRight className="h-3.5 w-3.5 text-slate-300" />
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#043FA5] text-white">
                        <Store className="h-4 w-4" />
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-center gap-1.5 rounded-md bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      <span>Live · FEFO Synced</span>
                    </div>
                  </div>
                ),
              },
            ].map((step, idx) => (
              <Reveal key={step.num} delay={idx * 70}>
                <div className="flex h-full flex-col justify-between rounded-[22px] border border-slate-200/70 bg-[#F4F7FC] p-7">
                  <div>
                    <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-[12px] font-semibold text-[#043FA5]">
                      {step.num}
                    </span>
                    <div className="flex h-40 items-center justify-center">
                      {step.visual}
                    </div>
                  </div>
                  <div>
                    <h3 className="text-[18px] font-medium text-slate-900">
                      {step.title}
                    </h3>
                    <p className="mt-2 text-[14px] leading-relaxed text-slate-600">
                      {step.description}
                    </p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* 8. FINAL CTA BANNER */}
      <section className="bg-white pb-16 pt-4 sm:pb-24">
        <div className="mx-auto max-w-[1312px] px-5 sm:px-8 lg:px-12">
          <Reveal>
            <div
              className="rounded-[26px] border border-[#DCE8FA] px-6 py-16 text-center sm:px-12 sm:py-20"
              style={{
                background:
                  'linear-gradient(135deg, #F4F7FC 0%, #DFEEFF 48%, #EBF5FF 100%)',
              }}
            >
              <h2 className="mx-auto max-w-[680px] text-[30px] font-normal leading-[1.14] tracking-[-0.03em] text-slate-900 sm:text-[42px] lg:text-[46px]">
                Take full control of F&amp;B margins and perishable stock today
              </h2>
              <p className="mx-auto mt-4 max-w-[520px] text-[15px] leading-relaxed text-slate-600">
                Create your store workspace in minutes, complete with recipe
                costing, FEFO tracking, AI profit audits, and a live QR storefront.
              </p>

              <div className="mt-8">
                <EmailCaptureForm id="cta-email" />
                <p className="mt-3.5 text-[13px] text-slate-600">
                  Multi-tenant store isolation · Instant storefront QR · 100% owner approved
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
