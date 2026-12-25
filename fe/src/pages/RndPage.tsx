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
    label: 'Fast Rising',
    badgeClass: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  STABIL_TINGGI: {
    label: 'High Demand',
    badgeClass: 'border-[#DFD3C8] bg-[#F2ECE7] text-[#7C5649]',
  },
  EMERGING: {
    label: 'Emerging Trend',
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
        title: 'Unable to run R&D ideation',
        description: err instanceof ApiError ? err.message : 'Please try again shortly.',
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
        title: `${res.menu.name} added to catalog`,
        description:
          res.created_ingredients.length > 0
            ? `${res.created_ingredients.length} new ingredients created with starter batches.`
            : 'All recipe ingredients linked to your existing catalog stock.',
      });
    },
    onError: (err) => {
      setApplyingId(null);
      pushToast({
        variant: 'error',
        title: 'Unable to publish product',
        description: err instanceof ApiError ? err.message : 'Check product name and price.',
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
        title: 'Enter a product brief first',
        description: 'Or click one of the trending F&B concept cards above.',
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
      {/* Clean Header */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-900">
            R&amp;D Lab
          </h1>
          <p className="mt-0.5 text-[12.5px] text-slate-500">
            Research F&amp;B trends, generate BOM recipes with deterministic HPP, and publish directly to catalog.
          </p>
        </div>
        <Link
          to="/catalog"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4DFD3] bg-white px-3.5 text-[12.5px] font-medium text-[#2B211C] transition hover:border-[#7C5649] hover:text-[#7C5649]"
        >
          <span>Kembali ke Katalog &amp; Stok</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </header>

      {/* Action-First: R&D Brief Form at top */}
      <section className="rounded-xl border border-slate-200/80 bg-white p-5">
        <h2 className="text-[14px] font-semibold text-slate-900">
          Product R&amp;D Brief
        </h2>
        <p className="mt-0.5 text-[12px] text-slate-500">
          Describe a menu goal or click any market trend below to pre-fill.
        </p>

        <form onSubmit={handleSubmit} className="mt-3.5">
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="lg:col-span-6">
              <label htmlFor="rnd-goal-text" className="text-[11.5px] font-medium text-slate-600">
                Concept goal
              </label>
              <input
                id="rnd-goal-text"
                name="goalText"
                type="text"
                value={goalText}
                onChange={(e) => setGoalText(e.target.value)}
                placeholder='e.g. "Iced oat coffee under Rp 10,000 HPP for students"'
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-[#FAF8F1] px-3 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-[#7C5649] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="rnd-target-price" className="text-[11.5px] font-medium text-slate-600">
                Target Price (Rp)
              </label>
              <input
                id="rnd-target-price"
                name="targetPrice"
                type="number"
                min={2000}
                step={500}
                value={targetPrice}
                onChange={(e) => setTargetPrice(e.target.value)}
                placeholder="Auto"
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-[#FAF8F1] px-3 text-[13px] tabular-nums text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="lg:col-span-2">
              <label htmlFor="rnd-target-margin" className="text-[11.5px] font-medium text-slate-600">
                Target Margin (%)
              </label>
              <input
                id="rnd-target-margin"
                name="targetMargin"
                type="number"
                min={25}
                max={85}
                value={targetMargin}
                onChange={(e) => setTargetMargin(e.target.value)}
                className="mt-1 h-10 w-full rounded-lg border border-slate-200 bg-[#FAF8F1] px-3 text-[13px] tabular-nums text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
              />
            </div>
            <div className="flex items-end lg:col-span-2">
              <button
                type="submit"
                disabled={ideateMutation.isPending}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-lg bg-[#7C5649] px-4 text-[13px] font-medium text-white transition hover:bg-[#634237] disabled:opacity-60"
              >
                {ideateMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5" />
                )}
                <span>Generate</span>
              </button>
            </div>
          </div>
        </form>
      </section>

      {/* Clean Market Trends Grid (no ingredient pill spam) */}
      <section className="rounded-xl border border-slate-200/80 bg-white">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
          <h2 className="text-[14px] font-semibold text-slate-900">
            Market Trends
          </h2>
          <span className="text-[11.5px] text-slate-500">
            Select a trend to pre-fill the brief above
          </span>
        </div>

        {trendsQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-36 rounded-xl" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 divide-y divide-slate-100 md:grid-cols-2 md:divide-x xl:grid-cols-3">
            {trends.map((trend) => {
              const selected = selectedTrendId === trend.id;
              const m = MOMENTUM_META[trend.momentum];
              return (
                <button
                  key={trend.id}
                  type="button"
                  onClick={() => handleSelectTrend(trend)}
                  className={cn(
                    'flex flex-col justify-between p-5 text-left transition',
                    selected
                      ? 'bg-[#F2ECE7]/70 ring-1 ring-inset ring-[#7C5649]/40'
                      : 'hover:bg-[#FAF8F1]'
                  )}
                >
                  <div>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[13.5px] font-semibold text-slate-900">
                        {trend.title}
                      </p>
                      <span
                        className={cn(
                          'shrink-0 text-[10.5px] font-medium',
                          trend.momentum === 'NAIK_PESAT'
                            ? 'text-emerald-700'
                            : trend.momentum === 'STABIL_TINGGI'
                              ? 'text-[#7C5649]'
                              : 'text-amber-700'
                        )}
                      >
                        {m.label}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[12px] leading-relaxed text-slate-500">
                      {trend.summary}
                    </p>
                    <p className="mt-2.5 text-[11px] text-slate-400">
                      {trend.keyIngredients.join(' · ')}
                    </p>
                  </div>

                  <div className="mt-3.5 flex items-center justify-between pt-2 text-[11.5px] tabular-nums">
                    <span className="text-slate-600">{trend.priceBandRp}</span>
                    <span className="font-semibold text-[#7C5649]">
                      Target CM {trend.targetMarginPct}%
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: R&D Results & 1-Click Apply */}
      {result && editedConcepts.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="text-[16px] font-semibold text-slate-900">
              3 Ready-to-Test Concepts ({result.store_name})
            </h2>
            <p className="text-xs text-slate-500">
              Adjust names or selling prices if needed, then click Apply to Catalog to create ingredients and recipes automatically.
            </p>
          </div>

          {result.overstock_opportunity && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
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
                  className="flex flex-col justify-between rounded-[16px] border border-slate-200/80 bg-white p-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          'rounded-md border px-2 py-0.5 text-[10px] font-medium',
                          catMeta.badgeClass
                        )}
                      >
                        {catMeta.label}
                      </span>
                      <span className="text-[11px] font-medium text-[#7C5649]">
                        {concept.trendTag}
                      </span>
                    </div>

                    <div>
                      <label className="text-[10.5px] font-medium uppercase tracking-wide text-slate-400">
                        Product Name (editable)
                      </label>
                      <input
                        type="text"
                        value={concept.name}
                        disabled={isApplied}
                        onChange={(e) =>
                          updateConceptField(concept.id, { name: e.target.value })
                        }
                        className="mt-1 h-9 w-full rounded-lg border border-slate-200 bg-[#FAF8F1] px-2.5 text-sm font-semibold text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none disabled:opacity-65"
                      />
                    </div>

                    <p className="text-xs leading-relaxed text-slate-600">{concept.pitch}</p>

                    {/* Economics Grid */}
                    <div className="grid grid-cols-3 gap-2 rounded-xl border border-slate-200/80 bg-[#FAF8F1] p-3 text-center">
                      <div>
                        <p className="text-[10px] font-medium text-slate-500">Price</p>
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
                          className="mt-0.5 w-full rounded-md border border-slate-200 bg-white px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums text-[#7C5649]"
                        />
                      </div>
                      <div>
                        <p className="text-[10px] font-medium text-slate-500">HPP / Serving</p>
                        <p className="mt-1 text-xs font-semibold tabular-nums text-slate-800">
                          {formatRp(concept.hpp_rp)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] font-medium text-slate-500">Margin (CM)</p>
                        <p
                          className={cn(
                            'mt-1 text-xs font-semibold tabular-nums',
                            concept.cm_pct >= 50 ? 'text-emerald-700' : 'text-amber-700'
                          )}
                        >
                          {formatPct(concept.cm_pct)}
                        </p>
                      </div>
                    </div>

                    {/* Recipe BOM Breakdown */}
                    <div>
                      <p className="mb-1.5 text-[11px] font-semibold text-slate-700">
                        Recipe BOM ({concept.ingredients.length} ingredients)
                      </p>
                      <ul className="space-y-1.5">
                        {concept.ingredients.map((ing) => (
                          <li
                            key={`${concept.id}-${ing.name}`}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-100 bg-[#FAF8F1] px-2.5 py-1.5 text-[11px]"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-slate-800">{ing.name}</span>
                              <span
                                className={cn(
                                  'ml-1.5 rounded px-1.5 py-0.5 text-[9.5px] font-medium',
                                  ing.is_existing
                                    ? 'bg-[#F2ECE7] text-[#7C5649]'
                                    : 'bg-amber-50 text-amber-800'
                                )}
                              >
                                {ing.is_existing ? 'In Stock' : 'New Item'}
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

                  <div className="mt-4 border-t border-slate-100 pt-3">
                    {isApplied ? (
                      <div className="flex h-10 items-center justify-center gap-1.5 rounded-[10px] border border-emerald-200 bg-emerald-50 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" />
                        <span>Published to Catalog</span>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={isApplying || applyMutation.isPending}
                        onClick={() => applyMutation.mutate(concept)}
                        className="flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] bg-[#7C5649] px-4 text-xs font-medium text-white transition hover:bg-[#634237] disabled:opacity-60"
                      >
                        {isApplying ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Plus className="h-4 w-4" />
                        )}
                        <span>Apply to Store Catalog</span>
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
