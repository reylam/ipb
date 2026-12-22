import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Cpu,
  Gauge,
  Loader2,
  Package,
  PackageX,
  RefreshCw,
  Send,
  ShieldAlert,
  TrendingDown,
  Utensils,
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
import Reveal from '@/components/ui/Reveal';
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
    <div className="min-w-[190px] rounded-xl border border-[#9EC1EB]/60 bg-white p-3 shadow-lg">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-bold text-slate-900">{item.name}</p>
        <span
          className={cn(
            'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold',
            meta.bgClass,
            meta.textClass,
            meta.borderClass
          )}
        >
          {meta.label}
        </span>
      </div>
      {item.isTrafficDriver && (
        <p className="mt-1 inline-flex rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
          Traffic Driver ({formatPct(Math.round(item.newCustBasketShare * 1000) / 10)})
        </p>
      )}
      <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] tabular-nums">
        <span className="text-slate-500">Menu mix</span>
        <span className="text-right font-semibold text-slate-900">{formatPct(item.mixPct)}</span>
        <span className="text-slate-500">CM / porsi</span>
        <span className="text-right font-semibold text-slate-900">{formatRp(item.cmRp)}</span>
        <span className="text-slate-500">Margin</span>
        <span className={cn('text-right font-semibold', item.cmPct < 15 ? 'text-red-700' : 'text-green-700')}>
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

  useEffect(() => {
    const id = window.setInterval(() => setClockText(formatWibClock()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const overviewQuery = useQuery({
    queryKey: ['overview', store?.id],
    queryFn: api.getOverview,
    staleTime: 10_000,
  });

  const runMutation = useMutation({
    mutationFn: (params: {
      trigger_type: 'FREE_TEXT' | 'WATCHDOG';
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
        err instanceof ApiError ? err.message : 'Gagal menjalankan investigasi agen.';
      setInputError(msg);
      pushToast({ variant: 'error', title: 'Permintaan ditolak', description: msg });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = promptText.trim();
    if (!trimmed) {
      setInputError('Masukkan instruksi operasional atau pertanyaan singkat.');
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

  const mobileItems = useMemo(
    () => (data?.menu_matrix.items ?? []).filter((item) => item.quadrant === mobileQuadrant),
    [data?.menu_matrix.items, mobileQuadrant]
  );

  return (
    <div className="space-y-6">
      {/* PATRA Desktop Top Header */}
      <div className="hidden items-start justify-between gap-4 lg:flex">
        <div>
          <h1 className="text-[28px] font-extrabold tracking-tight text-[#043FA5]">
            Dasbor Analitik
          </h1>
          <p className="mt-1 text-sm font-medium text-[#043FA5]/80">{clockText}</p>
        </div>
        <button
          type="button"
          onClick={() => void overviewQuery.refetch()}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#043FA5] transition hover:bg-[#E9F1FD]"
          aria-label="Muat ulang dasbor"
        >
          <RefreshCw className={cn('h-4 w-4', overviewQuery.isFetching && 'animate-spin')} />
        </button>
      </div>

      {overviewQuery.isLoading ? (
        <div className="space-y-5">
          <Skeleton className="h-48 w-full rounded-[22px]" />
          <Skeleton className="h-24 w-full rounded-2xl" />
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <Skeleton className="h-80 rounded-2xl lg:col-span-5" />
            <Skeleton className="h-80 rounded-2xl lg:col-span-7" />
          </div>
        </div>
      ) : overviewQuery.isError || !data ? (
        <div className="rounded-3xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <AlertTriangle className="mx-auto h-10 w-10 text-red-500" />
          <h2 className="mt-3 text-lg font-bold text-slate-900">Gagal Memuat Dasbor</h2>
          <button
            type="button"
            onClick={() => void overviewQuery.refetch()}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#043FA5] px-4 py-2 text-xs font-semibold text-white"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Coba Lagi</span>
          </button>
        </div>
      ) : (
        <>
          {/* Exact PATRA Blue Gradient Hero KPI Banner */}
          <Reveal>
          <section className="relative overflow-hidden rounded-[22px] bg-gradient-to-br from-[#6C9BE3] via-[#0E3F9E] to-[#062F86] p-5 text-white shadow-[0_18px_40px_-18px_rgba(4,63,165,0.65)] sm:p-7">
            <div className="pointer-events-none absolute -left-16 -top-24 h-64 w-64 rounded-full bg-white/15 blur-3xl" />
            <div className="relative flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold leading-snug sm:text-[26px]">
                  {data.store?.name ?? store?.name ?? 'Usaha Anda'}
                </h2>
                <p className="mt-1 text-sm text-white/85">
                  Ringkasan stok bahan kritis, margin menu, dan efisiensi agen
                </p>
              </div>
              {data.pending_approval_run_id && (
                <button
                  type="button"
                  onClick={() => navigate(`/agent/${data.pending_approval_run_id}`)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/40 bg-white/15 px-3 py-1.5 text-xs font-semibold text-white backdrop-blur transition hover:bg-white/25"
                >
                  <span>Tinjau Rekomendasi</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="stagger-grid relative mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
              {[
                {
                  icon: Utensils,
                  label: 'Menu Aktif',
                  value: String(data.kpis.active_menu_count),
                  caption: `${data.kpis.total_orders_60d.toLocaleString('id-ID')} transaksi`,
                },
                {
                  icon: PackageX,
                  label: 'Bahan Kritis',
                  value: String(data.kpis.critical_inventory_count),
                  caption: 'DOI melebihi DTE',
                },
                {
                  icon: TrendingDown,
                  label: 'Anomali Aktif',
                  value: String(data.kpis.anomaly_count),
                  caption: 'Terdeteksi otomatis',
                },
                {
                  icon: Cpu,
                  label: 'Token Tool Agen',
                  value: String(data.kpis.last_tool_output_tokens),
                  caption: `Batas ≤ ${data.kpis.token_budget_limit.toLocaleString('id-ID')} tok`,
                },
              ].map(({ icon: Icon, label, value, caption }) => (
                <div
                  key={label}
                  className="card-lift rounded-lg border border-white/35 bg-white/10 p-3.5 backdrop-blur-sm transition-colors hover:border-white/60 hover:bg-white/20 sm:p-4"
                >
                  <p className="flex items-center gap-1.5 text-[11px] text-white/90 sm:text-xs">
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{label}</span>
                  </p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums sm:text-[30px]">
                    {value}
                  </p>
                  <p className="mt-1 truncate text-[10px] text-white/70">{caption}</p>
                </div>
              ))}
            </div>
          </section>
          </Reveal>

          {/* Empty state for newly created Custom store */}
          {data.kpis.active_menu_count === 0 && data.inventory_radar.length === 0 ? (
            <section className="rounded-2xl border border-[#9EC1EB]/60 bg-white p-8 text-center shadow-sm">
              <Package className="mx-auto h-10 w-10 text-[#73A6E9]" />
              <h2 className="mt-3 text-lg font-bold text-[#043FA5]">
                Lengkapi Katalog Usaha Anda
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-slate-500">
                Tambahkan bahan baku, stok awal per batch, dan menu beserta resepnya agar radar stok serta agen AI dapat mulai menganalisis usaha Anda.
              </p>
              <Link
                to="/catalog"
                className="mt-5 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#043FA5] px-5 text-xs font-bold text-white hover:bg-[#033285]"
              >
                <span>Buka Katalog &amp; Stok</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </section>
          ) : (
            <>
              {/* Proactive Anomaly Watchdog Banner */}
              {data.anomalies.length > 0 && (
                <section className="space-y-2.5">
                  {data.anomalies.map((anomaly) => (
                    <div
                      key={`${anomaly.code}-${anomaly.title}`}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-red-200 bg-red-50/75 p-4 sm:flex-row sm:items-center"
                    >
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-100 text-red-700">
                          <ShieldAlert className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-red-900">{anomaly.title}</p>
                          <p className="mt-0.5 text-xs text-red-800/85">{anomaly.summary}</p>
                        </div>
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
                        className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#043FA5] px-4 text-xs font-semibold text-white hover:bg-[#033285] disabled:opacity-60"
                      >
                        {runMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <ArrowRight className="h-4 w-4" />
                        )}
                        <span>Investigasi Agen</span>
                      </button>
                    </div>
                  ))}
                </section>
              )}

              {/* Natural-Language Agent Trigger Card (ZERO demo presets) */}
              <Reveal delay={60}>
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#043FA5]">
                    Instruksi &amp; Investigasi Agen AI
                  </h2>
                  {data.feedback_memory_count > 0 && (
                    <span className="rounded-full border border-[#9EC1EB] bg-[#E9F1FD] px-2.5 py-0.5 text-[11px] font-semibold text-[#043FA5]">
                      Memori pemilik aktif: {data.feedback_memory_count} catatan
                    </span>
                  )}
                </div>

                <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={promptText}
                    onChange={(e) => {
                      setPromptText(e.target.value);
                      if (inputError) setInputError(null);
                    }}
                    placeholder='Tulis kendala usaha atau pertanyaan (mis. "Harga bahan utama naik 20%" atau "Stok bahan hari ini berapa?")'
                    className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-slate-200 bg-[#F4F7FC] px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#043FA5] focus:outline-none focus:ring-2 focus:ring-[#043FA5]/15"
                  />
                  <button
                    type="submit"
                    disabled={runMutation.isPending}
                    className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#043FA5] px-5 text-xs font-semibold text-white hover:bg-[#033285] disabled:opacity-60"
                  >
                    {runMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span className="hidden sm:inline">Jalankan</span>
                  </button>
                </form>
                {inputError && (
                  <p className="mt-1.5 text-xs font-medium text-red-700">{inputError}</p>
                )}
              </section>
              </Reveal>

              {/* 2-Column Analytics Grid */}
              <Reveal delay={100}>
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
                  <div className="flex items-center justify-between gap-2 pb-3">
                    <div>
                      <h2 className="text-base font-bold text-[#043FA5]">
                        Radar Stok (DOI vs DTE)
                      </h2>
                      <p className="text-xs text-slate-500">
                        {sortedRadar.length} bahan kritis • urut paling mendesak
                      </p>
                    </div>
                    <Gauge className="h-5 w-5 text-[#73A6E9]" />
                  </div>

                  <div className="space-y-2.5">
                    {sortedRadar.map((ing) => {
                      const ratio =
                        ing.dteDays > 0
                          ? Math.min(100, Math.round((ing.doiDays / ing.dteDays) * 100))
                          : 100;
                      const isCritical = ing.status === 'KRITIS';
                      const isBlocked = ing.status === 'EXPIRED_BLOCKED';

                      return (
                        <div
                          key={ing.code}
                          className={cn(
                            'rounded-xl border p-3',
                            isCritical
                              ? 'border-red-200 bg-red-50/50'
                              : 'border-slate-100 bg-[#F4F7FC]/70'
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {ing.name}
                              </p>
                              <p className="text-[11px] tabular-nums text-slate-500">
                                {formatQty(ing.usableQty, ing.unit)} • Pakai{' '}
                                {formatQty(ing.avgDailyUsage, ing.unit)}/hr
                              </p>
                            </div>
                            <span
                              className={cn(
                                'shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold',
                                isCritical
                                  ? 'border-red-200 bg-red-100 text-red-700'
                                  : isBlocked
                                  ? 'border-slate-300 bg-slate-200 text-slate-700'
                                  : 'border-green-200 bg-green-50 text-green-700'
                              )}
                            >
                              {isCritical ? 'KRITIS' : isBlocked ? 'BLOCKED' : 'AMAN'}
                            </span>
                          </div>

                          <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-200/80">
                            <div
                              className={cn(
                                'h-full rounded-full transition-all duration-500 ease-out',
                                isCritical
                                  ? 'bg-red-600'
                                  : isBlocked
                                  ? 'bg-expired-stripe'
                                  : 'bg-[#043FA5]'
                              )}
                              style={{ width: `${Math.max(6, ratio)}%` }}
                            />
                          </div>

                          <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-slate-600">
                            <span>
                              DOI <strong>{ing.doiDays.toLocaleString('id-ID')}</strong> hr / DTE{' '}
                              <strong>{ing.dteDays}</strong> hr
                            </span>
                            {ing.expiredBlockedCount > 0 && (
                              <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                                {ing.expiredBlockedCount} kedaluwarsa diblokir
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
                  <div className="flex flex-wrap items-start justify-between gap-2 pb-3">
                    <div>
                      <h2 className="text-base font-bold text-[#043FA5]">
                        Matriks 4 Kuadran Menu
                      </h2>
                      <p className="text-xs tabular-nums text-slate-500">
                        Batas populer {formatPct(data.menu_matrix.popThresholdPct)} • Rata-rata CM{' '}
                        {formatRp(data.menu_matrix.weightedAvgCmRp)}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      <span className="h-2 w-2 rounded-full border-2 border-amber-700 bg-amber-300" />
                      Traffic Driver
                    </span>
                  </div>

                  <div className="hidden h-[360px] w-full flex-1 md:block">
                    <ResponsiveContainer width="100%" height="100%">
                      <ScatterChart margin={{ top: 18, right: 20, bottom: 20, left: 10 }}>
                        <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" />
                        <XAxis
                          type="number"
                          dataKey="mixPct"
                          name="Menu Mix"
                          unit="%"
                          tick={{ fontSize: 11, fill: '#64748b' }}
                        />
                        <YAxis
                          type="number"
                          dataKey="cmRp"
                          name="CM"
                          tick={{ fontSize: 11, fill: '#64748b' }}
                          tickFormatter={(v: number) => `${Math.round(v / 1000)}rb`}
                        />
                        <ZAxis range={[95, 95]} />
                        <ReferenceLine
                          x={data.menu_matrix.popThresholdPct}
                          stroke="#64748b"
                          strokeDasharray="4 4"
                        />
                        <ReferenceLine
                          y={data.menu_matrix.weightedAvgCmRp}
                          stroke="#64748b"
                          strokeDasharray="4 4"
                        />
                        <Tooltip content={<MatrixTooltip />} cursor={{ strokeDasharray: '3 3' }} />
                        <Scatter data={data.menu_matrix.items}>
                          {data.menu_matrix.items.map((item) => (
                            <Cell
                              key={item.code}
                              fill={QUADRANT_META[item.quadrant].color}
                              stroke={item.isTrafficDriver ? '#B45309' : '#FFFFFF'}
                              strokeWidth={item.isTrafficDriver ? 3.5 : 1.5}
                            />
                          ))}
                        </Scatter>
                      </ScatterChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="mt-3 hidden flex-wrap gap-2 border-t border-slate-100 pt-3 md:flex">
                    {QUADRANTS.map((q) => {
                      const meta = QUADRANT_META[q];
                      const count = data.menu_matrix.items.filter((i) => i.quadrant === q).length;
                      return (
                        <span
                          key={q}
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums',
                            meta.bgClass,
                            meta.textClass,
                            meta.borderClass
                          )}
                        >
                          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.color }} />
                          {meta.label} ({count})
                        </span>
                      );
                    })}
                  </div>

                  {/* Mobile Quadrant Filter Cards */}
                  <div className="md:hidden">
                    <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-2">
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
                              'min-h-[38px] shrink-0 rounded-full border px-3 text-xs font-semibold tabular-nums',
                              active
                                ? 'border-[#043FA5] bg-[#043FA5] text-white'
                                : 'border-slate-200 bg-slate-50 text-slate-600'
                            )}
                          >
                            {meta.label} ({count})
                          </button>
                        );
                      })}
                    </div>
                    <div className="space-y-2">
                      {mobileItems.map((item) => (
                        <div
                          key={item.code}
                          className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-[#F4F7FC] p-3"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {item.name}
                            </p>
                            <p className="text-[11px] tabular-nums text-slate-500">
                              Mix {formatPct(item.mixPct)}
                            </p>
                          </div>
                          <div className="shrink-0 text-right tabular-nums">
                            <p className="text-sm font-bold text-slate-900">{formatRp(item.cmRp)}</p>
                            <p className={cn('text-[11px] font-semibold', item.cmPct < 15 ? 'text-red-700' : 'text-green-700')}>
                              {formatPct(item.cmPct)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              </div>
              </Reveal>
            </>
          )}
        </>
      )}
    </div>
  );
}
