import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Loader2,
  RefreshCw,
  Send,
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
        <span className="text-slate-500">Menu mix</span>
        <span className="text-right font-medium text-slate-900">{formatPct(item.mixPct)}</span>
        <span className="text-slate-500">CM / serving</span>
        <span className="text-right font-medium text-slate-900">{formatRp(item.cmRp)}</span>
        <span className="text-slate-500">Margin</span>
        <span className={cn('text-right font-medium', item.cmPct < 15 ? 'text-rose-600' : 'text-emerald-700')}>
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
        err instanceof ApiError ? err.message : 'Unable to run AI investigation.';
      setInputError(msg);
      pushToast({ variant: 'error', title: 'Request declined', description: msg });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = promptText.trim();
    if (!trimmed) {
      setInputError('Enter an operational prompt or short question.');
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
      {/* Single Clean Page Header (zero duplication) */}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-900">
            Dashboard
          </h1>
          <p className="mt-0.5 text-[12.5px] text-slate-500">
            {data?.store?.name ?? store?.name ?? 'Store'} · {clockText}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {data?.pending_approval_run_id && (
            <button
              type="button"
              onClick={() => navigate(`/agent/${data.pending_approval_run_id}`)}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#043FA5] px-3.5 text-[12.5px] font-medium text-white transition hover:bg-[#033285]"
            >
              <span>Review Approval</span>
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-[12.5px] font-medium text-slate-700 transition hover:border-[#043FA5] hover:text-[#043FA5] disabled:opacity-50"
          >
            <span>Full Audit</span>
          </button>
          <button
            type="button"
            onClick={() => void overviewQuery.refetch()}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:text-slate-900"
            aria-label="Refresh dashboard"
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
            className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-[#043FA5] px-4 text-xs font-medium text-white hover:bg-[#033285]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      ) : (
        <>
          {/* Single-Layer Segmented KPI Bar (Mercury/Stripe style, zero fake sparklines) */}
          <section className="grid grid-cols-2 divide-y divide-slate-200/80 rounded-xl border border-slate-200/80 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            <div className="px-5 py-4">
              <p className="text-[12px] text-slate-500">Active Menu SKUs</p>
              <p className="mt-1.5 text-[24px] font-semibold tracking-tight text-slate-900 tabular-nums">
                {data.kpis.active_menu_count}
              </p>
              <p className="mt-1 text-[11.5px] text-slate-400">
                {data.kpis.total_orders_60d.toLocaleString('en-US')} orders (60d)
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[12px] text-slate-500">Critical Stock</p>
              <p
                className={cn(
                  'mt-1.5 text-[24px] font-semibold tracking-tight tabular-nums',
                  data.kpis.critical_inventory_count > 0 ? 'text-rose-600' : 'text-slate-900'
                )}
              >
                {data.kpis.critical_inventory_count}
              </p>
              <p className="mt-1 text-[11.5px] text-slate-400">DOI exceeds DTE</p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[12px] text-slate-500">Watchdog Alerts</p>
              <p
                className={cn(
                  'mt-1.5 text-[24px] font-semibold tracking-tight tabular-nums',
                  data.kpis.anomaly_count > 0 ? 'text-amber-600' : 'text-slate-900'
                )}
              >
                {data.kpis.anomaly_count}
              </p>
              <p className="mt-1 text-[11.5px] text-slate-400">Active anomalies</p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[12px] text-slate-500">Agent Tool Tokens</p>
              <p className="mt-1.5 text-[24px] font-semibold tracking-tight text-slate-900 tabular-nums">
                {data.kpis.last_tool_output_tokens}
              </p>
              <p className="mt-1 text-[11.5px] text-slate-400">
                Cap {data.kpis.token_budget_limit.toLocaleString('en-US')} tok
              </p>
            </div>
          </section>

          {data.kpis.active_menu_count === 0 && data.inventory_radar.length === 0 ? (
            <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-white p-6">
                <div>
                  <p className="text-[11px] font-medium uppercase tracking-wider text-[#043FA5]">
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
                  className="mt-5 inline-flex h-9 w-fit items-center gap-1.5 rounded-lg bg-[#043FA5] px-4 text-xs font-medium text-white transition hover:bg-[#033285]"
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
                  className="mt-5 inline-flex h-9 w-fit items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 text-xs font-medium text-slate-800 transition hover:border-[#043FA5] hover:text-[#043FA5]"
                >
                  <span>Go to Catalog</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </section>
          ) : (
            <>
              {/* Compact Command Bar + Watchdog Alerts */}
              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                {/* Command Input */}
                <section className="rounded-xl border border-slate-200/80 bg-white p-5 lg:col-span-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-[14px] font-semibold text-slate-900">
                      Ask AI Strategist
                    </h2>
                    {data.feedback_memory_count > 0 && (
                      <span className="text-[11px] text-[#043FA5]">
                        {data.feedback_memory_count} owner notes saved
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[12px] text-slate-500">
                    Simulate a cost spike, check stock risk, or stage a bundle promo.
                  </p>

                  <form onSubmit={handleSubmit} className="mt-3.5 flex gap-2">
                    <label htmlFor="dashboard-agent-prompt" className="sr-only">
                      AI Strategist operational prompt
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
                      placeholder='e.g. "Fresh milk rose 20%, suggest bundle"'
                      className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-[#043FA5] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={runMutation.isPending}
                      className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#043FA5] px-3.5 text-[12.5px] font-medium text-white transition hover:bg-[#033285] disabled:opacity-60"
                    >
                      {runMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Send className="h-3.5 w-3.5" />
                      )}
                      <span>Run</span>
                    </button>
                  </form>
                  {inputError && (
                    <p className="mt-1.5 text-xs text-rose-600">{inputError}</p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px]">
                    {[
                      { label: 'Bundle expiring stock', prompt: 'Recommend smart bundles for expiring stock' },
                      { label: 'Milk +20% spike', prompt: 'Fresh milk cost rose 20%, protect margin' },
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
                        className="text-[#043FA5] underline-offset-2 hover:underline disabled:opacity-50"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </section>

                {/* Clean Watchdog Table */}
                <section className="rounded-xl border border-slate-200/80 bg-white p-5 lg:col-span-7">
                  <div className="flex items-center justify-between gap-2 pb-3">
                    <h2 className="text-[14px] font-semibold text-slate-900">
                      Watchdog Alerts
                      <span className="ml-1.5 font-normal text-slate-400">
                        ({data.anomalies.length})
                      </span>
                    </h2>
                    {data.anomalies.length > 2 && (
                      <button
                        type="button"
                        onClick={() => setShowAllAnomalies((v) => !v)}
                        className="text-[12px] font-medium text-[#043FA5] hover:underline"
                      >
                        {showAllAnomalies ? 'Show less' : `View all (${data.anomalies.length})`}
                      </button>
                    )}
                  </div>

                  {data.anomalies.length === 0 ? (
                    <p className="py-4 text-[12.5px] text-slate-500">
                      No critical stock or margin anomalies detected.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {(showAllAnomalies ? data.anomalies : data.anomalies.slice(0, 2)).map(
                        (anomaly) => (
                          <div
                            key={`${anomaly.code}-${anomaly.title}`}
                            className="flex flex-col justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-center"
                          >
                            <div className="min-w-0">
                              <p className="text-[13px] font-medium text-slate-900">
                                {anomaly.title}
                              </p>
                              <p className="mt-0.5 text-[12px] text-slate-500">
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
                              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-[#C7DCFA] bg-[#EEF5FF] px-3 text-[12px] font-medium text-[#043FA5] transition hover:bg-[#043FA5] hover:text-white disabled:opacity-50"
                            >
                              <span>Investigate</span>
                              <ArrowRight className="h-3 w-3" />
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
                <section className="rounded-xl border border-slate-200/80 bg-white p-5 lg:col-span-5">
                  <div className="flex items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
                    <h2 className="text-[14px] font-semibold text-slate-900">
                      Stock Radar (DOI vs DTE)
                    </h2>
                    <span className="text-[11.5px] text-slate-500">
                      {sortedRadar.length} tracked · {data.kpis.critical_inventory_count} critical
                    </span>
                  </div>

                  <div className="max-h-[410px] divide-y divide-slate-100 overflow-y-auto pr-1">
                    {sortedRadar.map((ing) => {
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
                              <p className="truncate text-[13px] font-medium text-slate-900">
                                {ing.name}
                              </p>
                              <p className="text-[11.5px] tabular-nums text-slate-500">
                                {formatQty(ing.usableQty, ing.unit)} · {formatQty(ing.avgDailyUsage, ing.unit)}/d
                              </p>
                            </div>
                            <span
                              className={cn(
                                'shrink-0 text-[11px] font-medium',
                                isCritical
                                  ? 'text-rose-600'
                                  : isBlocked
                                    ? 'text-slate-500'
                                    : 'text-emerald-700'
                              )}
                            >
                              {isCritical ? 'Critical' : isBlocked ? 'Blocked' : 'Healthy'}
                            </span>
                          </div>

                          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={cn(
                                'h-full rounded-full',
                                isCritical
                                  ? 'bg-rose-500'
                                  : isBlocked
                                    ? 'bg-slate-400'
                                    : 'bg-[#043FA5]'
                              )}
                              style={{ width: `${Math.max(6, ratio)}%` }}
                            />
                          </div>

                          <div className="mt-1.5 flex items-center justify-between text-[11px] tabular-nums text-slate-500">
                            <span>
                              DOI <strong className="text-slate-700">{ing.doiDays}</strong>d{' '}
                              {ing.dteDays > 0 ? (
                                <>
                                  / DTE <strong className="text-slate-700">{ing.dteDays}</strong>d
                                </>
                              ) : ing.status === 'AMAN' ? (
                                <>· Active batch safe</>
                              ) : (
                                <>/ DTE 0d</>
                              )}
                            </span>
                            {ing.expiredBlockedCount > 0 && (
                              <span className="text-[10.5px] text-slate-500">
                                {ing.expiredBlockedCount} expired blocked
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200/80 bg-white p-5 lg:col-span-7">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <h2 className="text-[14px] font-semibold text-slate-900">
                        Menu Engineering Matrix
                      </h2>
                      <p className="mt-0.5 text-[11.5px] tabular-nums text-slate-500">
                        Popularity threshold {formatPct(data.menu_matrix.popThresholdPct)} · Avg CM{' '}
                        {formatRp(data.menu_matrix.weightedAvgCmRp)}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-amber-700">
                      <span className="h-2 w-2 rounded-full border-2 border-amber-700 bg-amber-300" />
                      Traffic Driver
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
                                ? 'bg-[#043FA5] text-white'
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
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-[#043FA5] hover:underline"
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
                        className="block p-5 transition hover:bg-[#F8FAFC]"
                      >
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-[13.5px] font-medium text-slate-900">{t.title}</p>
                          <span className="shrink-0 text-[11.5px] font-semibold tabular-nums text-[#043FA5]">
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
