import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Coffee,
  Cookie,
  Loader2,
  Minus,
  Plus,
  PlusCircle,
  ShoppingBag,
  Tag,
  Utensils,
  X,
} from 'lucide-react';
import { BrandWordmark } from '@/components/ui/BrandLogo';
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

function CategoryIcon({ category }: { category: MenuCategory }) {
  if (category === 'MAIN_DRINK') return <Coffee className="h-6 w-6" />;
  if (category === 'FOOD_SNACK') return <Utensils className="h-6 w-6" />;
  if (category === 'DESSERT') return <Cookie className="h-6 w-6" />;
  return <PlusCircle className="h-6 w-6" />;
}

export default function StorefrontPage() {
  const { slug = '' } = useParams<{ slug: string }>();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [cart, setCart] = useState<Record<string, number>>({});
  const [selectedUpsellId, setSelectedUpsellId] = useState<string | null>(null);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [activeCategory, setActiveCategory] = useState<'ALL' | MenuCategory>('ALL');

  const configQuery = useQuery({
    queryKey: ['toko', slug],
    queryFn: () => api.getPublicStorefront(slug),
    enabled: Boolean(slug),
    staleTime: 5_000,
  });

  const store = configQuery.data?.store;
  const menus = configQuery.data?.menus ?? [];
  const activePromos = configQuery.data?.active_promos ?? [];
  const activeUpsells = configQuery.data?.active_upsells ?? [];

  const availableCategories = useMemo(() => {
    const set = new Set(menus.map((m) => m.category));
    return (['MAIN_DRINK', 'FOOD_SNACK', 'DESSERT', 'ADD_ON'] as MenuCategory[]).filter((c) =>
      set.has(c)
    );
  }, [menus]);

  const filteredMenus = useMemo(
    () =>
      activeCategory === 'ALL'
        ? menus
        : menus.filter((m) => m.category === activeCategory),
    [menus, activeCategory]
  );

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

  const updateQty = (code: string, delta: number) => {
    setCart((prev) => {
      const next = Math.max(0, (prev[code] ?? 0) + delta);
      const copy = { ...prev };
      if (next === 0) delete copy[code];
      else copy[code] = next;
      return copy;
    });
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
      setMobileSheetOpen(false);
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
        setSelectedUpsellId(null);
        await queryClient.invalidateQueries({ queryKey: ['toko', slug] });
        pushToast({ variant: 'warning', title: 'Kuota promo habis', description: err.message });
        return;
      }
      pushToast({
        variant: 'error',
        title: 'Pesanan gagal',
        description: err instanceof Error ? err.message : 'Terjadi kendala pada server.',
      });
    },
  });

  if (configQuery.isLoading) {
    return (
      <div className="min-h-screen bg-[#F5F3E6] p-6">
        <div className="mx-auto max-w-7xl space-y-5">
          <Skeleton className="h-16 w-full rounded-2xl" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-44 rounded-2xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (configQuery.isError || !store) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAF8F1] p-4">
        <div className="max-w-sm rounded-xl border border-slate-200 bg-white p-8 text-center">
          <AlertCircle className="mx-auto h-9 w-9 text-rose-500" />
          <h1 className="mt-3 text-base font-semibold text-slate-900">Store not found</h1>
          <p className="mt-1 text-xs text-slate-500">
            Double-check the store ordering link and try again.
          </p>
          <Link
            to="/"
            className="mt-5 inline-flex h-9 items-center rounded-lg bg-[#7C5649] px-4 text-xs font-medium text-white hover:bg-[#634237]"
          >
            Back to home
          </Link>
        </div>
      </div>
    );
  }

  const cartPanelContent = (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-[15px] font-medium text-[#2B211C]">
          <ShoppingBag className="h-4 w-4 text-[#7C5649]" />
          <span>Order Cart ({totalQty})</span>
        </h2>
        {cartItems.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setCart({});
              setSelectedUpsellId(null);
            }}
            className="text-xs font-medium text-[#797C86] hover:text-[#2B211C]"
          >
            Clear
          </button>
        )}
      </div>

      {cartItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-[#FAF8F1] p-6 text-center">
          <ShoppingBag className="mx-auto h-7 w-7 text-slate-300" />
          <p className="mt-2 text-xs font-medium text-[#797C86]">
            Select items from the menu to start your order.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {cartItems.map(({ menu, qty }) => (
            <div
              key={menu.code}
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-[#F5F3E6] p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">{menu.name}</p>
                <p className="text-xs tabular-nums text-slate-500">
                  {formatRp(menu.effective_price_rp)}
                  {menu.active_discount_rp > 0 && (
                    <span className="ml-1.5 text-[11px] line-through">
                      {formatRp(menu.base_price_rp)}
                    </span>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => updateQty(menu.code, -1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-6 text-center text-sm font-bold tabular-nums">{qty}</span>
                <button
                  type="button"
                  onClick={() => updateQty(menu.code, 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {activeUpsellOffer && (
        <div className="animate-pop rounded-2xl border border-[#D5C7BA] bg-[#E9F1FD] p-3.5">
          <div className="flex items-start justify-between gap-2">
            <p className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide text-[#7C5649]">
              <Tag className="h-3.5 w-3.5" />
              Bundle Offer
            </p>
            <span className="shrink-0 rounded-md border border-[#DFD3C8] bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-[#7C5649]">
              {activeUpsellOffer.remaining_quota} / {activeUpsellOffer.max_quota} left
            </span>
          </div>
          <p className="mt-1.5 text-sm font-semibold text-slate-900">
            {activeUpsellOffer.upsell_menu_name}
          </p>
          <p className="mt-0.5 text-xs text-slate-600">{activeUpsellOffer.title}</p>
          <div className="mt-3 flex items-center justify-between gap-2">
            <span className="text-sm font-semibold tabular-nums text-[#7C5649]">
              +{formatRp(activeUpsellOffer.promo_price_rp)}
            </span>
            <button
              type="button"
              onClick={() =>
                setSelectedUpsellId((prev) =>
                  prev === activeUpsellOffer.id ? null : activeUpsellOffer.id
                )
              }
              className={cn(
                'h-9 rounded-lg px-3.5 text-xs font-medium transition',
                acceptedUpsell
                  ? 'border border-[#7C5649] bg-white text-[#7C5649]'
                  : 'bg-[#7C5649] text-white hover:bg-[#634237]'
              )}
            >
              {acceptedUpsell ? 'Added (Remove)' : 'Add Offer'}
            </button>
          </div>
        </div>
      )}

      <div className="border-t border-slate-200 pt-3">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium text-[#45474D]">Total</span>
          <span className="text-lg font-semibold tabular-nums text-[#2B211C]">
            {formatRp(subtotalRp)}
          </span>
        </div>
        <button
          type="button"
          disabled={cartItems.length === 0 || checkoutMutation.isPending}
          onClick={() => checkoutMutation.mutate()}
          className="mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-[11px] bg-[#7C5649] px-4 text-sm font-medium text-white transition hover:bg-[#634237] disabled:opacity-45"
        >
          {checkoutMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          <span>Place Order</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF8F1] text-[#2B211C]">
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <BrandWordmark
            compact
            subtitle={`${store.name}${store.city ? ` · ${store.city}` : ''}`}
          />
          <span className="rounded-md border border-slate-200 bg-[#FAF8F1] px-3 py-1 text-[11px] font-medium text-[#45474D]">
            {BUSINESS_TYPE_META[store.business_type]?.label ?? store.business_type}
          </span>
        </div>
      </header>

      <main className="animate-page mx-auto max-w-7xl px-4 py-6 pb-28 sm:px-6 lg:px-8 lg:pb-12">
        {activePromos.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-2 rounded-2xl border border-[#DFD3C8] bg-[#F2ECE7] px-4 py-3 text-xs font-medium text-[#7C5649]">
            <Tag className="h-4 w-4" />
            <span>Active store promos:</span>
            {activePromos.map((p) => (
              <span
                key={p.id}
                className="rounded-md bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#7C5649] shadow-xs"
              >
                {p.title} (-{formatRp(p.discount_amount_rp)} ·{' '}
                {formatHourRange(p.active_start_hour, p.active_end_hour)})
              </span>
            ))}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          <section className="lg:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-[22px] font-medium tracking-[-0.02em] text-[#2B211C]">
                  {store.name} Menu
                </h1>
                <p className="text-[12px] text-[#797C86]">
                  {filteredMenus.length} of {menus.length} items
                </p>
              </div>
              {availableCategories.length > 1 && (
                <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto">
                  <button
                    type="button"
                    onClick={() => setActiveCategory('ALL')}
                    className={cn(
                      'h-8 shrink-0 rounded-lg border px-3 text-[12px] font-medium transition',
                      activeCategory === 'ALL'
                        ? 'border-[#7C5649] bg-[#7C5649] text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    )}
                  >
                    All ({menus.length})
                  </button>
                  {availableCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setActiveCategory(cat)}
                      className={cn(
                        'h-8 shrink-0 rounded-lg border px-3 text-[12px] font-medium transition',
                        activeCategory === cat
                          ? 'border-[#7C5649] bg-[#7C5649] text-white'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      )}
                    >
                      {CATEGORY_META[cat].label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {filteredMenus.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-200 bg-white p-10 text-center text-xs text-[#797C86]">
                No menu items in this category yet.
              </div>
            ) : (
              <div className="stagger-grid grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
                {filteredMenus.map((menu) => {
                  const catMeta = CATEGORY_META[menu.category];
                  const qty = cart[menu.code] ?? 0;
                  const hasPromo = menu.active_discount_rp > 0;
                  return (
                    <div
                      key={menu.code}
                      className="card-lift flex items-center gap-3 rounded-[16px] border border-slate-200/80 bg-white p-3.5 sm:flex-col sm:items-stretch"
                    >
                      <div
                        className={cn(
                          'relative flex h-16 w-16 shrink-0 items-center justify-center rounded-xl sm:h-24 sm:w-full',
                          catMeta.tileBg,
                          catMeta.iconColor
                        )}
                      >
                        <CategoryIcon category={menu.category} />
                        {hasPromo && (
                          <span className="absolute left-1.5 top-1.5 rounded-md bg-[#7C5649] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            -{formatRp(menu.active_discount_rp)}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <span
                          className={cn(
                            'inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-medium',
                            catMeta.badgeClass
                          )}
                        >
                          {catMeta.label}
                        </span>
                        <p className="mt-1 truncate text-[14px] font-medium text-[#2B211C]">
                          {menu.name}
                        </p>
                        <div className="mt-0.5 flex items-baseline gap-1.5 tabular-nums">
                          <span className="text-[14px] font-semibold text-[#7C5649]">
                            {formatRp(menu.effective_price_rp)}
                          </span>
                          {hasPromo && (
                            <span className="text-[11px] text-slate-400 line-through">
                              {formatRp(menu.base_price_rp)}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0 sm:mt-1 sm:w-full">
                        {qty === 0 ? (
                          <button
                            type="button"
                            onClick={() => updateQty(menu.code, 1)}
                            className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#7C5649] text-white transition hover:bg-[#634237] sm:w-full sm:gap-1.5 sm:text-xs sm:font-medium"
                          >
                            <Plus className="h-4 w-4" />
                            <span className="hidden sm:inline">Add</span>
                          </button>
                        ) : (
                          <div className="flex items-center justify-between gap-1 rounded-xl border border-[#D5C7BA] bg-[#E9F1FD] p-1">
                            <button
                              type="button"
                              onClick={() => updateQty(menu.code, -1)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#7C5649] shadow-sm"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-[24px] text-center text-sm font-bold tabular-nums text-[#7C5649]">
                              {qty}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateQty(menu.code, 1)}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#7C5649] text-white"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <aside className="hidden lg:col-span-4 lg:block">
            <div className="sticky top-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              {cartPanelContent}
            </div>
          </aside>
        </div>
      </main>

      {totalQty > 0 && (
        <div className="fixed inset-x-4 bottom-4 z-40 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            className="flex min-h-[52px] w-full items-center justify-between rounded-2xl bg-[#7C5649] px-4 text-white shadow-lg"
          >
            <div className="flex items-center gap-2.5 text-sm font-bold tabular-nums">
              <span className="rounded-lg bg-white/20 px-2 py-0.5 text-xs">{totalQty}</span>
              <span>Lihat Keranjang</span>
            </div>
            <span className="text-sm font-extrabold tabular-nums">{formatRp(subtotalRp)}</span>
          </button>
        </div>
      )}

      {mobileSheetOpen && (
        <div className="fixed inset-0 z-50 flex items-end lg:hidden">
          <div
            aria-hidden="true"
            onClick={() => setMobileSheetOpen(false)}
            className="animate-backdrop fixed inset-0 bg-slate-950/60 backdrop-blur-[2px]"
          />
          <div className="animate-sheet relative max-h-[85vh] w-full overflow-y-auto rounded-t-3xl bg-white p-5 pb-7 shadow-2xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300" />
            <button
              type="button"
              onClick={() => setMobileSheetOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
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
