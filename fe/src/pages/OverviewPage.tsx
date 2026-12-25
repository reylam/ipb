import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  Sliders,
} from 'lucide-react';
import {
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import {
  formatPct,
  formatQty,
  formatRp,
  formatWibClock,
  QUADRANT_META,
  type MenuQuadrant,
} from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { api, ApiError, type MenuMatrixItemDto } from '@/services/api';

const QUADRANTS: MenuQuadrant[] = ['STAR', 'PLOWHORSE', 'PUZZLE', 'DOG'];

function MatrixTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload?: MenuMatrixItemDto }[];
}) {
  if (!active || !payload?.length) return null;
  const item = payload[0]?.payload;
  if (!item) return null;
  const meta = QUADRANT_META[item.quadrant];

  return (
    <div className="min-w-[190px] rounded-xl border border-slate-200 bg-white p-3 shadow-md">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-slate-900">{item.name}</p>
        <span
          className={cn(
            'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium',
            meta.bgClass,
            meta.textClass
          )}
        >
          {meta.label}
        </span>
      </div>
      {item.isTrafficDriver && (
        <p className="mt-1 text-[10.5px] font-medium text-amber-700">
          Traffic Driver ({formatPct(Math.round(item.newCustBasketShare * 1000) / 10)})
        </p>
      )}
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] tabular-nums">
        <span className="text-[#6B5E56]">Porsi menu</span>
        <span className="text-right font-medium text-[#2B211C]">{formatPct(item.mixPct)}</span>
        <span className="text-[#6B5E56]">Margin / porsi</span>
        <span className="text-right font-medium text-[#2B211C]">{formatRp(item.cmRp)}</span>
        <span className="text-[#6B5E56]">Persen margin</span>
        <span className={cn('text-right font-medium', item.cmPct < 15 ? 'text-red-600' : 'text-emerald-600')}>
          {formatPct(item.cmPct)}
        </span>
      </div>
    </div>
  );
}

export default function OverviewPage() {
  const { store } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [clockText, setClockText] = useState(() => formatWibClock());
  const [promptText, setPromptText] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [mobileQuadrant, setMobileQuadrant] = useState<MenuQuadrant>('PLOWHORSE');
  const [showAllAnomalies, setShowAllAnomalies] = useState(false);
  const [showAllRadar, setShowAllRadar] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatWibClock()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const overviewQuery = useQuery({
    queryKey: ['overview', store?.id],
    queryFn: api.getOverview,
    staleTime: 60_000,
  });

  const trendsQuery = useQuery({
    queryKey: ['rnd-trends', store?.id],
    queryFn: api.getRndTrends,
    staleTime: 5 * 60_000,
    enabled: overviewQuery.data?.kpis.active_menu_count === 0,
  });

  const runMutation = useMutation({
    mutationFn: (params: {
      trigger_type: 'FREE_TEXT' | 'WATCHDOG' | 'FULL_STORE_AUDIT';
      trigger_text: string;
    }) => api.createAgentRun(params),
    onSuccess: async (res) => {
      setInputError(null);
      setPromptText('');
      await queryClient.invalidateQueries({ queryKey: ['overview'] });
      await queryClient.invalidateQueries({ queryKey: ['agent-runs'] });
      navigate(`/agent/${res.run_id}`);
    },
    onError: (err) => {
      const msg =
        err instanceof ApiError ? err.message : 'Tidak dapat menjalankan investigasi AI.';
      setInputError(msg);
      pushToast({ variant: 'error', title: 'Permintaan gagal', description: msg });
    },
  });

  const resetMutation = useMutation({
    mutationFn: () => api.loadPreset('baseline_reset'),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['overview'] }),
        queryClient.invalidateQueries({ queryKey: ['catalog'] }),
        queryClient.invalidateQueries({ queryKey: ['agent-runs'] }),
        queryClient.invalidateQueries({ queryKey: ['agent-run'] }),
        queryClient.invalidateQueries({ queryKey: ['operations-live'] }),
        queryClient.invalidateQueries({ queryKey: ['evaluations'] }),
      ]);
      pushToast({
        variant: 'success',
        title: 'Data contoh diatur ulang',
        description: 'Stok bahan, menu, dan status awal telah kembali bersih.',
      });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Gagal mengatur ulang data contoh',
        description: err instanceof ApiError ? err.message : 'Silakan coba lagi.',
      });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = promptText.trim();
    if (!trimmed) {
      setInputError('Tuliskan pertanyaan atau perintah operasional terlebih dahulu.');
      return;
    }
    runMutation.mutate({ trigger_type: 'FREE_TEXT', trigger_text: trimmed });
  };

  const data = overviewQuery.data;

  const sortedRadar = useMemo(() => {
    const list = data?.inventory_radar ?? [];
    const rank = (status: string) =>
      status === 'KRITIS' ? 0 : status === 'EXPIRED_BLOCKED' ? 1 : 2;
    return [...list].sort((a, b) => rank(a.status) - rank(b.status));
  }, [data?.inventory_radar]);

  const atRiskWasteRp = useMemo(() => {
    const radar = data?.inventory_radar ?? [];
    return radar.reduce((sum, ing) => {
      if (ing.status !== 'KRITIS') return sum;
      const expectedUsed = ing.avgDailyUsage * Math.max(0, ing.dteDays);
      const surplus = Math.max(0, ing.usableQty - expectedUsed);
      return sum + Math.round(surplus * ing.currentUnitCostRp);
    }, 0);
  }, [data?.inventory_radar]);

  const visibleRadar = showAllRadar ? sortedRadar : sortedRadar.slice(0, 5);

  const mobileItems = useMemo(
    () => (data?.menu_matrix.items ?? []).filter((item) => item.quadrant === mobileQuadrant),
    [data?.menu_matrix.items, mobileQuadrant]
  );

  return (
    <div className="space-y-6">
      {/* Single Clean Page Header */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#2B211C]">
            Ringkasan
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#6B5E56]">
            {data?.store?.name ?? store?.name ?? 'Toko'} · {clockText}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/operations?tab=whatif"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#DFD3C8] bg-[#F2ECE7] px-3 text-[12.5px] font-medium text-[#7C5649] transition hover:bg-[#7C5649] hover:text-white"
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>Simulasi Harga (What-If)</span>
          </Link>
          <button
            type="button"
            disabled={resetMutation.isPending}
            onClick={() => resetMutation.mutate()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4DFD3] bg-white px-3 text-[12.5px] font-medium text-[#6B5E56] transition hover:border-[#7C5649] hover:text-[#7C5649] disabled:opacity-50"
          >
            <RotateCcw className={cn('h-3.5 w-3.5', resetMutation.isPending && 'animate-spin')} />
            <span>Atur ulang data contoh</span>
          </button>
          {data?.pending_approval_run_id && (
            <button
              type="button"
              onClick={() => navigate(`/agent/${data.pending_approval_run_id}`)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7C5649] px-3.5 text-[12.5px] font-medium text-white transition hover:bg-[#634237]"
            >
              <span>Tinjau Persetujuan</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            disabled={runMutation.isPending}
            onClick={() =>
              runMutation.mutate({
                trigger_type: 'FULL_STORE_AUDIT',
                trigger_text:
                  'Run full store audit: inspect all critical stock, menu margin leaks, and restock PO needs.',
              })
            }
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4DFD3] bg-white px-3 text-[12.5px] font-medium text-[#2B211C] transition hover:border-[#7C5649] hover:text-[#7C5649] disabled:opacity-50"
          >
            <span>Audit Menyeluruh</span>
          </button>
          <button
            type="button"
            onClick={() => void overviewQuery.refetch()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#E4DFD3] bg-white text-[#6B5E56] transition hover:text-[#2B211C]"
            aria-label="Muat ulang ringkasan"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', overviewQuery.isFetching && 'animate-spin')} />
          </button>
        </div>
      </header>

      {overviewQuery.isLoading ? (
        <div className="space-y-5">
          <Skeleton className="h-24 w-full rounded-xl" />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <Skeleton className="h-80 rounded-xl lg:col-span-5" />
            <Skeleton className="h-80 rounded-xl lg:col-span-7" />
          </div>
        </div>
      ) : overviewQuery.isError || !data ? (
        <div className="rounded-xl border border-rose-200 bg-white p-8 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-rose-500" />
          <h2 className="mt-2.5 text-sm font-semibold text-slate-900">Unable to load dashboard</h2>
          <button
            type="button"
            onClick={() => void overviewQuery.refetch()}
            className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-[#7C5649] px-4 text-xs font-medium text-white hover:bg-[#634237]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <>
          {/* Business KPI Row */}
          <section className="grid grid-cols-2 divide-y divide-[#ECE8D8] rounded-xl border border-[#E4DFD3] bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-5 py-4">
              <p className="text-[12px] text-[#6B5E56]">Menu Aktif</p>
              <p className="mt-1.5 text-[24px] font-semibold tracking-tight text-[#2B211C] tabular-nums">
                {data.kpis.active_menu_count}
              </p>
              <p className="mt-1 text-[11.5px] text-[#8A7D74]">
                {data.kpis.total_orders_60d.toLocaleString('id-ID')} pesanan (60 hari)
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[12px] text-[#6B5E56]">Bahan Kritis</p>
              <p
                className={cn(
                  'mt-1.5 text-[24px] font-semibold tracking-tight tabular-nums',
                  data.kpis.critical_inventory_count > 0 ? 'text-red-600' : 'text-[#2B211C]'
                )}
              >
                {data.kpis.critical_inventory_count}
              </p>
              <p className="mt-1 text-[11.5px] text-[#8A7D74]">Segera kedaluwarsa</p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[12px] text-[#6B5E56]">Peringatan Aktif</p>
              <p
                className={cn(
                  'mt-1.5 text-[24px] font-semibold tracking-tight tabular-nums',
                  data.kpis.anomaly_count > 0 ? 'text-amber-600' : 'text-[#2B211C]'
                )}
              >
                {data.kpis.anomaly_count}
              </p>
              <p className="mt-1 text-[11.5px] text-[#8A7D74]">Perlu dicek hari ini</p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[12px] text-[#6B5E56]">Nilai Stok Berisiko Waste</p>
              <p className="mt-1.5 text-[22px] font-semibold tracking-tight text-[#7C5649] tabular-nums">
                {formatRp(atRiskWasteRp)}
              </p>
              <p className="mt-1 text-[11.5px] text-[#8A7D74]">
                Estimasi surplus bahan kritis
              </p>
            </div>
          </section>

          {data.kpis.active_menu_count === 0 && data.inventory_radar.length === 0 ? (
            <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-6">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[#7C5649]">
                    R&amp;D Lab
                  </p>
                  <h2 className="mt-2 text-base font-semibold text-slate-900">
                    Design your first high-margin menu
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
                    Explore market trends matched to your business format, generate full recipe BOMs with deterministic HPP, and publish directly to your catalog.
                  </p>
                </div>
                <Link
                  to="/rnd"
                  className="mt-5 inline-flex h-9 w-fit items-center gap-1.5 rounded-lg bg-[#7C5649] px-4 text-xs font-medium text-white transition hover:bg-[#634237]"
                >
                  <span>Open R&amp;D Lab</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-6">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
                    Catalog &amp; Spreadsheets
                  </p>
                  <h2 className="mt-2 text-base font-semibold text-slate-900">
                    Import existing ingredients and recipes
                  </h2>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-slate-500">
                    Upload an Excel (.xlsx) file, paste a public Google Sheets URL, or log perishable batches manually to activate FEFO tracking.
                  </p>
                </div>
                <Link
                  to="/catalog"
                  className="mt-5 inline-flex h-9 w-fit items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-800 transition hover:border-[#7C5649] hover:text-[#7C5649]"
                >
                  <span>Go to Catalog</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </section>
          ) : (
            <>
              {/* Compact Command Bar + Priority Watchdog Alerts */}
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                {/* Command Input */}
                <section className="rounded-xl border border-[#E4DFD3] bg-white p-5 lg:col-span-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[14px] font-semibold text-[#2B211C]">
                      Tanya AI
                    </h2>
                    {data.feedback_memory_count > 0 && (
                      <span className="text-[11px] text-[#7C5649]">
                        {data.feedback_memory_count} catatan pemilik tersimpan
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[12px] text-[#6B5E56]">
                    Uji kenaikan harga bahan, cek risiko stok, atau siapkan promo bundling. Hasil langsung dibuka di <i>Strategi AI</i>.
                  </p>

                  <form onSubmit={handleSubmit} className="mt-3.5 flex gap-2">
                    <label htmlFor="dashboard-agent-prompt" className="sr-only">
                      Perintah operasional untuk Strategi AI
                    </label>
                    <input
                      id="dashboard-agent-prompt"
                      name="agentPrompt"
                      type="text"
                      value={promptText}
                      onChange={(e) => {
                        setPromptText(e.target.value);
                        if (inputError) setInputError(null);
                      }}
                      placeholder='Contoh: "Harga susu naik 20%, cari bundling aman"'
                      className="h-9 min-w-0 flex-1 rounded-lg border border-[#E4DFD3] bg-[#FAF8F1] px-3 text-[13px] text-[#2B211C] placeholder:text-[#8A7D74] focus:border-[#7C5649] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={runMutation.isPending}
                      className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#7C5649] px-3.5 text-[12.5px] font-medium text-white transition hover:bg-[#634237] disabled:opacity-60"
                    >
                      {runMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      <span>Jalankan</span>
                    </button>
                  </form>
                  {inputError && (
                    <p className="mt-1.5 text-xs text-red-600">{inputError}</p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px]">
                    {[
                      { label: 'Bundling stok hampir basi', prompt: 'Recommend smart bundles for expiring stock' },
                      { label: 'Susu naik 20%', prompt: 'Fresh milk cost rose 20%, protect margin' },
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        disabled={runMutation.isPending}
                        onClick={() =>
                          runMutation.mutate({
                            trigger_type: 'FREE_TEXT',
                            trigger_text: item.prompt,
                          })
                        }
                        className="text-[#7C5649] underline-offset-2 hover:underline disabled:opacity-50"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </section>

                {/* Priority Focus Watchdog */}
                <section className="rounded-xl border border-[#DFD3C8] border-l-4 border-l-[#7C5649] bg-white p-5 lg:col-span-7">
                  <div className="flex items-center justify-between gap-2 pb-3">
                    <h2 className="text-[14px] font-semibold text-[#2B211C]">
                      Perlu Keputusan Hari Ini
                      <span className="ml-1.5 font-normal text-[#8A7D74]">
                        ({data.anomalies.length})
                      </span>
                    </h2>
                    {data.anomalies.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setShowAllAnomalies((v) => !v)}
                        className="text-[12px] font-medium text-[#7C5649] hover:underline"
                      >
                        {showAllAnomalies ? 'Tampilkan lebih sedikit' : `Lihat semua (${data.anomalies.length})`}
                      </button>
                    )}
                  </div>

                  {data.anomalies.length === 0 ? (
                    <p className="py-4 text-[12.5px] text-[#6B5E56]">
                      Tidak ada peringatan stok kritis atau kebocoran margin saat ini.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#ECE8D8]">
                      {(showAllAnomalies ? data.anomalies : data.anomalies.slice(0, 2)).map(
                        (anomaly) => (
                          <div
                            key={`${anomaly.code}-${anomaly.title}`}
                            className="flex flex-col justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0">
                              <p className="text-[13px] font-semibold text-[#2B211C]">
                                {anomaly.title}
                              </p>
                              <p className="mt-0.5 text-[12px] text-[#6B5E56]">
                                {anomaly.summary}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={runMutation.isPending}
                              onClick={() =>
                                runMutation.mutate({
                                  trigger_type: 'WATCHDOG',
                                  trigger_text: anomaly.suggestedTriggerText,
                                })
                              }
                              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-[#7C5649] px-3.5 text-[12px] font-medium text-white transition hover:bg-[#634237] disabled:opacity-50"
                            >
                              <span>Investigasi Sekarang</span>
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </section>
              </div>

              {/* 2-Column Core Analytics: Stock Radar + 4-Quadrant Menu Matrix */}
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                <section className="rounded-xl border border-[#E4DFD3] bg-white p-5 lg:col-span-5">
                  <div className="flex items-baseline justify-between gap-2 border-b border-[#ECE8D8] pb-3">
                    <h2 className="text-[14px] font-semibold text-[#2B211C]">
                      Radar Stok ({showAllRadar ? 'Semua' : `${Math.min(5, sortedRadar.length)} Teratas`})
                    </h2>
                    {sortedRadar.length > 5 ? (
                      <button
                        type="button"
                        onClick={() => setShowAllRadar((v) => !v)}
                        className="text-[11.5px] font-medium text-[#7C5649] hover:underline"
                      >
                        {showAllRadar ? 'Ringkas' : `Lihat semua (${sortedRadar.length})`}
                      </button>
                    ) : (
                      <span className="text-[11.5px] text-[#6B5E56]">
                        {sortedRadar.length} dipantau · {data.kpis.critical_inventory_count} kritis
                      </span>
                    )}
                  </div>

                  <div className="divide-y divide-[#ECE8D8]">
                    {visibleRadar.map((ing) => {
                      const ratio =
                        ing.dteDays > 0
                          ? Math.min(100, Math.round((ing.doiDays / ing.dteDays) * 100))
                          : ing.status === 'AMAN'
                            ? 24
                            : 100;
                      const isCritical = ing.status === 'KRITIS';
                      const isBlocked = ing.status === 'EXPIRED_BLOCKED';

                      return (
                        <div key={ing.code} className="py-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-[13px] font-semibold text-[#2B211C]">
                                {ing.name}
                              </p>
                              <p className="text-[11.5px] tabular-nums text-[#6B5E56]">
                                {formatQty(ing.usableQty, ing.unit)} · pakai {formatQty(ing.avgDailyUsage, ing.unit)}/hari
                              </p>
                            </div>
                            <span
                              className={cn(
                                'shrink-0 text-[11px] font-semibold',
                                isCritical
                                  ? 'text-red-600'
                                  : isBlocked
                                    ? 'text-[#6B5E56]'
                                    : 'text-emerald-600'
                              )}
                            >
                              {isCritical ? 'Kritis' : isBlocked ? 'Kedaluwarsa' : 'Aman'}
                            </span>
                          </div>

                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-[#ECE8D8]">
                            <div
                              className={cn(
                                'h-full rounded-full',
                                isCritical
                                  ? 'bg-red-600'
                                  : isBlocked
                                    ? 'bg-[#8A7D74]'
                                    : 'bg-emerald-600'
                              )}
                              style={{ width: `${Math.max(6, ratio)}%` }}
                            />
                          </div>

                          <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-[#6B5E56]">
                            <span>
                              {ing.dteDays > 0
                                ? `Stok cukup ${ing.doiDays.toLocaleString('id-ID')} hari, basi dalam ${ing.dteDays} hari`
                                : ing.status === 'AMAN'
                                  ? `Stok cukup ${ing.doiDays.toLocaleString('id-ID')} hari · batch aman`
                                  : 'Melewati batas aman konsumsi'}
                            </span>
                            {ing.expiredBlockedCount > 0 && (
                              <span className="text-[10.5px] text-red-600">
                                {ing.expiredBlockedCount} diblokir
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-xl border border-[#E4DFD3] bg-white p-5 lg:col-span-7">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#ECE8D8] pb-3">
                    <div>
                      <h2 className="text-[14px] font-semibold text-[#2B211C]">
                        Matriks 4 Kuadran Menu
                      </h2>
                      <p className="mt-0.5 text-[11.5px] tabular-nums text-[#6B5E56]">
                        Batas popularitas {formatPct(data.menu_matrix.popThresholdPct)} · Rata-rata margin{' '}
                        {formatRp(data.menu_matrix.weightedAvgCmRp)}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-amber-700">
                      <span className="h-2 w-2 rounded-full border-2 border-amber-600 bg-amber-300" />
                      Menu penarik pelanggan
                    </span>
                  </div>

                  <div className="mt-3 hidden h-[360px] w-full md:block">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 16, right: 18, bottom: 16, left: 6 }}>
                        <CartesianGrid stroke="#E2E8F0" strokeDasharray="3 3" />
                        <XAxis
                          type="number"
                          dataKey="mixPct"
                          name="Menu Mix"
                          unit="%"
                          tick={{ fontSize: 11, fill: '#64748B' }}
                        />
                        <YAxis
                          type="number"
                          dataKey="cmRp"
                          name="CM"
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          tickFormatter={(v: number) => `${Math.round(v / 1000)}k`}
                        />
                        <ZAxis range={[85, 85]} />
                        <ReferenceLine
                          x={data.menu_matrix.popThresholdPct}
                          stroke="#94A3B8"
                          strokeDasharray="4 4"
                        />
                        <ReferenceLine
                          y={data.menu_matrix.weightedAvgCmRp}
                          stroke="#94A3B8"
                          strokeDasharray="4 4"
                        />
                        <Tooltip content={<MatrixTooltip />} cursor={{ strokeDasharray: '3 3' }} />
                        <Scatter data={data.menu_matrix.items} isAnimationActive={false}>
                          {data.menu_matrix.items.map((item) => (
                            <Cell
                              key={item.code}
                              fill={QUADRANT_META[item.quadrant].color}
                              stroke={item.isTrafficDriver ? '#B45309' : '#FFFFFF'}
                              strokeWidth={item.isTrafficDriver ? 3 : 1.5}
                            />
                          ))}
                        </Scatter>
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="mt-2 hidden flex-wrap gap-4 border-t border-slate-100 pt-3 text-[11.5px] text-slate-600 md:flex">
                    {QUADRANTS.map((q) => {
                      const meta = QUADRANT_META[q];
                      const count = data.menu_matrix.items.filter((i) => i.quadrant === q).length;
                      return (
                        <span key={q} className="inline-flex items-center gap-1.5 tabular-nums">
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.color }} />
                          <span className="font-medium text-slate-800">{meta.label}</span>
                          <span className="text-slate-400">({count})</span>
                        </span>
                      );
                    })}
                  </div>

                  {/* Mobile Quadrant Tabs */}
                  <div className="mt-3 md:hidden">
                    <div className="no-scrollbar flex gap-2 overflow-x-auto border-b border-slate-200 pb-2">
                      {QUADRANTS.map((q) => {
                        const meta = QUADRANT_META[q];
                        const active = mobileQuadrant === q;
                        const count = data.menu_matrix.items.filter((i) => i.quadrant === q).length;
                        return (
                          <button
                            key={q}
                            type="button"
                            onClick={() => setMobileQuadrant(q)}
                            className={cn(
                              'shrink-0 rounded-md px-2.5 py-1 text-xs font-medium tabular-nums',
                              active
                                ? 'bg-[#7C5649] text-white'
                                : 'text-slate-600 hover:bg-slate-100'
                            )}
                          >
                            {meta.label} ({count})
                          </button>
                        );
                      })}
                    </div>
                    <div className="divide-y divide-slate-100">
                      {mobileItems.map((item) => (
                        <div key={item.code} className="flex items-center justify-between py-2.5">
                          <div className="min-w-0">
                            <p className="truncate text-[13px] font-medium text-slate-900">
                              {item.name}
                            </p>
                            <p className="text-[11px] tabular-nums text-slate-500">
                              Mix {formatPct(item.mixPct)}
                            </p>
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <p className="text-[13px] font-semibold text-slate-900">{formatRp(item.cmRp)}</p>
                            <p className={cn('text-[11px]', item.cmPct < 15 ? 'text-rose-600' : 'text-emerald-700')}>
                              {formatPct(item.cmPct)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              </div>

              {/* Clean Market Opportunities Strip */}
              {(trendsQuery.data?.trends.length ?? 0) > 0 && (
                <section className="rounded-xl border border-slate-200/80 bg-white">
                  <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
                    <h2 className="text-[14px] font-semibold text-slate-900">
                      Market Opportunities
                    </h2>
                    <Link
                      to="/rnd"
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-[#7C5649] hover:underline"
                    >
                      <span>Open R&amp;D Lab</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                  <div className="grid grid-cols-1 divide-y divide-slate-100 md:grid-cols-3 md:divide-x md:divide-y-0">
                    {trendsQuery.data!.trends.slice(0, 3).map((t) => (
                      <Link
                        key={t.id}
                        to="/rnd"
                        className="block p-5 transition hover:bg-[#FAF8F1]"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-[13.5px] font-medium text-slate-900">{t.title}</p>
                          <span className="shrink-0 text-[11.5px] font-semibold tabular-nums text-[#7C5649]">
                            {t.targetMarginPct}% CM
                          </span>
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-[12px] leading-relaxed text-slate-500">
                          {t.summary}
                        </p>
                        <p className="mt-2.5 text-[11.5px] tabular-nums text-slate-400">
                          {t.priceBandRp}
                        </p>
                      </Link>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
