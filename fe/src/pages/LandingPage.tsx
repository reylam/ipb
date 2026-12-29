import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUpRight, CalendarClock, Coffee, PackageCheck, ShieldCheck } from 'lucide-react';
import { PHOTOS, usePageTitle, useSlidingIndicator } from '@/components/ds';
import { useAuth } from '@/context/AuthContext';
import { formatRp } from '@/lib/formatters';
import { cn } from '@/lib/utils';

const SCENARIO = {
  store: 'Kopi Ruang Rasa',
  city: 'Bogor',
  item: 'Butter Croissant',
  addOnPrice: 9_000,
  coffeeOrders: 80,
  extraCroissants: 54,
};

const RATES = [10, 20, 40] as const;

const STEPS = [
  {
    no: '01',
    title: 'Spot the surplus',
    body: 'Nalaris reads your FEFO batches every day and flags ingredients that will expire before they sell, with the rupiah value at risk.',
  },
  {
    no: '02',
    title: 'Review the offer',
    body: 'You get one pairing with a quota that matches real stock and a margin that stays healthy. Change the quota or reject it, nothing goes live without you.',
  },
  {
    no: '03',
    title: 'Go live in your store',
    body: 'Approved offers appear on your QR storefront right away. Three days later you see what sold, what was saved and whether other menus dropped.',
  },
] as const;

const MOCK_NAV = ['Overview', 'Catalog & stock', 'AI strategy', 'Operations'] as const;
const MOCK_STATS = [
  { label: 'Sales', value: 'Rp14.82M' },
  { label: 'Food cost', value: '31.4%' },
  { label: 'At risk', value: '2 batches' },
  { label: 'Upsell lift', value: '+18.2%', positive: true },
] as const;
const MOCK_BARS = [12, 34, 22, 58, 42, 50, 82] as const;

const BATCHES = [
  { name: 'Butter croissant', when: 'Today', tone: 'danger' },
  { name: 'Fresh milk', when: 'Tomorrow', tone: 'warn' },
  { name: 'Coffee beans', when: '18 days', tone: 'ok' },
] as const;

const BATCH_TONE: Record<(typeof BATCHES)[number]['tone'], string> = {
  danger: 'bg-n-danger-bg text-n-danger',
  warn: 'bg-n-warn-bg text-n-warn',
  ok: 'bg-n-success-bg text-n-success',
};

function scrollToId(id: string) {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function PlatformCard({
  icon: Icon,
  title,
  body,
  children,
}: {
  icon: typeof Coffee;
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
  usePageTitle('Turn surplus stock into extra sales');
  const { user, store } = useAuth();
  const [rate, setRate] = useState<(typeof RATES)[number]>(40);
  const [openStep, setOpenStep] = useState<string | null>('01');
  const rateIndicator = useSlidingIndicator(String(rate));

  const addOnOrders = Math.round((SCENARIO.coffeeOrders * rate) / 100);
  const projected = addOnOrders * SCENARIO.addOnPrice;
  const signedIn = Boolean(user && store);
  const primaryTo = signedIn ? '/dashboard' : '/register';

  return (
    <div className="overflow-hidden">
      {/* Hero */}
      <section className="bg-[linear-gradient(180deg,#FFFFFF_0%,#EEF4FD_100%)] px-4 pb-14 pt-[112px] sm:px-[35px] sm:pb-[90px] sm:pt-[150px]">
        <div className="mx-auto max-w-[1168px] text-center">
          <h1 className="text-[44px] font-medium leading-[1.04] tracking-[-0.05em] sm:text-[82px]">
            <span className="block text-n-navy">Turn surplus stock</span>
            <span className="block text-n-royal">into extra sales.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-[600px] text-[16px] leading-[25px] text-n-muted sm:mt-9 sm:text-[20px] sm:leading-[30px]">
            Nalaris AI spots expiring ingredients and suggests profitable menu pairings for your café. You decide what goes live.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 sm:mt-11 sm:gap-4">
            <Link to={primaryTo} className="n-btn-primary h-[52px] px-8 text-[16px] sm:h-14 sm:px-9 sm:text-[17px]">
              {signedIn ? 'Open workspace' : 'Start free'}
              <ArrowUpRight className="h-4 w-4" />
            </Link>
            <button
              type="button"
              onClick={() => scrollToId('simulator')}
              className="inline-flex h-[52px] items-center gap-2 rounded-full border border-n-line bg-white px-8 text-[16px] font-bold text-n-royal transition-colors hover:bg-n-soft sm:h-14 sm:px-9 sm:text-[17px]"
            >
              See the math
              <ArrowDown className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Dashboard mockup */}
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
            <span className="absolute inset-x-0 text-center text-[12px] text-n-muted">app.nalaris.id&nbsp;&nbsp;/&nbsp;&nbsp;overview</span>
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
                <p className="text-[20px] font-bold tracking-[-0.02em] text-n-navy sm:text-[26px]">Overview</p>
                <p className="truncate text-[12px] text-n-muted sm:text-[14px]">{SCENARIO.store}</p>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-y-4 rounded-tile bg-white p-4 sm:mt-6 sm:grid-cols-4 sm:p-5">
                {MOCK_STATS.map((stat, idx) => (
                  <div key={stat.label} className={cn('px-1 sm:px-5', idx > 0 && 'sm:border-l sm:border-n-line')}>
                    <p className="text-[12px] text-n-muted sm:text-[14px]">{stat.label}</p>
                    <p
                      className={cn(
                        'mt-1 text-[18px] font-bold tracking-[-0.02em] sm:text-[24px]',
                        'positive' in stat ? 'text-n-success' : 'text-n-navy'
                      )}
                    >
                      {stat.value}
                    </p>
                  </div>
                ))}
              </div>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:mt-5 lg:grid-cols-[minmax(0,1fr)_324px]">
                <div className="rounded-tile bg-white p-4 sm:p-5">
                  <div className="flex items-center justify-between">
                    <p className="text-[15px] font-bold text-n-navy sm:text-[16px]">Sales this week</p>
                    <p className="text-[14px] font-bold text-n-success">+12.4%</p>
                  </div>
                  <div className="mt-6 flex h-[120px] items-end gap-3 border-b border-n-line sm:h-[150px] sm:gap-[34px]">
                    {MOCK_BARS.map((h, idx) => (
                      <span
                        key={idx}
                        className={cn(
                          'flex-1 rounded-t-[6px]',
                          idx === MOCK_BARS.length - 1 ? 'bg-n-royal' : 'bg-n-bar'
                        )}
                        style={{ height: `${h + 18}%` }}
                      />
                    ))}
                  </div>
                </div>
                <div className="rounded-tile bg-white p-4 sm:p-5">
                  <p className="text-[15px] font-bold text-n-navy sm:text-[16px]">Suggested pairing</p>
                  <div className="mt-4 flex items-center gap-3.5">
                    <img src={PHOTOS.latte} alt="" className="h-[68px] w-[68px] rounded-field object-cover" />
                    <div>
                      <p className="text-[15px] font-bold text-n-navy">Butter croissant</p>
                      <p className="mt-0.5 text-[14px] text-n-muted">with iced coffee</p>
                    </div>
                  </div>
                  <div className="mt-5 flex items-center justify-between rounded-field bg-n-soft px-4 py-3">
                    <span className="text-[13px] text-n-muted">Add-on price</span>
                    <span className="text-[15px] font-bold text-n-royal">+ Rp9,000</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Platform */}
      <section id="platform" className="scroll-mt-28 px-4 py-14 sm:px-[35px] sm:py-[100px]">
        <div className="mx-auto max-w-[1168px]">
          <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-n-royal sm:text-[13px]">The platform</p>
          <h2 className="mt-3 text-[36px] font-medium leading-[1.05] tracking-[-0.04em] text-n-navy sm:mt-4 sm:text-[58px]">
            From batch to basket.
          </h2>
          <div className="mt-8 grid grid-cols-1 gap-4 sm:mt-12 sm:grid-cols-2 sm:gap-5 xl:grid-cols-4">
            <PlatformCard icon={CalendarClock} title="Track every batch" body="Expiry dates, quantities and value at risk in one list, oldest first.">
              <ul className="space-y-2.5">
                {BATCHES.map((b) => (
                  <li key={b.name} className="flex items-center justify-between gap-2 rounded-field bg-white px-3 py-2.5">
                    <span className="truncate text-[14px] font-bold text-n-navy">{b.name}</span>
                    <span className={cn('shrink-0 rounded-full px-2.5 py-1 text-[12px] font-bold', BATCH_TONE[b.tone])}>{b.when}</span>
                  </li>
                ))}
              </ul>
            </PlatformCard>

            <PlatformCard icon={Coffee} title="Find the right pairing" body="One add-on that moves the surplus without discounting your best seller.">
              <div className="flex items-center gap-3">
                <img src={PHOTOS.croissant} alt="" className="h-16 w-16 shrink-0 rounded-field object-cover" loading="lazy" />
                <div className="min-w-0">
                  <p className="text-[14px] text-n-muted">Iced coffee</p>
                  <p className="text-[15px] font-bold text-n-navy">+ Butter croissant</p>
                  <p className="mt-1 text-[15px] font-bold text-n-royal">+ Rp9,000</p>
                </div>
              </div>
            </PlatformCard>

            <PlatformCard icon={ShieldCheck} title="Protect your margin" body="Every offer is checked against your minimum margin before you see it.">
              <p className="text-[34px] font-bold leading-none tracking-[-0.03em] text-n-navy">32%</p>
              <div className="relative mt-4 h-2.5 rounded-full bg-white">
                <span className="absolute inset-y-0 left-0 w-[64%] rounded-full bg-n-royal" />
                <span className="absolute -top-1 h-[18px] w-0.5 bg-n-navy" style={{ left: '50%' }} />
              </div>
              <p className="mt-3 text-[13px] text-n-muted">Minimum 25%</p>
            </PlatformCard>

            <PlatformCard icon={PackageCheck} title="Publish on your terms" body="Nothing reaches your storefront until you approve it.">
              <dl className="space-y-2.5 text-[14px]">
                <div className="flex justify-between gap-3">
                  <dt className="text-n-muted">Offer</dt>
                  <dd className="text-right font-bold text-n-navy">Coffee &amp; pastry</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-n-muted">Time slot</dt>
                  <dd className="text-right font-bold text-n-navy">2 to 5 PM</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-n-muted">Status</dt>
                  <dd className="rounded-full bg-n-warn-bg px-2.5 py-1 text-[12px] font-bold text-n-warn">Awaiting approval</dd>
                </div>
              </dl>
            </PlatformCard>
          </div>
        </div>
      </section>

      {/* Profit simulator */}
      <section id="simulator" className="scroll-mt-28 px-4 sm:px-[35px]">
        <div className="mx-auto max-w-[1168px] rounded-card bg-n-royal sm:rounded-section px-5 py-8 text-white sm:px-[70px] sm:py-16">
          <div className="grid grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,440px)] lg:gap-16">
            <div>
              <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-n-mint sm:text-[13px]">Try a scenario</p>
              <h2 className="mt-4 text-[34px] font-medium leading-[1.05] tracking-[-0.04em] sm:mt-6 sm:text-[56px]">
                What if more people
                <br />
                said yes to pastry?
              </h2>
              <p className="mt-5 max-w-[440px] text-[16px] leading-[25px] text-[#DFEBFF] sm:mt-8 sm:text-[19px] sm:leading-[29px]">
                {SCENARIO.extraCroissants} extra croissants. {SCENARIO.coffeeOrders} coffee orders. Choose how many customers add one.
              </p>
              <div
                ref={rateIndicator.containerRef}
                className="relative mt-6 grid grid-cols-3 gap-3 sm:mt-10 sm:flex"
                role="group"
                aria-label="Add-on rate"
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
                Promo preview
              </p>
              <div className="mt-5 border-t-2 border-dashed border-n-mist pt-5 sm:mt-6">
                <div className="flex justify-between text-[15px] sm:text-[16px]">
                  <span>{SCENARIO.item}</span>
                  <span className="font-bold tabular-nums">+{formatRp(SCENARIO.addOnPrice)}</span>
                </div>
                <div className="mt-3 flex justify-between text-[15px] sm:text-[16px]">
                  <span>Orders with add-on</span>
                  <span className="font-bold tabular-nums">
                    {addOnOrders} / {SCENARIO.coffeeOrders}
                  </span>
                </div>
              </div>
              <div className="mt-5 border-t-2 border-dashed border-n-mist pt-5">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-n-royal sm:text-[12px]">Projected extra sales</p>
                <p
                  className="mt-2 text-[40px] font-bold leading-none tracking-[-0.04em] tabular-nums text-n-royal sm:text-[52px]"
                  aria-live="polite"
                >
                  +{formatRp(projected)}
                </p>
                <p className="mt-3 text-[13px] text-n-muted">Before fees and costs</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="mt-14 scroll-mt-28 bg-[#EFF5FD] px-4 py-14 sm:mt-[100px] sm:px-[35px] sm:py-[100px]">
        <div className="mx-auto grid max-w-[1168px] grid-cols-1 items-center gap-8 lg:grid-cols-[minmax(0,520fr)_minmax(0,600fr)] lg:gap-[90px]">
          <div className="aspect-[520/500] overflow-hidden rounded-card sm:rounded-section">
            <img src={PHOTOS.barista} alt="Barista packing a croissant" className="h-full w-full object-cover" />
          </div>
          <div>
            <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-n-royal sm:text-[13px]">How it works</p>
            <h2 className="mt-3 text-[36px] font-medium leading-[1.05] tracking-[-0.04em] text-n-navy sm:mt-4 sm:text-[58px]">
              From stock to sale.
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
                      <span className="flex-1 text-[19px] font-bold tracking-[-0.02em] text-n-navy sm:text-[26px]">{step.title}</span>
                      <ArrowUpRight
                        className={cn('h-5 w-5 shrink-0 text-n-royal transition-transform', open && 'rotate-90')}
                        aria-hidden="true"
                      />
                    </button>
                    {open && (
                      <p className="-mt-2 pb-6 pl-12 text-[15px] leading-[23px] text-n-muted sm:-mt-3 sm:pb-8 sm:pl-16 sm:text-[17px] sm:leading-[26px]">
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
