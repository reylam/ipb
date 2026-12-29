import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Minus, Plus, X } from 'lucide-react';
import { menuPhoto, storeInitials, usePageTitle, useSlidingIndicator } from '@/components/ds';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import {
  BUSINESS_TYPE_META,
  CATEGORY_META,
  formatHourRange,
  formatRp,
  type MenuCategory,
} from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { api, ApiError, type StorefrontUpsellDto } from '@/services/api';

export default function StorefrontPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [cart, setCart] = useState<Record<string, number>>({});
  const [selectedUpsellId, setSelectedUpsellId] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<'ALL' | MenuCategory>('ALL');
  const [lastOrder, setLastOrder] = useState<{ receiptId: string; totalRp: number; remainingQuota: number | null } | null>(null);

  const configQuery = useQuery({
    queryKey: ['toko', slug],
    queryFn: () => api.getPublicStorefront(slug),
    enabled: Boolean(slug),
    staleTime: 5_000,
  });

  const store = configQuery.data?.store;
  usePageTitle(store ? `Menu ${store.name}` : 'Menu Toko');
  const menus = configQuery.data?.menus ?? [];
  const activePromos = configQuery.data?.active_promos ?? [];
  const activeUpsells = configQuery.data?.active_upsells ?? [];

  const availableCategories = useMemo(() => {
    const set = new Set(menus.map((m) => m.category));
    return (['MAIN_DRINK', 'FOOD_SNACK', 'DESSERT', 'ADD_ON'] as MenuCategory[]).filter((c) =>
      set.has(c)
    );
  }, [menus]);

  const categoryIndicator = useSlidingIndicator(
    activeCategory,
    availableCategories.length > 1 ? `storefront:${slug}:${availableCategories.join('|')}` : undefined
  );

  const filteredMenus = useMemo(() => {
    const list = activeCategory === 'ALL' ? menus : menus.filter((m) => m.category === activeCategory);
    // Menu yang masih tersedia tampil lebih dulu; urutan asli dipertahankan di tiap kelompok.
    return [...list].sort((a, b) => Number(a.available_servings === 0) - Number(b.available_servings === 0));
  }, [menus, activeCategory]);

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([code, qty]) => {
        const menu = menus.find((m) => m.code === code);
        return menu ? { menu, qty } : null;
      })
      .filter((x): x is { menu: (typeof menus)[number]; qty: number } => Boolean(x));
  }, [cart, menus]);

  const eligibleUpsells = useMemo(() => {
    const cartCodes = new Set(cartItems.map((ci) => ci.menu.code));
    return activeUpsells.filter(
      (u) => cartCodes.has(u.anchor_menu_code) && u.remaining_quota > 0
    );
  }, [cartItems, activeUpsells]);

  const activeUpsellOffer: StorefrontUpsellDto | null = eligibleUpsells[0] ?? null;
  const acceptedUpsell =
    activeUpsellOffer && selectedUpsellId === activeUpsellOffer.id
      ? activeUpsellOffer
      : null;

  const totalQty =
    cartItems.reduce((acc, ci) => acc + ci.qty, 0) + (acceptedUpsell ? 1 : 0);
  const subtotalRp =
    cartItems.reduce((acc, ci) => acc + ci.menu.effective_price_rp * ci.qty, 0) +
    (acceptedUpsell ? acceptedUpsell.promo_price_rp : 0);

  /** Batas porsi per menu dari stok bahan (null = tidak dibatasi), juga dibatasi 50 per pesanan. */
  const maxQtyFor = (code: string) => {
    const servings = menus.find((m) => m.code === code)?.available_servings ?? null;
    return Math.min(50, servings ?? 50);
  };

  const updateQty = (code: string, delta: number) => {
    setCart((prev) => {
      const next = Math.min(maxQtyFor(code), Math.max(0, (prev[code] ?? 0) + delta));
      const copy = { ...prev };
      if (next === 0) delete copy[code];
      else copy[code] = next;
      return copy;
    });
    setLastOrder(null);
  };

  const checkoutMutation = useMutation({
    mutationFn: () =>
      api.checkoutPublicStorefront(slug, {
        items: cartItems.map((ci) => ({ menu_code: ci.menu.code, qty: ci.qty })),
        accepted_upsell_rule_id: acceptedUpsell?.id,
      }),
    onSuccess: async (res) => {
      setCart({});
      setSelectedUpsellId(null);
      setLastOrder({ receiptId: res.receipt_id, totalRp: res.total_net_rp, remainingQuota: res.upsell_remaining_quota });
      await queryClient.invalidateQueries({ queryKey: ['toko', slug] });
      await queryClient.invalidateQueries({ queryKey: ['overview'] });
      await queryClient.invalidateQueries({ queryKey: ['catalog'] });
      const quotaNote =
        res.upsell_remaining_quota !== null
          ? ` Sisa kuota promo: ${res.upsell_remaining_quota}.`
          : '';
      pushToast({
        variant: 'success',
        title: `Pesanan ${res.receipt_id} berhasil`,
        description: `Total ${formatRp(res.total_net_rp)}.${quotaNote}`,
      });
    },
    onError: async (err) => {
      if (err instanceof ApiError && err.status === 409) {
        const titles: Record<string, string> = {
          OUT_OF_STOCK: 'Stok tidak mencukupi',
          MENU_UNAVAILABLE: 'Menu tidak tersedia',
          UPSELL_ANCHOR_MISSING: 'Promo tidak berlaku',
          QUOTA_EXHAUSTED: 'Kuota promo habis',
        };
        if (err.code !== 'OUT_OF_STOCK') setSelectedUpsellId(null);
        await queryClient.invalidateQueries({ queryKey: ['toko', slug] });
        pushToast({ variant: 'warning', title: titles[err.code] ?? 'Pesanan perlu diperbarui', description: err.message });
        return;
      }
      pushToast({
        variant: 'error',
        title: 'Pesanan gagal',
        description: err instanceof Error ? err.message : 'Terjadi kendala pada server.',
      });
    },
  });

  const header = (
    <header className="mx-auto flex max-w-[1440px] items-center justify-between gap-3 px-4 pt-4 sm:px-[82px] sm:pt-5">
      <Link to="/" className="text-[26px] font-bold leading-10 tracking-[-0.05em] text-n-brand">
        nalaris
      </Link>
      {store && (
        <span className="inline-flex h-10 items-center rounded-full bg-n-sky px-[22px] text-[14px] font-bold text-n-brand">
          {BUSINESS_TYPE_META[store.business_type]?.label ?? store.business_type}
        </span>
      )}
    </header>
  );

  if (configQuery.isLoading) {
    return (
      <div className="min-h-screen bg-n-cream font-jakarta">
        {header}
        <div className="mx-auto mt-7 max-w-[1440px] space-y-5 px-4 sm:px-[82px]">
          <Skeleton className="h-[164px] w-full rounded-card" />
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:w-[820px]">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-[102px] rounded-card" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (configQuery.isError || !store) {
    return (
      <div className="min-h-screen bg-n-cream font-jakarta text-n-ink">
        {header}
        <main className="mx-auto mt-[120px] w-full max-w-[510px] px-4 sm:mt-[184px]">
          <section className="rounded-card border border-n-line bg-white p-6">
            <h1 className="text-[19px] font-bold tracking-[-0.02em]">Toko tidak ditemukan</h1>
            <p className="mt-4 text-[14px] font-medium text-n-slate">Periksa kembali tautan pemesanan toko, lalu coba lagi.</p>
            <Link to="/" className="p-btn-primary mt-3.5 w-full">
              Kembali ke beranda
            </Link>
          </section>
        </main>
      </div>
    );
  }

  const promoLine = [
    ...activeUpsells.map((u) => `Tambah ${u.upsell_menu_name} ${formatRp(u.promo_price_rp)}`),
    ...activePromos.map(
      (p) => `${p.title} -${formatRp(p.discount_amount_rp)} (${formatHourRange(p.active_start_hour, p.active_end_hour)})`
    ),
  ];

  const panelCls = 'rounded-card border border-n-line bg-white p-6';

  const stepper = (code: string, qty: number, name: string, size: 'sm' | 'md' = 'md') => {
    const atMax = qty >= maxQtyFor(code);
    return (
    <div className={cn('flex shrink-0 items-center rounded-full bg-n-soft', size === 'md' ? 'h-10 p-1' : 'h-8 p-0.5')}>
      <button
        type="button"
        aria-label={`Kurangi ${name}`}
        onClick={() => updateQty(code, -1)}
        className={cn('flex items-center justify-center rounded-full text-n-brand hover:bg-n-sky', size === 'md' ? 'h-8 w-8' : 'h-7 w-7')}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <span className="min-w-[24px] text-center text-[13px] font-bold tabular-nums text-n-ink" aria-live="polite">
        {qty}
      </span>
      <button
        type="button"
        aria-label={atMax ? `Stok ${name} tersisa ${qty}` : `Tambah ${name}`}
        title={atMax ? 'Sisa stok sudah semua di keranjang' : undefined}
        disabled={atMax}
        onClick={() => updateQty(code, 1)}
        className={cn(
          'flex items-center justify-center rounded-full bg-n-brand text-white hover:bg-n-brand-hover disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-n-brand',
          size === 'md' ? 'h-8 w-8' : 'h-7 w-7'
        )}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
    );
  };

  const showReceipt = Boolean(lastOrder) && cartItems.length === 0;

  const cartPanelContent =
    showReceipt && lastOrder ? (
      <section className={panelCls}>
        <h2 className="text-[19px] font-bold tracking-[-0.02em] text-n-ink">Pesanan {lastOrder.receiptId} berhasil</h2>
        <p className="mt-4 text-[14px] font-semibold text-n-success">
          Total {formatRp(lastOrder.totalRp)}
          {lastOrder.remainingQuota !== null && (
            <>
              <span className="mx-2">·</span>Sisa kuota promo: {lastOrder.remainingQuota}
            </>
          )}
        </p>
        <button
          type="button"
          onClick={() => {
            setLastOrder(null);
            setMobileSheetOpen(false);
          }}
          className="p-btn-primary mt-3.5 w-full"
        >
          Kembali ke menu
        </button>
      </section>
    ) : (
      <div className="space-y-[18px]">
        <section className={panelCls}>
          <h2 className="text-[19px] font-bold tracking-[-0.02em] text-n-ink">Keranjang ({totalQty})</h2>
          {cartItems.length === 0 ? (
            <p className="mt-4 text-[14px] font-medium text-n-slate">Pilih menu untuk mulai memesan.</p>
          ) : (
            <ul className="mt-4 border-t border-n-field">
              {cartItems.map(({ menu, qty }) => (
                <li key={menu.code} className="flex items-center justify-between gap-3 py-2.5 text-[13px] font-semibold text-n-ink">
                  <span className="min-w-0 flex-1 truncate">{menu.name}</span>
                  {stepper(menu.code, qty, menu.name, 'sm')}
                  <span className="w-[76px] text-right font-bold tabular-nums">{formatRp(menu.effective_price_rp * qty)}</span>
                </li>
              ))}
              {acceptedUpsell && (
                <li className="flex items-center justify-between gap-3 py-2.5 text-[13px] font-semibold text-n-ink">
                  <span className="min-w-0 flex-1 truncate">{acceptedUpsell.upsell_menu_name} (promo)</span>
                  <span className="font-bold tabular-nums">{formatRp(acceptedUpsell.promo_price_rp)}</span>
                </li>
              )}
            </ul>
          )}
          <button
            type="button"
            disabled={cartItems.length === 0}
            onClick={() => {
              setCart({});
              setSelectedUpsellId(null);
            }}
            className="p-btn-soft mt-3.5 w-full"
          >
            Kosongkan
          </button>
        </section>

        {activeUpsellOffer && (
          <section className={cn(panelCls, 'animate-pop')}>
            <h2 className="text-[19px] font-bold tracking-[-0.02em] text-n-ink">Promo tambahan</h2>
            <p className="mt-4 text-[14px] font-bold tabular-nums text-n-success">
              Sisa {activeUpsellOffer.remaining_quota} dari {activeUpsellOffer.max_quota}
            </p>
            <p className="mt-4 text-[14px] font-medium text-n-slate">{activeUpsellOffer.upsell_menu_name}</p>
            <p className="mt-3.5 text-[14px] font-medium leading-5 text-n-slate">{activeUpsellOffer.title}</p>
            <button
              type="button"
              aria-pressed={Boolean(acceptedUpsell)}
              onClick={() => setSelectedUpsellId((prev) => (prev === activeUpsellOffer.id ? null : activeUpsellOffer.id))}
              className={cn(acceptedUpsell ? 'p-btn-soft' : 'p-btn-primary', 'mt-3.5 w-full')}
            >
              {acceptedUpsell ? 'Batalkan promo' : `Ambil promo · ${formatRp(activeUpsellOffer.promo_price_rp)}`}
            </button>
          </section>
        )}

        {cartItems.length > 0 && (
          <section className={panelCls}>
            <h2 className="text-[19px] font-bold tracking-[-0.02em] text-n-ink">Total</h2>
            <p className="mt-5 text-[30px] font-extrabold leading-none tracking-[-0.03em] tabular-nums text-n-brand">
              {formatRp(subtotalRp)}
            </p>
            <button
              type="button"
              disabled={checkoutMutation.isPending}
              onClick={() => checkoutMutation.mutate()}
              className="p-btn-primary mt-5 w-full"
            >
              {checkoutMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Pesan sekarang
            </button>
          </section>
        )}
      </div>
    );

  const chipCls = (active: boolean) =>
    cn(
      'inline-flex h-[37px] shrink-0 items-center rounded-full bg-n-sky px-[18px] text-[13px] font-bold transition-colors active:transform-none',
      active ? 'text-white' : 'text-n-brand hover:bg-n-sky-hover'
    );

  return (
    <div className="min-h-screen bg-n-cream font-jakarta text-n-ink">
      {header}

      <main className="animate-page mx-auto max-w-[1440px] px-4 pb-28 pt-6 sm:px-[82px] sm:pt-7 lg:pb-16">
        <section className="relative overflow-hidden rounded-card bg-n-banner px-5 py-6 text-white sm:px-5 sm:py-[24px]">
          <div className="relative">
            <p className="text-[14px] font-bold">
              {store.name}
              {store.city && (
                <>
                  <span className="mx-1.5">·</span>
                  {store.city}
                </>
              )}
            </p>
            <h1 className="mt-4 text-[30px] font-extrabold leading-tight tracking-[-0.04em] sm:mt-5 sm:text-[40px]">
              Menu {store.name}
            </h1>
            {promoLine.length > 0 && (
              <p className="mt-3 text-[14px] font-bold sm:mt-4 sm:text-[15px]">
                Promo hari ini:<span className="ml-1.5 font-semibold">{promoLine.join(' · ')}</span>
              </p>
            )}
          </div>
        </section>

        <div className="mt-7 grid grid-cols-1 items-start gap-10 lg:grid-cols-[minmax(0,820px)_minmax(0,414px)] lg:justify-between">
          <section>
            {availableCategories.length > 1 && (
              <div
                ref={categoryIndicator.containerRef}
                className="no-scrollbar relative -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0"
                role="tablist"
              >
                {categoryIndicator.rect && (
                  <span
                    aria-hidden="true"
                    style={{
                      width: categoryIndicator.rect.width,
                      height: categoryIndicator.rect.height,
                      transform: `translate3d(${categoryIndicator.rect.left}px, ${categoryIndicator.rect.top}px, 0)`,
                      transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
                    }}
                    className={cn(
                      'pointer-events-none absolute left-0 top-0 z-10 rounded-full bg-n-brand will-change-transform motion-reduce:transition-none',
                      categoryIndicator.animate && 'transition-[transform,width,height] duration-300'
                    )}
                  />
                )}
                <button
                  ref={(el) => categoryIndicator.setItemRef('ALL', el)}
                  type="button"
                  role="tab"
                  aria-selected={activeCategory === 'ALL'}
                  onClick={() => setActiveCategory('ALL')}
                  className={chipCls(activeCategory === 'ALL')}
                >
                  <span className="relative z-20">Semua ({menus.length})</span>
                </button>
                {availableCategories.map((cat) => (
                  <button
                    key={cat}
                    ref={(el) => categoryIndicator.setItemRef(cat, el)}
                    type="button"
                    role="tab"
                    aria-selected={activeCategory === cat}
                    onClick={() => setActiveCategory(cat)}
                    className={chipCls(activeCategory === cat)}
                  >
                    <span className="relative z-20">{CATEGORY_META[cat].label}</span>
                  </button>
                ))}
              </div>
            )}
            <p className="mt-6 text-[13px] font-medium text-n-slate">
              {filteredMenus.length} dari {menus.length} menu
            </p>

            {filteredMenus.length === 0 ? (
              <p className="mt-5 rounded-card border border-n-line bg-white p-8 text-center text-[13px] font-medium text-n-slate">
                Belum ada menu di kategori ini.
              </p>
            ) : (
              <div className="stagger-grid mt-5 grid grid-cols-1 gap-[15px] sm:grid-cols-2 sm:gap-x-5">
                {filteredMenus.map((menu) => {
                  const qty = cart[menu.code] ?? 0;
                  const hasPromo = menu.active_discount_rp > 0;
                  const soldOut = menu.available_servings === 0;
                  const lowStock = menu.available_servings !== null && menu.available_servings > 0 && menu.available_servings <= 5;
                  const photo = menuPhoto(menu.name);
                  return (
                    <article
                      key={menu.code}
                      className={cn(
                        'flex min-h-[102px] items-center gap-[13px] rounded-card border border-n-line bg-white p-[10px] pr-[17px]',
                        soldOut && 'opacity-60'
                      )}
                    >
                      <div className="flex h-[83px] w-[80px] shrink-0 items-center justify-center overflow-hidden rounded-field bg-n-soft">
                        {photo ? (
                          <img src={photo} alt="" className="h-full w-full object-cover" loading="lazy" />
                        ) : (
                          <span className="text-[19px] font-bold text-n-brand">{storeInitials(menu.name).slice(0, 2)}</span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-medium text-n-slate">
                          {CATEGORY_META[menu.category].label}
                          {lowStock && <span className="ml-1.5 font-bold text-n-warn">· Sisa {menu.available_servings}</span>}
                        </p>
                        <p className="mt-1 truncate text-[16px] font-bold tracking-[-0.01em] text-n-ink">{menu.name}</p>
                        <p className="mt-3.5 flex items-baseline gap-2 tabular-nums">
                          <span className="text-[15px] font-semibold text-n-brand">{formatRp(menu.effective_price_rp)}</span>
                          {hasPromo && (
                            <span className="text-[12px] font-medium text-n-slate line-through">{formatRp(menu.base_price_rp)}</span>
                          )}
                        </p>
                      </div>
                      {soldOut && qty === 0 ? (
                        <span className="inline-flex h-10 shrink-0 items-center rounded-full bg-n-cream px-[18px] text-[13px] font-bold text-n-slate">
                          Habis
                        </span>
                      ) : qty === 0 ? (
                        <button
                          type="button"
                          aria-label={`Tambah ${menu.name} ke keranjang`}
                          onClick={() => updateQty(menu.code, 1)}
                          className="h-10 shrink-0 rounded-full bg-n-soft px-[22px] text-[13px] font-bold text-n-brand transition-colors hover:bg-n-brand hover:text-white"
                        >
                          Tambah
                        </button>
                      ) : (
                        stepper(menu.code, qty, menu.name)
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <aside className="hidden lg:sticky lg:top-6 lg:block">{cartPanelContent}</aside>
        </div>
      </main>

      {(totalQty > 0 || showReceipt) && !mobileSheetOpen && (
        <div className="fixed inset-x-4 bottom-4 z-40 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="flex h-14 w-full items-center justify-between rounded-full bg-n-brand px-5 text-white shadow-[0_12px_30px_-10px_rgba(4,63,165,0.6)]"
          >
            <span className="flex items-center gap-2.5 text-[14px] font-bold tabular-nums">
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[12px]">{totalQty}</span>
              {showReceipt ? 'Lihat Pesanan' : 'Lihat Keranjang'}
            </span>
            <span className="text-[15px] font-extrabold tabular-nums">
              {formatRp(showReceipt && lastOrder ? lastOrder.totalRp : subtotalRp)}
            </span>
          </button>
        </div>
      )}

      {mobileSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end lg:hidden" role="dialog" aria-modal="true" aria-label="Keranjang">
          <div aria-hidden="true" onClick={() => setMobileSheetOpen(false)} className="animate-backdrop fixed inset-0 bg-n-navy/60" />
          <div className="animate-sheet relative max-h-[85vh] w-full overflow-y-auto rounded-t-card bg-white p-4 pb-7 pt-10">
            <div className="absolute left-1/2 top-3 h-1 w-10 -translate-x-1/2 rounded-full bg-n-field" />
            <button
              type="button"
              aria-label="Tutup keranjang"
              onClick={() => setMobileSheetOpen(false)}
              className="absolute right-4 top-3 rounded-full p-1.5 text-n-slate hover:bg-n-sky"
            >
              <X className="h-5 w-5" />
            </button>
            {cartPanelContent}
          </div>
        </div>
      )}
    </div>
  );
}
