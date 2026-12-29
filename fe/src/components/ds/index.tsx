import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';
import photoLatte from '@/assets/photo-latte-croissant.webp';
import photoBarista from '@/assets/photo-barista.webp';
import photoCroissant from '@/assets/photo-croissant.webp';
import menuIcedCoffee from '@/assets/menu-iced-coffee.webp';
import menuMilkshake from '@/assets/menu-milkshake.webp';
import menuRotiBakar from '@/assets/menu-roti-bakar.webp';
import menuFries from '@/assets/menu-fries.webp';
import menuMatchaTiramisu from '@/assets/menu-matcha-tiramisu.webp';
import menuIceCream from '@/assets/menu-ice-cream.webp';
import menuChocoCup from '@/assets/menu-choco-cup.webp';
import menuDessertBowl from '@/assets/menu-dessert-bowl.webp';

export const PHOTOS = {
  latte: photoLatte,
  barista: photoBarista,
  croissant: photoCroissant,
} as const;

const MENU_PHOTO_RULES: [RegExp, string][] = [
  [/croissant/i, photoCroissant],
  [/(kopi susu|aren|iced coffee|es kopi)/i, menuIcedCoffee],
  [/milkshake/i, menuMilkshake],
  [/roti bakar|toast/i, menuRotiBakar],
  [/fries|kentang/i, menuFries],
  [/tiramisu/i, menuMatchaTiramisu],
  [/es krim|ice cream|gelato/i, menuIceCream],
  [/(cup|parfait|strawberry)/i, menuChocoCup],
  [/(wedang|bubur|dessert bowl|es campur)/i, menuDessertBowl],
];

/** Foto menu dari Nalaris.fig (Page 1) bila nama menu cocok; selain itu null (tampilkan inisial). */
export function menuPhoto(name: string): string | null {
  return MENU_PHOTO_RULES.find(([re]) => re.test(name))?.[1] ?? null;
}

const TREND_PHOTO_RULES: [RegExp, string][] = [
  [/(kunafa|cup|parfait|cheesecake|cookie|brownie)/i, menuChocoCup],
  [/(froyo|yogurt|es krim|ice cream|gelato)/i, menuIceCream],
  [/(douhua|bowl|bubur|puding|pudding)/i, menuDessertBowl],
  [/matcha/i, menuMatchaTiramisu],
  [/(croissant|pastry)/i, photoCroissant],
  [/(toast|roti)/i, menuRotiBakar],
  [/(coffee|kopi|latte|aren)/i, menuIcedCoffee],
  [/(shake|cokelat|chocolate)/i, menuMilkshake],
];
const TREND_FALLBACK = [menuChocoCup, menuIceCream, menuDessertBowl, menuIcedCoffee, menuMilkshake, menuRotiBakar];

/** Foto kartu tren pasar (Page 1). Selalu mengembalikan foto, berputar bila nama tidak cocok. */
export function trendPhoto(title: string, index: number): string {
  return TREND_PHOTO_RULES.find(([re]) => re.test(title))?.[1] ?? TREND_FALLBACK[index % TREND_FALLBACK.length] ?? menuChocoCup;
}

export type PhotoKey = keyof typeof PHOTOS;

const MONTHS_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export function formatLongDateId(date: Date = new Date()): string {
  return `${date.getDate()} ${MONTHS_ID[date.getMonth()]} ${date.getFullYear()}`;
}

export function storeInitials(name: string | undefined | null): string {
  const words = (name ?? 'Nalaris').trim().split(/\s+/).filter(Boolean);
  return words
    .slice(0, 3)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
}

/** Sets document.title as "{title} · Nalaris". */
export function usePageTitle(title: string) {
  useEffect(() => {
    document.title = `${title} · Nalaris`;
  }, [title]);
}

/** Lime circular stamp: initials + serif italic caption ("KRR / Bogor"). */
export function Stamp({
  top,
  bottom,
  size = 'md',
  className,
}: {
  top: string;
  bottom: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const dims = size === 'lg' ? 'h-24 w-24' : size === 'sm' ? 'h-12 w-12' : 'h-[62px] w-[62px]';
  const topCls = size === 'lg' ? 'text-[21px] tracking-[-0.05em]' : size === 'sm' ? 'text-[10px]' : 'text-[13px]';
  const botCls = size === 'lg' ? 'text-[21px]' : size === 'sm' ? 'text-[11px]' : 'text-[14px]';
  return (
    <div
      className={cn(
        'flex shrink-0 -rotate-6 flex-col items-center justify-center rounded-full bg-n-lime text-n-navy',
        dims,
        className
      )}
      aria-hidden="true"
    >
      <span className={cn('font-extrabold leading-none', topCls)}>{top}</span>
      <span className={cn('font-serif italic leading-[1.1]', botCls)}>{bottom}</span>
    </div>
  );
}

export function PageHeader({
  title,
  accent,
  storeName,
  actions,
}: {
  title: string;
  /** Kata lanjutan judul, ditampilkan dengan gaya yang sama (Page 1 tidak memakai aksen serif). */
  accent?: string;
  storeName?: string | null;
  /** @deprecated Page 1 tidak memakai stempel; dibiarkan agar pemanggil lama tetap valid. */
  stamp?: { top: string; bottom: string } | null;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0">
        <h1 className="text-[25px] font-extrabold leading-8 tracking-[-0.02em] text-n-navy sm:text-[31px] sm:leading-10">
          {title}
          {accent && <> {accent}</>}
        </h1>
        <p className="mt-1.5 text-[14px] font-medium leading-[18px] text-[#506587] sm:mt-2">
          {storeName ?? 'Toko Anda'}
          <span className="mx-3 font-normal text-n-haze sm:mx-5">/</span>
          {formatLongDateId()}
        </p>
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:pt-2.5">{actions}</div>}
    </header>
  );
}

export interface PillTabItem {
  key: string;
  label: ReactNode;
  active: boolean;
  to?: string;
  onClick?: () => void;
}

export interface IndicatorRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const SLIDING_GROUP_CACHE = new Map<string, { rect: IndicatorRect; at: number }>();

/**
 * Mengukur posisi item aktif untuk indikator geser kiri/kanan (underline tab maupun pill chip).
 * Bila groupKey sama di halaman berbeda (mis. Katalog <-> R&D), animasi tetap meluncur dari tab sebelumnya.
 */
export function useSlidingIndicator<T extends HTMLElement = HTMLDivElement>(
  activeKey: string | null,
  groupKey?: string
) {
  const containerRef = useRef<T | null>(null);
  const itemRefs = useRef(new Map<string, HTMLElement>());
  const [rect, setRect] = useState<IndicatorRect | null>(null);
  const [animate, setAnimate] = useState(false);
  const hasMeasuredRef = useRef(false);
  const prevKeyRef = useRef<string | null>(activeKey);
  const lastMeasuredRef = useRef<IndicatorRect | null>(null);

  const setItemRef = useCallback((key: string, el: HTMLElement | null) => {
    if (el) itemRefs.current.set(key, el);
    else itemRefs.current.delete(key);
  }, []);

  useLayoutEffect(() => {
    const container = containerRef.current;
    const activeEl = activeKey ? itemRefs.current.get(activeKey) ?? null : null;
    if (!container || !activeEl) {
      setRect(null);
      return;
    }

    const measure = (): IndicatorRect => ({
      left: activeEl.offsetLeft,
      top: activeEl.offsetTop,
      width: activeEl.offsetWidth,
      height: activeEl.offsetHeight,
    });

    const next = measure();
    lastMeasuredRef.current = next;
    let raf1 = 0;
    let raf2 = 0;

    if (!hasMeasuredRef.current) {
      hasMeasuredRef.current = true;
      prevKeyRef.current = activeKey;
      const cached = groupKey ? SLIDING_GROUP_CACHE.get(groupKey) : undefined;
      const isFreshCrossRoute =
        cached &&
        Date.now() - cached.at < 1500 &&
        (cached.rect.left !== next.left ||
          cached.rect.top !== next.top ||
          cached.rect.width !== next.width);

      if (isFreshCrossRoute) {
        setAnimate(false);
        setRect(cached.rect);
        raf1 = window.requestAnimationFrame(() => {
          raf2 = window.requestAnimationFrame(() => {
            setAnimate(true);
            setRect(next);
          });
        });
      } else {
        setAnimate(false);
        setRect(next);
      }
    } else if (prevKeyRef.current !== activeKey) {
      prevKeyRef.current = activeKey;
      setAnimate(true);
      setRect(next);
    } else {
      setAnimate(false);
      setRect(next);
    }

    if (groupKey) {
      SLIDING_GROUP_CACHE.set(groupKey, { rect: next, at: Date.now() });
    }

    const syncWithoutAnim = () => {
      const updated = measure();
      const prev = lastMeasuredRef.current;
      if (
        prev &&
        prev.left === updated.left &&
        prev.top === updated.top &&
        prev.width === updated.width &&
        prev.height === updated.height
      ) {
        return;
      }
      lastMeasuredRef.current = updated;
      setAnimate(false);
      setRect(updated);
      if (groupKey) {
        SLIDING_GROUP_CACHE.set(groupKey, { rect: updated, at: Date.now() });
      }
    };

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncWithoutAnim) : null;
    ro?.observe(container);
    ro?.observe(activeEl);
    let cancelled = false;
    document.fonts?.ready.then(() => {
      if (!cancelled) syncWithoutAnim();
    });

    return () => {
      cancelled = true;
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
      ro?.disconnect();
    };
  }, [activeKey, groupKey]);

  useEffect(() => {
    return () => {
      if (!groupKey) return;
      const existing = SLIDING_GROUP_CACHE.get(groupKey);
      if (existing) {
        SLIDING_GROUP_CACHE.set(groupKey, { rect: existing.rect, at: Date.now() });
      }
    };
  }, [groupKey]);

  return { containerRef, setItemRef, rect, animate };
}

/** Tab bergaris bawah (Page 1). Nama tetap PillTabs agar pemanggil lama tidak berubah. */
export function PillTabs({ items, className }: { items: PillTabItem[]; className?: string }) {
  const activeKey = items.find((item) => item.active)?.key ?? null;
  const groupKey = items.map((item) => item.key).join('|');
  const { containerRef, setItemRef, rect, animate } = useSlidingIndicator<HTMLElement>(activeKey, groupKey);

  return (
    <nav
      ref={containerRef}
      className={cn(
        'no-scrollbar relative -mx-[18px] flex gap-7 overflow-x-auto border-b border-n-divider px-[18px] sm:mx-0 sm:gap-10 sm:px-0',
        className
      )}
      aria-label="Sub navigasi"
    >
      {items.map((item) => {
        const cls = cn(
          'n-tab active:transform-none',
          item.active && 'font-bold text-n-royal hover:text-n-royal'
        );
        return item.to ? (
          <Link
            key={item.key}
            ref={(el) => setItemRef(item.key, el)}
            to={item.to}
            aria-current={item.active ? 'page' : undefined}
            className={cls}
          >
            {item.label}
          </Link>
        ) : (
          <button
            key={item.key}
            ref={(el) => setItemRef(item.key, el)}
            type="button"
            onClick={item.onClick}
            aria-pressed={item.active}
            className={cls}
          >
            {item.label}
          </button>
        );
      })}
      {rect && (
        <span
          aria-hidden="true"
          style={{
            width: rect.width,
            transform: `translate3d(${rect.left}px, 0, 0)`,
            transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className={cn(
            'pointer-events-none absolute bottom-0 left-0 h-[3px] rounded-full bg-n-royal will-change-transform motion-reduce:transition-none',
            animate && 'transition-[transform,width] duration-300'
          )}
        />
      )}
    </nav>
  );
}

/** Pilihan bulat untuk memilih data di dalam halaman (bukan navigasi). */
export function ChoiceChips({ items, className }: { items: PillTabItem[]; className?: string }) {
  const activeKey = items.find((item) => item.active)?.key ?? null;
  const layoutKey = items.map((item) => item.key).join('|');
  const { containerRef, setItemRef, rect, animate } = useSlidingIndicator(activeKey, `chips:${layoutKey}`);

  return (
    <div
      ref={containerRef}
      className={cn(
        'no-scrollbar relative -mx-[18px] flex gap-2 overflow-x-auto px-[18px] sm:mx-0 sm:flex-wrap sm:px-0',
        className
      )}
    >
      {rect && (
        <span
          aria-hidden="true"
          style={{
            width: rect.width,
            height: rect.height,
            transform: `translate3d(${rect.left}px, ${rect.top}px, 0)`,
            transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
          }}
          className={cn(
            'pointer-events-none absolute left-0 top-0 z-10 rounded-full bg-n-royal will-change-transform motion-reduce:transition-none',
            animate && 'transition-[transform,width,height] duration-300'
          )}
        />
      )}
      {items.map((item) => (
        <button
          key={item.key}
          ref={(el) => setItemRef(item.key, el)}
          type="button"
          onClick={item.onClick}
          aria-pressed={item.active}
          className={cn(
            'n-chip bg-white px-6 active:transform-none sm:h-[41px] sm:px-[27px] sm:text-[17px] sm:font-medium',
            item.active ? 'text-white sm:font-bold' : 'text-n-royal hover:bg-n-soft'
          )}
        >
          <span className="relative z-20 inline-flex items-center gap-1.5">{item.label}</span>
        </button>
      ))}
    </div>
  );
}

/** Kartu sorotan biru gradasi di atas setiap halaman portal (Page 1). */
export function HeroCard({
  eyebrow,
  value,
  caption,
  photo,
  photoSrc,
  badge,
  action,
  pill,
  className,
}: {
  eyebrow?: ReactNode;
  value: ReactNode;
  caption?: ReactNode;
  photo?: PhotoKey | null;
  /** URL foto dinamis (mis. hasil menuPhoto()). Menggantikan prop photo bila diberikan. */
  photoSrc?: string | null;
  /** @deprecated Stempel tidak dipakai di Page 1. */
  badge?: { top: string; bottom: string } | null;
  action?: ReactNode;
  /** Label putih kecil di pojok kanan bawah foto, mis. harga promo. */
  pill?: ReactNode;
  className?: string;
}) {
  void badge;
  const imgSrc = photoSrc ?? (photo ? PHOTOS[photo] : null);
  return (
    <section
      className={cn(
        'relative flex min-h-[191px] overflow-hidden rounded-hero bg-n-hero text-white',
        className
      )}
    >
      <div
        className={cn(
          'relative z-10 flex min-w-0 flex-1 flex-col justify-center px-[18px] py-5 sm:px-[30px] sm:py-6',
          imgSrc && 'pr-[124px] md:pr-[440px]'
        )}
      >
        {eyebrow && <p className="n-eyebrow text-[13px] sm:text-[16px]">{eyebrow}</p>}
        <div className="mt-1.5 break-words text-[34px] font-extrabold leading-[1.15] tracking-[-0.02em] sm:mt-2 sm:text-[50px] sm:leading-[64px]">
          {value}
        </div>
        {(caption || action) && (
          <div className="mt-3 flex flex-col gap-4 md:mt-4 md:flex-row md:items-center md:gap-3">
            {caption && (
              <p className="max-w-[520px] text-[14px] font-medium leading-5 text-white sm:text-[17px] sm:leading-[22px]">
                {caption}
              </p>
            )}
            {action && <div className="shrink-0">{action}</div>}
          </div>
        )}
      </div>
      {imgSrc && (
        <div className="absolute inset-y-0 right-0 w-[110px] overflow-hidden rounded-card md:w-[403px]" aria-hidden="true">
          <img src={imgSrc} alt="" className="h-full w-full object-cover" loading="lazy" />
          {pill && (
            <span className="absolute bottom-5 right-7 hidden rounded-full bg-white px-9 py-2.5 text-[16px] font-bold text-n-navy md:inline-block">
              {pill}
            </span>
          )}
        </div>
      )}
    </section>
  );
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className,
  dark = false,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
  className?: string;
  dark?: boolean;
}) {
  return (
    <section className={cn(dark ? 'n-card-dark' : 'n-card', className)}>
      {(title || actions) && (
        <div className="flex items-start justify-between gap-3">
          {title && (
            <h2 className={cn('n-card-title', dark && 'text-white')}>{title}</h2>
          )}
          {actions}
        </div>
      )}
      {subtitle && <p className={cn('mt-3 n-card-sub', dark && 'text-n-mist')}>{subtitle}</p>}
      {children}
    </section>
  );
}

export function Row({
  label,
  value,
  valueClassName,
  className,
}: {
  label: ReactNode;
  value?: ReactNode;
  valueClassName?: string;
  className?: string;
}) {
  return (
    <div className={cn('n-row', className)}>
      <span className="min-w-0">{label}</span>
      {value !== undefined && <span className={cn('shrink-0 text-right', valueClassName)}>{value}</span>}
    </div>
  );
}

export function ProgressBar({
  value,
  tone = 'royal',
  className,
}: {
  value: number;
  tone?: 'royal' | 'risk' | 'warn' | 'success' | 'muted';
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, value));
  const fill = {
    royal: 'bg-n-royal',
    risk: 'bg-n-risk',
    warn: 'bg-n-warn-bar',
    success: 'bg-n-success-bar',
    muted: 'bg-n-faint',
  }[tone];
  return (
    <div className={cn('h-[7px] w-full overflow-hidden rounded-full bg-n-track', className)}>
      <div className={cn('h-full rounded-full transition-[width] duration-500', fill)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function StatusText({
  tone,
  children,
  className,
}: {
  tone: 'success' | 'danger' | 'warn' | 'royal' | 'muted';
  children: ReactNode;
  className?: string;
}) {
  const color = {
    success: 'text-n-success',
    danger: 'text-n-danger',
    warn: 'text-n-warn',
    royal: 'text-n-royal',
    muted: 'text-n-muted',
  }[tone];
  return <p className={cn('text-[14px] font-bold leading-[17px]', color, className)}>{children}</p>;
}
