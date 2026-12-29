import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRightCircle, ArrowUpRight, ChevronLeft, ChevronRight, Loader2, TrendingUp } from 'lucide-react';
import { Card, PHOTOS, PageHeader, PillTabs, trendPhoto, usePageTitle } from '@/components/ds';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { formatPct, formatPriceBand, formatRp, type MenuCategory } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import {
  api,
  ApiError,
  type MarketTrendDto,
  type RndIdeationResponse,
  type RndProductConceptDto,
} from '@/services/api';

const MOMENTUM_LABEL: Record<MarketTrendDto['momentum'], string> = {
  NAIK_PESAT: 'Naik pesat',
  STABIL_TINGGI: 'Permintaan tinggi',
  EMERGING: 'Mulai naik',
};

const CATEGORY_LABEL_ID: Record<MenuCategory, string> = {
  MAIN_DRINK: 'Minuman',
  FOOD_SNACK: 'Makanan',
  DESSERT: 'Dessert',
  ADD_ON: 'Tambahan',
};

/** Rentang harga ringkas untuk chip kartu tren, mis. "Rp22.000 - 32.000". */
function compactBand(raw: string): string {
  const nums = (raw.match(/\d[\d.,]*/g) ?? []).map((n) => Number(n.replace(/[.,]/g, ''))).filter((n) => n > 0);
  const [lo, hi] = nums;
  if (lo !== undefined && hi !== undefined) return `${formatRp(lo)} - ${hi.toLocaleString('id-ID')}`;
  return formatPriceBand(raw);
}

const TILE_INPUT =
  'h-[50px] w-full rounded-field bg-[#EFF5FD] px-4 text-[16px] font-medium text-n-navy outline-none placeholder:text-n-faint focus:ring-2 focus:ring-n-royal/30';

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="block text-[15px] font-bold text-n-muted">
        {label}
      </label>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

export default function RndPage() {
  usePageTitle('R&D menu');
  const { store } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [selectedTrendId, setSelectedTrendId] = useState<string | null>(null);
  const [goalText, setGoalText] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [targetMargin, setTargetMargin] = useState('60');
  const [result, setResult] = useState<RndIdeationResponse | null>(null);
  const [editedConcepts, setEditedConcepts] = useState<RndProductConceptDto[]>([]);
  const [focusedConceptId, setFocusedConceptId] = useState<string | null>(null);
  const [appliedIds, setAppliedIds] = useState<Record<string, boolean>>({});
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const trendRailRef = useRef<HTMLDivElement>(null);
  const briefRef = useRef<HTMLElement>(null);

  const trendsQuery = useQuery({
    queryKey: ['rnd-trends', store?.id],
    queryFn: api.getRndTrends,
    staleTime: 60_000,
  });

  const ideateMutation = useMutation({
    mutationFn: api.ideateRnd,
    onSuccess: (data) => {
      setResult(data);
      setEditedConcepts(data.concepts);
      setFocusedConceptId(data.concepts[0]?.id ?? null);
      setAppliedIds({});
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Konsep belum bisa dibuat',
        description: err instanceof ApiError ? err.message : 'Coba lagi sebentar lagi.',
      });
    },
  });

  const applyMutation = useMutation({
    mutationFn: (concept: RndProductConceptDto) => {
      setApplyingId(concept.id);
      return api.applyRndProduct({
        name: concept.name,
        category: concept.category,
        base_price_rp: concept.base_price_rp,
        other_cost_rp: concept.other_cost_rp,
        packaging_cost_rp: concept.packaging_cost_rp,
        ingredients: concept.ingredients.map((i) => ({
          name: i.name,
          existing_code: i.existing_code,
          unit: i.unit,
          unit_cost_rp: i.unit_cost_rp,
          shelf_life_days: i.shelf_life_days,
          qty_per_serving: i.qty_per_serving,
          initial_stock_qty: i.initial_stock_qty,
        })),
      });
    },
    onSuccess: async (res, concept) => {
      setAppliedIds((prev) => ({ ...prev, [concept.id]: true }));
      setApplyingId(null);
      await queryClient.invalidateQueries({ queryKey: ['catalog'] });
      await queryClient.invalidateQueries({ queryKey: ['overview'] });
      pushToast({
        variant: 'success',
        title: `${res.menu.name} masuk katalog`,
        description:
          res.created_ingredients.length > 0
            ? `${res.created_ingredients.length} bahan baru dibuat beserta batch awal.`
            : 'Semua bahan resep terhubung ke stok katalog yang ada.',
      });
    },
    onError: (err) => {
      setApplyingId(null);
      pushToast({
        variant: 'error',
        title: 'Menu belum bisa diterbitkan',
        description: err instanceof ApiError ? err.message : 'Periksa nama dan harga menu.',
      });
    },
  });

  const handleSelectTrend = (trend: MarketTrendDto) => {
    setSelectedTrendId(trend.id);
    setGoalText(trend.suggestedGoal);
    setTargetMargin(String(trend.targetMarginPct));
    setResult(null);
    briefRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (goalText.trim().length < 3) {
      pushToast({
        variant: 'warning',
        title: 'Tulis konsep menu dulu',
        description: 'Atau pilih salah satu tren pasar.',
      });
      return;
    }
    ideateMutation.mutate({
      goal_text: goalText.trim(),
      trend_id: selectedTrendId ?? undefined,
      target_price_rp: targetPrice ? Number(targetPrice) : undefined,
      target_margin_pct: Number(targetMargin) || 60,
    });
  };

  const updateConceptField = (id: string, patch: Partial<Pick<RndProductConceptDto, 'name' | 'base_price_rp'>>) => {
    setEditedConcepts((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const nextPrice = patch.base_price_rp ?? c.base_price_rp;
        const cmRp = nextPrice - c.hpp_rp;
        const cmPct = nextPrice > 0 ? Math.round((cmRp / nextPrice) * 10000) / 100 : 0;
        return { ...c, ...patch, base_price_rp: nextPrice, cm_rp: cmRp, cm_pct: cmPct };
      })
    );
  };

  const trends = trendsQuery.data?.trends ?? [];
  const hasResult = Boolean(result && editedConcepts.length > 0);
  const focused = editedConcepts.find((c) => c.id === focusedConceptId) ?? editedConcepts[0];

  const scrollTrends = (dir: 1 | -1) => {
    const el = trendRailRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * (el.clientWidth * 0.9), behavior: 'smooth' });
  };

  const header = (
    <div className="space-y-4 pb-1">
      <PageHeader
        title="Katalog & Stok"
        storeName={store?.name}
        actions={
          store ? (
            <a href={`/toko/${store.slug}`} target="_blank" rel="noreferrer" className="n-btn-soft px-9">
              Lihat toko
              <ArrowUpRight className="h-4 w-4" />
            </a>
          ) : null
        }
      />
      <PillTabs
        items={[
          { key: 'ingredients', label: 'Bahan baku & batch', active: false, to: '/catalog' },
          { key: 'menus', label: 'Menu & resep', active: false, to: '/catalog?tab=menus' },
          { key: 'rnd', label: 'R&D menu', active: true, to: '/rnd' },
          { key: 'profile', label: 'Profil toko', active: false, to: '/catalog?tab=profile' },
        ]}
      />
    </div>
  );

  /* ---------- D19: hasil konsep ---------- */
  if (hasResult && result && focused) {
    return (
      <div className="space-y-5">
        {header}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,477fr)_minmax(0,607fr)]">
          <Card title="Komposisi resep">
            <p className="mt-1 text-[13px] font-medium text-n-muted">
              {focused.name} · {CATEGORY_LABEL_ID[focused.category]}
            </p>
            <div className="mt-3">
              {focused.ingredients.map((ing) => (
                <div
                  key={`${focused.id}-${ing.name}`}
                  className="flex items-center justify-between gap-3 border-t border-n-divider py-3 text-[13px] font-bold text-n-navy"
                >
                  <span className="min-w-0 truncate">
                    {ing.name}
                    {!ing.is_existing && <span className="ml-2 text-[11px] font-bold text-n-warn">Bahan baru</span>}
                  </span>
                  <span className="shrink-0 tabular-nums">
                    {ing.qty_per_serving.toLocaleString('id-ID')} {ing.unit}
                  </span>
                </div>
              ))}
            </div>
            {result.overstock_opportunity && (
              <p className="mt-2 text-[13px] font-bold leading-[17px] text-n-warn">{result.overstock_opportunity}</p>
            )}
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setEditedConcepts([]);
              }}
              className="n-btn-soft mt-5 w-full"
            >
              Konsep baru
            </button>
          </Card>
          <div className="hidden overflow-hidden rounded-card lg:block">
            <img src={PHOTOS.barista} alt="" className="h-full max-h-[307px] w-full object-cover" />
          </div>
        </div>

        <section className="pt-2">
          <h2 className="text-[24px] font-bold leading-[1.25] tracking-[-0.02em] text-n-navy sm:text-[29px]">
            {editedConcepts.length === 3 ? 'Tiga' : editedConcepts.length} konsep siap uji
          </h2>
          <p className="mt-2 text-[14px] text-n-muted">Sesuaikan harga jual sebelum memasukkan menu ke katalog.</p>
          <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
            {editedConcepts.map((concept) => {
              const isApplied = Boolean(appliedIds[concept.id]);
              const isApplying = applyingId === concept.id && applyMutation.isPending;
              const isFocused = focused.id === concept.id;
              return (
                <article
                  key={concept.id}
                  className={cn('flex flex-col rounded-card border border-n-line bg-white p-6', isFocused && 'ring-2 ring-inset ring-n-royal/25')}
                >
                  <label htmlFor={`concept-name-${concept.id}`} className="sr-only">
                    Nama menu
                  </label>
                  <input
                    id={`concept-name-${concept.id}`}
                    type="text"
                    value={concept.name}
                    disabled={isApplied}
                    onChange={(e) => updateConceptField(concept.id, { name: e.target.value })}
                    className="-mx-1 w-full rounded-field bg-transparent px-1 text-[19px] font-bold text-n-navy outline-none focus:bg-n-cream disabled:opacity-100"
                  />
                  <p className="mt-1.5 line-clamp-2 text-[13px] leading-[17px] text-n-muted">{concept.pitch}</p>
                  <div className="mt-4 border-t border-n-divider">
                    <div className="flex items-center justify-between px-1.5 py-3 text-[13px] font-bold text-n-navy">
                      <span>HPP resep</span>
                      <span className="tabular-nums">{formatRp(concept.hpp_rp)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedConceptId(concept.id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="n-link px-1.5 text-[12px]"
                    >
                      {isFocused ? 'Resep ditampilkan di atas' : `Lihat resep (${concept.ingredients.length} bahan)`}
                    </button>
                  </div>
                  <label htmlFor={`concept-price-${concept.id}`} className="mt-4 block text-[12px] font-bold text-n-muted">
                    Harga jual
                  </label>
                  <input
                    id={`concept-price-${concept.id}`}
                    type="number"
                    min={2000}
                    step={500}
                    disabled={isApplied}
                    value={concept.base_price_rp}
                    onChange={(e) =>
                      updateConceptField(concept.id, { base_price_rp: Math.max(1000, Number(e.target.value) || 0) })
                    }
                    className="mt-3 h-[46px] w-full rounded-field bg-n-tile px-2 text-center text-[13px] tabular-nums text-n-muted outline-none focus:ring-2 focus:ring-n-royal/30"
                  />
                  <p
                    className={cn(
                      'mt-4 text-[14px] font-bold tabular-nums',
                      concept.cm_pct >= 50 ? 'text-n-success' : 'text-n-warn'
                    )}
                  >
                    Margin kontribusi {formatPct(concept.cm_pct)}
                  </p>
                  <div className="mt-auto pt-5">
                    {isApplied ? (
                      <p className="py-3 text-[14px] font-bold text-n-royal">Sudah terbit</p>
                    ) : (
                      <button
                        type="button"
                        disabled={applyMutation.isPending}
                        onClick={() => applyMutation.mutate(concept)}
                        className="n-btn-primary w-full"
                      >
                        {isApplying && <Loader2 className="h-4 w-4 animate-spin" />}
                        Masuk katalog
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  /* ---------- 192:91: brief + tren pasar ---------- */
  return (
    <div className="space-y-5">
      {header}

      <form
        onSubmit={handleSubmit}
        className="rounded-card bg-n-hero px-5 pb-8 pt-7 text-white sm:px-[69px] sm:pb-9 sm:pt-[38px]"
      >
        <h2 className="text-center text-[24px] font-bold leading-[1.3] tracking-[-0.02em] sm:text-[30px]">
          Ada ide menu baru hari ini?
        </h2>
        <label htmlFor="rnd-hero-goal" className="mt-4 block px-2.5 text-[15px] font-bold">
          Target konsep
        </label>
        <div className="relative mt-3">
          <input
            id="rnd-hero-goal"
            type="text"
            value={goalText}
            onChange={(e) => setGoalText(e.target.value)}
            placeholder="Contoh: Minuman segar dari bahan yang tersedia di toko"
            className="h-[54px] w-full rounded-full bg-white/10 pl-7 pr-16 text-[15px] text-white outline-none ring-white/40 placeholder:text-[#E4EEFF] focus:ring-2 sm:text-[16px]"
          />
          <button
            type="submit"
            disabled={ideateMutation.isPending}
            aria-label="Buat konsep"
            className="absolute right-3 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-white transition-colors hover:bg-white/15"
          >
            {ideateMutation.isPending ? <Loader2 className="h-5 w-5 animate-spin" /> : <ArrowRightCircle className="h-[26px] w-[26px]" strokeWidth={1.5} />}
          </button>
        </div>
      </form>

      <section>
        <h2 className="px-0.5 text-[22px] font-bold tracking-[-0.02em] text-n-navy sm:text-[25px]">Tren pasar</h2>
        {trendsQuery.isLoading ? (
          <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-[409px] rounded-card" />
            ))}
          </div>
        ) : trends.length === 0 ? (
          <p className="mt-4 n-card-sub">Belum ada tren pasar untuk jenis usaha ini.</p>
        ) : (
          <div className="relative mt-5">
            <div
              ref={trendRailRef}
              className="no-scrollbar -mx-[18px] flex snap-x snap-mandatory gap-5 overflow-x-auto px-[18px] sm:mx-0 sm:px-0"
            >
              {trends.map((trend, idx) => {
                const selected = selectedTrendId === trend.id;
                return (
                  <article
                    key={trend.id}
                    className={cn(
                      'relative h-[409px] w-[85%] shrink-0 snap-start overflow-hidden rounded-card bg-n-navy text-white sm:w-[calc((100%-40px)/3)]',
                      selected && 'ring-4 ring-n-royal/40'
                    )}
                  >
                    <img src={trendPhoto(trend.title, idx)} alt="" className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                    <div className="absolute inset-x-0 bottom-0 h-[277px] rounded-card bg-[linear-gradient(180deg,rgba(16,38,83,0)_0%,rgba(16,38,83,0.82)_45%,#102653_100%)]" />
                    <div className="absolute inset-x-8 top-6 flex items-center justify-between gap-2">
                      <span className="whitespace-nowrap rounded-full bg-n-royal px-[18px] py-1.5 text-[12px] font-bold tabular-nums">
                        {compactBand(trend.priceBandRp)}
                      </span>
                      <span className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[#D9F7E6] px-2.5 py-1.5 text-[12px] font-bold text-[#147552]">
                        <TrendingUp className="h-3.5 w-3.5" />
                        {MOMENTUM_LABEL[trend.momentum]}
                      </span>
                    </div>
                    <div className="absolute inset-x-[23px] bottom-5">
                      <h3 className="line-clamp-2 text-[22px] font-bold leading-[30px] sm:text-[24px]">{trend.title}</h3>
                      <p className="mt-1.5 line-clamp-2 text-[14px] font-medium leading-[19px] text-white/90">{trend.summary}</p>
                      <p className="mt-1 text-[12px] font-medium text-white/70">Target margin {trend.targetMarginPct}%</p>
                      <button
                        type="button"
                        onClick={() => handleSelectTrend(trend)}
                        aria-pressed={selected}
                        className="mt-3 flex h-[42px] w-full items-center justify-center rounded-full bg-white text-[16px] font-bold text-n-royal transition-colors hover:bg-n-soft"
                      >
                        {selected ? 'Tren dipilih' : 'Gunakan tren'}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
            {trends.length > 3 && (
              <>
                <button
                  type="button"
                  onClick={() => scrollTrends(-1)}
                  aria-label="Tren sebelumnya"
                  className="absolute -left-5 top-1/2 hidden h-[43px] w-[43px] -translate-y-1/2 items-center justify-center rounded-full bg-[#001866] text-white shadow-lg md:flex"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollTrends(1)}
                  aria-label="Tren berikutnya"
                  className="absolute -right-5 top-1/2 hidden h-[43px] w-[43px] -translate-y-1/2 items-center justify-center rounded-full bg-[#001866] text-white shadow-lg md:flex"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
              </>
            )}
          </div>
        )}
      </section>

      <section ref={briefRef} className="n-card scroll-mt-6">
        <h2 className="text-[21px] font-bold leading-7 text-n-navy">Rancang menu baru</h2>
        <form onSubmit={handleSubmit} className="mt-6 sm:mt-[34px]">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,480fr)_minmax(0,260fr)_minmax(0,274fr)] md:gap-[18px]">
            <Field label="Konsep" htmlFor="rnd-goal-text">
              <input
                id="rnd-goal-text"
                name="goalText"
                type="text"
                value={goalText}
                onChange={(e) => setGoalText(e.target.value)}
                placeholder="Minuman kopi dengan susu oat"
                className={TILE_INPUT}
              />
            </Field>
            <Field label="Target harga" htmlFor="rnd-target-price">
              <input
                id="rnd-target-price"
                name="targetPrice"
                type="number"
                min={2000}
                step={500}
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                placeholder="Otomatis"
                className={cn(TILE_INPUT, 'tabular-nums')}
              />
            </Field>
            <Field label="Target margin (%)" htmlFor="rnd-target-margin">
              <input
                id="rnd-target-margin"
                name="targetMargin"
                type="number"
                min={25}
                max={85}
                value={targetMargin}
                onChange={(e) => setTargetMargin(e.target.value)}
                className={cn(TILE_INPUT, 'tabular-nums')}
              />
            </Field>
          </div>
          <div className="mt-8 flex flex-col gap-4 sm:mt-[52px] sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[15px] font-medium leading-[22px] text-n-muted sm:text-[17px]">
              Nalaris akan menyiapkan tiga konsep beserta resep dan estimasi margin.
            </p>
            <button
              type="submit"
              disabled={ideateMutation.isPending}
              className="n-btn-primary h-12 shrink-0 px-10 text-[15px]"
            >
              {ideateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Buat 3 konsep
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
