import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  Loader2,
  Plus,
  Send,
  TrendingUp,
} from 'lucide-react';
import Reveal from '@/components/ui/Reveal';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { CATEGORY_META, formatPct, formatRp } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import {
  api,
  ApiError,
  type MarketTrendDto,
  type RndIdeationResponse,
  type RndProductConceptDto,
} from '@/services/api';

const MOMENTUM_META: Record<
  MarketTrendDto['momentum'],
  { label: string; badgeClass: string }
> = {
  NAIK_PESAT: {
    label: 'Naik Pesat',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  STABIL_TINGGI: {
    label: 'Permintaan Kuat',
    badgeClass: 'border-[#9EC1EB] bg-[#E9F1FD] text-[#043FA5]',
  },
  EMERGING: {
    label: 'Tren Baru',
    badgeClass: 'border-amber-200 bg-amber-50 text-amber-800',
  },
};

export default function RndPage() {
  const { store } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [selectedTrendId, setSelectedTrendId] = useState<string | null>(null);
  const [goalText, setGoalText] = useState('');
  const [targetPrice, setTargetPrice] = useState('');
  const [targetMargin, setTargetMargin] = useState('60');
  const [result, setResult] = useState<RndIdeationResponse | null>(null);
  const [editedConcepts, setEditedConcepts] = useState<RndProductConceptDto[]>([]);
  const [appliedIds, setAppliedIds] = useState<Record<string, boolean>>({});
  const [applyingId, setApplyingId] = useState<string | null>(null);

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
      setAppliedIds({});
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Gagal menjalankan R&D',
        description: err instanceof ApiError ? err.message : 'Coba ulangi beberapa saat lagi.',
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
        title: `${res.menu.name} ditambahkan ke katalog`,
        description:
          res.created_ingredients.length > 0
            ? `${res.created_ingredients.length} bahan baru otomatis dibuat beserta stok awal.`
            : 'Semua bahan terhubung ke katalog stok yang sudah ada.',
      });
    },
    onError: (err) => {
      setApplyingId(null);
      pushToast({
        variant: 'error',
        title: 'Gagal menerapkan produk',
        description: err instanceof ApiError ? err.message : 'Periksa kembali nama & harga produk.',
      });
    },
  });

  const handleSelectTrend = (trend: MarketTrendDto) => {
    setSelectedTrendId(trend.id);
    setGoalText(trend.suggestedGoal);
    setTargetMargin(String(trend.targetMarginPct));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (goalText.trim().length < 3) {
      pushToast({
        variant: 'warning',
        title: 'Tuliskan ide produk dulu',
        description: 'Atau pilih salah satu kartu tren F&B di atas.',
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

  const updateConceptField = (
    id: string,
    patch: Partial<Pick<RndProductConceptDto, 'name' | 'base_price_rp'>>
  ) => {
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

  return (
    <div className="space-y-6">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#043FA5]">
            R&amp;D Produk &amp; Tren Pasar
          </h1>
          <p className="mt-1 text-xs font-medium text-slate-500">
            Pantau tren F&amp;B yang sedang naik, rancang konsep produk baru lengkap resep (BOM) &amp; hitung margin otomatis, lalu terapkan ke katalog toko.
          </p>
        </div>
        <Link
          to="/catalog"
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#043FA5] transition hover:bg-[#E9F1FD]"
        >
          <span>Lihat Katalog &amp; Stok</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </header>

      {/* Section 1: Market Trends */}
      <Reveal>
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#043FA5]">
              <TrendingUp className="h-4 w-4" />
              <span>Tren Produk F&amp;B Terkini</span>
            </h2>
            <span className="text-[11px] text-slate-500">
              Klik salah satu tren untuk langsung meriset resepnya
            </span>
          </div>

          {trendsQuery.isLoading ? (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-44 rounded-2xl" />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {trends.map((trend) => {
                const selected = selectedTrendId === trend.id;
                const m = MOMENTUM_META[trend.momentum];
                return (
                  <button
                    key={trend.id}
                    type="button"
                    onClick={() => handleSelectTrend(trend)}
                    className={cn(
                      'card-lift flex flex-col justify-between rounded-2xl border p-4 text-left transition',
                      selected
                        ? 'border-[#043FA5] bg-[#E9F1FD]/60 ring-2 ring-[#043FA5]/15'
                        : 'border-slate-200 bg-white hover:border-[#9EC1EB]'
                    )}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-[#043FA5]">{trend.title}</p>
                        <span
                          className={cn(
                            'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold',
                            m.badgeClass
                          )}
                        >
                          {m.label}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                        {trend.summary}
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-1">
                        {trend.keyIngredients.map((ing) => (
                          <span
                            key={ing}
                            className="rounded-md bg-[#F4F7FC] px-2 py-0.5 text-[10px] font-medium text-slate-600"
                          >
                            {ing}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px]">
                      <span className="font-semibold tabular-nums text-slate-700">
                        {trend.priceBandRp}
                      </span>
                      <span className="font-bold tabular-nums text-[#043FA5]">
                        Target CM {trend.targetMarginPct}%
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </Reveal>

      {/* Section 2: R&D Brief Form */}
      <Reveal delay={50}>
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#043FA5]">
                <FlaskConical className="h-4 w-4" />
                <span>Brief Agen R&amp;D Produk Baru</span>
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Agen akan menyesuaikan resep dengan stok bahan Anda (jika ada), menghitung HPP &amp; margin secara deterministik, dan menyiapkan draf siap terapkan.
              </p>
            </div>
          </div>

          <form onSubmit={handleSubmit} className="mt-4 space-y-3">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <label className="text-[11px] font-semibold text-slate-600">
                  Produk seperti apa yang ingin Anda kembangkan?
                </label>
                <input
                  type="text"
                  value={goalText}
                  onChange={(e) => setGoalText(e.target.value)}
                  placeholder='Contoh: "Minuman kopi kekinian modal di bawah Rp10.000 target mahasiswa"'
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#043FA5] focus:outline-none"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="text-[11px] font-semibold text-slate-600">
                  Target Harga (Rp)
                </label>
                <input
                  type="number"
                  min={2000}
                  step={500}
                  value={targetPrice}
                  onChange={(e) => setTargetPrice(e.target.value)}
                  placeholder="Otomatis"
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-sm tabular-nums focus:border-[#043FA5] focus:outline-none"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="text-[11px] font-semibold text-slate-600">
                  Target Margin (%)
                </label>
                <input
                  type="number"
                  min={25}
                  max={85}
                  value={targetMargin}
                  onChange={(e) => setTargetMargin(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-sm tabular-nums focus:border-[#043FA5] focus:outline-none"
                />
              </div>
              <div className="flex items-end lg:col-span-2">
                <button
                  type="submit"
                  disabled={ideateMutation.isPending}
                  className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#043FA5] px-4 text-xs font-bold text-white transition hover:bg-[#033285] disabled:opacity-60"
                >
                  {ideateMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>Riset Produk</span>
                </button>
              </div>
            </div>
          </form>
        </section>
      </Reveal>

      {/* Section 3: R&D Results & 1-Click Apply */}
      {result && editedConcepts.length > 0 && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-[#043FA5]">
                3 Konsep Produk Siap Uji ({result.store_name})
              </h2>
              <p className="text-xs text-slate-500">
                Ubah nama atau harga jual bila perlu, lalu klik Terapkan ke Katalog untuk langsung membuat bahan &amp; resepnya.
              </p>
            </div>
            <span className="rounded-full border border-[#9EC1EB] bg-[#E9F1FD] px-3 py-1 text-[11px] font-semibold text-[#043FA5]">
              {result.used_ai ? 'Gemini R&D + Kalkulasi Deterministik' : 'Mode R&D Deterministik'}
            </span>
          </div>

          {result.overstock_opportunity && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-900">
              {result.overstock_opportunity}
            </div>
          )}

          <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
            {editedConcepts.map((concept) => {
              const isApplied = Boolean(appliedIds[concept.id]);
              const isApplying = applyingId === concept.id && applyMutation.isPending;
              const catMeta = CATEGORY_META[concept.category];

              return (
                <article
                  key={concept.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          'rounded-full border px-2.5 py-0.5 text-[10px] font-bold',
                          catMeta.badgeClass
                        )}
                      >
                        {catMeta.label}
                      </span>
                      <span className="text-[11px] font-semibold text-[#043FA5]">
                        {concept.trendTag}
                      </span>
                    </div>

                    <div>
                      <label className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                        Nama Produk (dapat diubah)
                      </label>
                      <input
                        type="text"
                        value={concept.name}
                        disabled={isApplied}
                        onChange={(e) =>
                          updateConceptField(concept.id, { name: e.target.value })
                        }
                        className="mt-0.5 w-full rounded-lg border border-slate-200 bg-[#F4F7FC] px-2.5 py-1.5 text-sm font-bold text-[#043FA5] focus:border-[#043FA5] focus:outline-none disabled:opacity-65"
                      />
                    </div>

                    <p className="text-xs leading-relaxed text-slate-600">{concept.pitch}</p>

                    {/* Economics Grid */}
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200 bg-[#F4F7FC] p-3 text-center">
                      <div>
                        <p className="text-[10px] font-medium text-slate-500">Harga Jual</p>
                        <input
                          type="number"
                          min={2000}
                          step={500}
                          disabled={isApplied}
                          value={concept.base_price_rp}
                          onChange={(e) =>
                            updateConceptField(concept.id, {
                              base_price_rp: Math.max(1000, Number(e.target.value) || 0),
                            })
                          }
                          className="mt-0.5 w-full rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-center text-xs font-extrabold tabular-nums text-[#043FA5]"
                        />
                      </div>
                      <div>
                        <p className="text-[10px] font-medium text-slate-500">HPP / Porsi</p>
                        <p className="mt-1 text-xs font-bold tabular-nums text-slate-800">
                          {formatRp(concept.hpp_rp)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-medium text-slate-500">Margin (CM)</p>
                        <p
                          className={cn(
                            'mt-1 text-xs font-extrabold tabular-nums',
                            concept.cm_pct >= 50 ? 'text-emerald-700' : 'text-amber-700'
                          )}
                        >
                          {formatPct(concept.cm_pct)}
                        </p>
                      </div>
                    </div>

                    {/* Recipe BOM Breakdown */}
                    <div>
                      <p className="mb-1.5 text-[11px] font-bold text-slate-700">
                        Komposisi Resep ({concept.ingredients.length} bahan)
                      </p>
                      <ul className="space-y-1.5">
                        {concept.ingredients.map((ing) => (
                          <li
                            key={`${concept.id}-${ing.name}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-800">{ing.name}</span>
                              <span
                                className={cn(
                                  'ml-1.5 rounded px-1.5 py-0.5 text-[9.5px] font-semibold',
                                  ing.is_existing
                                    ? 'bg-[#E9F1FD] text-[#043FA5]'
                                    : 'bg-amber-50 text-amber-800'
                                )}
                              >
                                {ing.is_existing ? 'Stok Toko' : 'Bahan Baru'}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-[11px] text-slate-600">
                              {ing.qty_per_serving} {ing.unit}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100">
                    {isApplied ? (
                      <div className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-bold text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Sudah Masuk Katalog</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isApplying || applyMutation.isPending}
                        onClick={() => applyMutation.mutate(concept)}
                        className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#043FA5] px-4 text-xs font-bold text-white transition hover:bg-[#033285] disabled:opacity-60"
                      >
                        {isApplying ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Plus className="h-4 w-4" />
                        )}
                        <span>Terapkan ke Katalog Toko</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
