import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Eye,
  Info,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  ShoppingBag,
  ThermometerSnowflake,
  X,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import {
  APPROVAL_STATUS_META,
  formatHourRange,
  formatPct,
  formatQty,
  formatRp,
  formatSalesChannel,
  formatSignedRp,
  REJECTION_REASON_LABELS,
  RUN_STATUS_META,
} from '@/lib/formatters';
import { evaluateChannelPromoSafetyLocal } from '@/lib/whatIfEngine';
import { cn } from '@/lib/utils';
import {
  api,
  ApiError,
  type AgentRunDetailResponse,
  type Mode1ProjectionDto,
  type Mode2ProjectionDto,
} from '@/services/api';

function ProjectionTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload?: { label: string; value: number; delta?: number } }[];
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;
  return (
    <div className="rounded-xl border border-[#9EC1EB]/60 bg-white px-3 py-2 shadow-lg">
      <p className="text-[11px] font-semibold text-slate-600">{row.label}</p>
      <p className="text-sm font-bold tabular-nums text-slate-900">
        {formatRp(row.value)}
      </p>
      {row.delta !== undefined && row.delta !== 0 && (
        <p className="text-[11px] font-semibold tabular-nums text-[#043FA5]">
          {formatSignedRp(row.delta)} vs awal
        </p>
      )}
    </div>
  );
}

function sanitizeDisplayText(text: string): string {
  return text.replace(/\s*\u2014\s*/g, ', ');
}

function TraceAccordionList({
  trace,
}: {
  trace: AgentRunDetailResponse['trace'];
}) {
  return (
    <div className="space-y-3">
      <ol className="relative space-y-3 border-l-2 border-[#C7DCFA] pl-4">
        {trace.map((step) => (
          <li key={step.stepOrder} className="relative">
            <span className="absolute -left-[25px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-[#043FA5] text-[10px] font-bold text-white tabular-nums shadow-xs">
              {step.stepOrder}
            </span>
            <div className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5">
              <p className="text-xs font-semibold text-slate-900">
                {sanitizeDisplayText(step.traceTitle)}
              </p>
              <ul className="mt-2 space-y-1 text-xs text-slate-600">
                {step.traceFacts.map((fact, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#73A6E9]" />
                    <span className="tabular-nums">{sanitizeDisplayText(fact)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 border-t border-slate-200/70 pt-1.5 text-[11px] leading-relaxed text-slate-500">
                {sanitizeDisplayText(step.traceRationale)}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function AgentHitlPage() {
  const { store } = useAuth();
  const { runId: routeRunId } = useParams<{ runId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [traceOpenMobile, setTraceOpenMobile] = useState(false);
  const [rejectedOpenMobile, setRejectedOpenMobile] = useState(false);
  const [physicalStockL, setPhysicalStockL] = useState<number>(20);
  const [quotaValue, setQuotaValue] = useState<number>(40);

  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [excludedCodes, setExcludedCodes] = useState<string[]>([]);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState(() => {
    try {
      return localStorage.getItem('nalaris_webhook_url') ?? '';
    } catch {
      return '';
    }
  });

  const saveWebhookUrl = (val: string) => {
    setWebhookUrl(val);
    try {
      if (val.trim()) localStorage.setItem('nalaris_webhook_url', val.trim());
      else localStorage.removeItem('nalaris_webhook_url');
    } catch {
      // ignore storage errors
    }
  };

  const runsQuery = useQuery({
    queryKey: ['agent-runs', store?.id],
    queryFn: api.listAgentRuns,
    staleTime: 60_000,
  });

  const overviewQuery = useQuery({
    queryKey: ['overview', store?.id],
    queryFn: api.getOverview,
    staleTime: 60_000,
  });

  const activeRunId = routeRunId ?? runsQuery.data?.runs[0]?.run_id ?? '';
  const preloadedLatest =
    !routeRunId &&
    runsQuery.data?.latest_run_detail &&
    runsQuery.data.latest_run_detail.run_id === activeRunId
      ? runsQuery.data.latest_run_detail
      : undefined;

  const runQuery = useQuery({
    queryKey: ['agent-run', activeRunId],
    queryFn: () => api.getAgentRun(activeRunId),
    enabled: Boolean(activeRunId) && !preloadedLatest,
    initialData: preloadedLatest,
    staleTime: 60_000,
    placeholderData: (prev) => prev,
    refetchInterval: (query) =>
      query.state.data?.status === 'RUNNING' ? 800 : false,
  });

  const run = runQuery.data;
  const approval = run?.approval ?? null;

  const targetRadar = overviewQuery.data?.inventory_radar.find(
    (r) => r.code === (approval?.target_ingredient_code ?? 'ING-01')
  );
  const dailyUsageL = targetRadar
    ? Math.round((targetRadar.avgDailyUsage / 1000) * 10) / 10
    : 0;

  useEffect(() => {
    if (!approval) return;
    if (approval.physical_stock_confirmed !== null) {
      setPhysicalStockL(Math.round(approval.physical_stock_confirmed * 100) / 100);
    } else if (targetRadar) {
      setPhysicalStockL(Math.round((targetRadar.usableQty / 1000) * 10) / 10);
    }
    setQuotaValue(approval.modified_max_quota ?? approval.proposed_max_quota ?? 40);
    setExcludedCodes([]);
    setRejectReason('');
    setRejectError(null);
  }, [approval?.id, targetRadar?.usableQty]);

  const decisionMutation = useMutation({
    mutationFn: (payload: Parameters<typeof api.submitDecision>[1]) =>
      api.submitDecision(activeRunId, payload),
    onSuccess: async (res, vars) => {
      setRejectModalOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['overview'] });
      await queryClient.invalidateQueries({ queryKey: ['operations-live'] });
      await queryClient.invalidateQueries({ queryKey: ['agent-runs'] });
      await queryClient.invalidateQueries({ queryKey: ['agent-run', activeRunId] });
      await queryClient.invalidateQueries({ queryKey: ['evaluations'] });

      if (vars.decision === 'REJECT') {
        if (res.replan_run_id) {
          pushToast({
            variant: 'info',
            title: 'Previous plan rejected',
            description: 'The AI Strategist generated a revised alternative plan.',
          });
          navigate(`/agent/${res.replan_run_id}`);
        } else {
          pushToast({
            variant: 'warning',
            title: 'Draft rejected',
            description: 'Your public storefront remains unchanged.',
          });
        }
        return;
      }

      const webhookNote = res.webhook_dispatch
        ? res.webhook_dispatch.sent
          ? ` Webhook delivered to ${res.webhook_dispatch.target_host}.`
          : ' External webhook could not be delivered, while storefront changes were saved safely.'
        : '';

      pushToast({
        variant: 'success',
        title:
          vars.decision === 'MODIFY_APPROVE'
            ? `Published with quota ${res.modified_max_quota}`
            : 'Recommendation approved & published',
        description: `Updates are now live on your storefront.${webhookNote}`,
      });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Unable to save decision.';
      if (rejectModalOpen) setRejectError(msg);
      pushToast({ variant: 'error', title: 'Decision failed', description: msg });
    },
  });

  const isMode2StockCheck =
    run?.mode === 'MODE_2_OVERSTOCK' && Boolean(approval?.target_ingredient_code);
  const stockInsufficient =
    isMode2StockCheck &&
    (physicalStockL <= 0 || (dailyUsageL > 0 && physicalStockL <= dailyUsageL));

  const isPending = approval?.status === 'PENDING_APPROVAL';
  const projection = approval?.projection ?? null;
  const isNonTrafficDriverMode1 =
    projection?.mode === 'MODE_1_COST_SPIKE' && !projection.isTrafficDriver;

  const chartData = useMemo(() => {
    if (!projection) return [];
    if (projection.mode === 'MODE_2_OVERSTOCK') {
      const p: Mode2ProjectionDto = projection;
      return [
        { label: 'Before', value: p.beforeNetProfitRp, delta: 0, fill: '#94a3b8' },
        ...p.scenarios.map((s) => ({
          label: `${s.conversionRatePct}%`,
          value: s.totalNetProfitRp,
          delta: s.deltaVsBeforeRp,
          fill:
            s.deltaVsBeforeRp < 0
              ? '#E11D48'
              : s.key === 'OPTIMISTIC'
                ? '#043FA5'
                : '#73A6E9',
        })),
      ];
    }
    const p: Mode1ProjectionDto = projection;
    return [
      { label: 'Before', value: p.beforeHorizonProfitRp, delta: 0, fill: '#94a3b8' },
      ...p.scenarios.map((s) => ({
        label: `${s.conversionRatePct}%`,
        value: s.projectedNetProfitRp,
        delta: s.deltaVsBeforeRp,
        fill:
          s.deltaVsBeforeRp < 0
            ? '#E11D48'
            : s.key === 'OPTIMISTIC'
              ? '#043FA5'
              : '#73A6E9',
      })),
    ];
  }, [projection]);

  const stockUnitLabel =
    targetRadar?.unit === 'g'
      ? 'kg'
      : targetRadar?.unit === 'ml'
        ? 'L'
        : targetRadar?.unit ?? 'units';

  const heroDeltaRp = useMemo(() => {
    if (!projection || projection.scenarios.length === 0) return 0;
    return projection.scenarios[projection.scenarios.length - 1]!.deltaVsBeforeRp;
  }, [projection]);

  const heroLabel = useMemo(() => {
    if (!projection || projection.scenarios.length === 0) return '';
    return projection.scenarios[projection.scenarios.length - 1]!.label;
  }, [projection]);

  const recentRuns = runsQuery.data?.runs.slice(0, 5) ?? [];

  if (runsQuery.isLoading || (activeRunId && runQuery.isLoading)) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64 rounded-xl" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <Skeleton className="h-96 rounded-2xl lg:col-span-7" />
          <Skeleton className="h-96 rounded-2xl lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (!activeRunId || !run) {
    return (
      <div className="rounded-[16px] border border-slate-200/80 bg-white p-10 text-center">
        <Bot className="mx-auto h-10 w-10 text-slate-300" />
        <h1 className="mt-3 text-lg font-semibold text-slate-900">
          No AI investigations yet
        </h1>
        <p className="mt-1 text-xs text-slate-500">
          Send an operational prompt or investigate a watchdog alert from the Dashboard.
        </p>
        <Link
          to="/dashboard"
          className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-[#043FA5] px-5 text-xs font-medium text-white hover:bg-[#033285]"
        >
          <span>Go to Dashboard</span>
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    );
  }

  const runStatusMeta = RUN_STATUS_META[run.status];

  const handleRejectSubmit = (triggerReplan: boolean) => {
    const trimmed = rejectReason.trim();
    if (trimmed.length < 3) {
      setRejectError('Please provide a rejection reason (min. 3 characters).');
      return;
    }
    setRejectError(null);
    decisionMutation.mutate({
      decision: 'REJECT',
      rejection_reason: trimmed,
      trigger_replan: triggerReplan,
      excluded_menu_codes: excludedCodes,
    });
  };

  const toggleExcludeCode = (code: string) => {
    setExcludedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  return (
    <div className={cn('space-y-5', isPending && approval ? 'pb-24 lg:pb-0' : '')}>
      <div className="space-y-3">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-900">
                AI Strategist
              </h1>
              <span
                className={cn(
                  'rounded-md border px-2.5 py-0.5 text-[11px] font-medium',
                  approval
                    ? APPROVAL_STATUS_META[approval.status].badgeClass
                    : runStatusMeta.badgeClass
                )}
              >
                {approval
                  ? APPROVAL_STATUS_META[approval.status].label
                  : runStatusMeta.label}
              </span>
              {run.parent_run_id && (
                <span className="rounded-md border border-[#C7DCFA] bg-[#EEF5FF] px-2.5 py-0.5 text-[11px] font-medium text-[#043FA5]">
                  Re-planned
                </span>
              )}
            </div>
            <p className="mt-1 truncate text-[13px] text-slate-500">
              Trigger: “{sanitizeDisplayText(run.trigger_text)}”
            </p>
          </div>
          <Link
            to="/dashboard"
            className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-[13px] font-medium text-slate-700 transition hover:border-[#9EC1EB] hover:bg-[#EEF5FF] hover:text-[#043FA5]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>New Investigation</span>
          </Link>
        </div>

        {recentRuns.length > 1 && (
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
            {recentRuns.map((item) => (
              <button
                key={item.run_id}
                type="button"
                onClick={() => navigate(`/agent/${item.run_id}`)}
                className={cn(
                  'min-h-[34px] shrink-0 rounded-full border px-3 text-[11px] font-semibold transition',
                  item.run_id === activeRunId
                    ? 'border-[#043FA5] bg-[#043FA5] text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                )}
              >
                {item.mode === 'MODE_2_OVERSTOCK'
                  ? 'Overstock'
                  : item.mode === 'MODE_3_READONLY_QUERY'
                  ? 'Cek Cepat'
                  : 'Cost-Spike'}{' '}
                • {item.run_id.slice(-5)}
              </button>
            ))}
          </div>
        )}
      </div>

      {run.status === 'COMPLETED_READONLY' || !approval ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#9EC1EB] bg-[#E9F1FD] p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#043FA5]">
                <Eye className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-[#043FA5]">
                  Mode Baca Saja • Halaman Toko Tidak Berubah
                </p>
                <p className="mt-1.5 text-sm font-medium leading-relaxed text-slate-900">
                  {run.summary_text ?? 'Pertanyaan dijawab tanpa membuat draf promo.'}
                </p>
              </div>
            </div>
          </div>

          {run.trace.length > 0 && (
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="mb-3 text-sm font-bold text-[#043FA5]">
                Jejak Tool Baca ({run.trace.length} langkah)
              </h2>
              <TraceAccordionList trace={run.trace} />
            </section>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:gap-6">
          {/* Mobile Hero Impact Card */}
          <div className="rounded-2xl bg-gradient-to-br from-[#6C9BE3] via-[#0E3F9E] to-[#062F86] p-4 text-white lg:hidden">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold">
                Asumsi Simulasi
              </span>
              <span className="text-[11px] text-white/80">{heroLabel}</span>
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">
              {formatSignedRp(heroDeltaRp)}
            </p>
            <p className="mt-1 text-xs font-medium text-white/90">
              {approval.proposed_payload.headline}
            </p>
          </div>

          {/* Left Column */}
          <div className="space-y-4 lg:col-span-7">
            <section className="hidden rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:block">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#73A6E9]">
                    {run.mode === 'MODE_2_OVERSTOCK'
                      ? 'Overstock Clearance'
                      : 'Cost-Spike & Margin Leak'}
                  </p>
                  <h2 className="mt-1 text-lg font-extrabold text-[#043FA5]">
                    {approval.proposed_payload.headline}
                  </h2>
                </div>
                {approval.proposed_payload.promoAction && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#9EC1EB] bg-[#E9F1FD] px-2.5 py-1 text-[11px] font-semibold text-[#043FA5]">
                    <Clock className="h-3.5 w-3.5" />
                    {formatHourRange(
                      approval.proposed_payload.promoAction.activeStartHour,
                      approval.proposed_payload.promoAction.activeEndHour
                    )}
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600">
                {approval.proposed_payload.businessSummary}
              </p>
              {approval.proposed_payload.upsellActions.length > 0 && (
                <div className="mt-3 rounded-xl border border-[#C7DCFA] bg-[#EEF5FF]/70 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#043FA5]">
                    Staged Smart Bundle &amp; Upsell Offers ({approval.proposed_payload.upsellActions.length})
                  </p>
                  <div className="mt-2 space-y-2">
                    {approval.proposed_payload.upsellActions.map((u) => (
                      <div
                        key={`${u.anchorMenuCode}-${u.upsellMenuCode}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white bg-white px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{u.title}</p>
                          <p className="text-[11px] text-slate-500">
                            Anchor {u.anchorMenuCode} → Upsell {u.upsellMenuCode} · Max {u.maxQuota}/day
                          </p>
                        </div>
                        <span className="shrink-0 rounded-md bg-[#EEF5FF] px-2.5 py-1 font-semibold tabular-nums text-[#043FA5]">
                          +{formatRp(u.promoPriceRp)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
              {projection?.mode === 'MODE_2_OVERSTOCK' && (() => {
                const channelSafety =
                  projection.channelSafety ??
                  evaluateChannelPromoSafetyLocal({
                    promoPriceRp: projection.promoPriceRp,
                    fullHppRp: projection.fullHppRp,
                    incrementalNewCostRp: projection.incrementalNewCostRp,
                  });
                return (
                  <div className="mt-3 rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">
                      Channel Margin Safety (at {formatRp(projection.promoPriceRp)})
                    </p>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {channelSafety.map((ch) => (
                        <div
                          key={ch.channel}
                          className={cn(
                            'rounded-lg border px-2.5 py-2 text-[11px] tabular-nums',
                            ch.status === 'SAFE'
                              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                              : ch.status === 'CLEARANCE_ONLY'
                                ? 'border-amber-200 bg-amber-50/70 text-amber-900'
                                : 'border-rose-200 bg-rose-50/70 text-rose-900'
                          )}
                        >
                          <p className="font-semibold">
                            {formatSalesChannel(ch.channel)}{' '}
                            <span className="font-normal opacity-75">
                              {ch.commissionRatePct}%
                            </span>
                          </p>
                          <p className="mt-0.5 text-[10.5px]">
                            Net {formatRp(ch.netPriceRp)}
                          </p>
                          <p className="mt-0.5 text-[10px] font-semibold">
                            {ch.status === 'SAFE'
                              ? 'Safe'
                              : ch.status === 'CLEARANCE_ONLY'
                                ? 'Clearance Only'
                                : 'Loss Risk · Avoid'}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
              {approval.proposed_payload.purchaseOrderDraft && (
                <div className="mt-3 rounded-xl border border-[#9EC1EB]/70 bg-[#F4F7FC] p-3 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#043FA5]">
                      Draf PO Restok: {approval.proposed_payload.purchaseOrderDraft.ingredientName}
                    </span>
                    <span className="font-extrabold tabular-nums text-[#043FA5]">
                      +{approval.proposed_payload.purchaseOrderDraft.recommendedOrderQty.toLocaleString('id-ID')}{' '}
                      {approval.proposed_payload.purchaseOrderDraft.unit} (est.{' '}
                      {formatRp(approval.proposed_payload.purchaseOrderDraft.estimatedCostRp)})
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-600">
                    {approval.proposed_payload.purchaseOrderDraft.supplierNote}
                  </p>
                </div>
              )}
              {approval.proposed_payload.criticAudit && (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-emerald-900">
                      Finance &amp; Risk Critic Guardrails
                    </span>
                    <span className="rounded-md border border-emerald-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-800">
                      Score {approval.proposed_payload.criticAudit.score}/100 ·{' '}
                      {approval.proposed_payload.criticAudit.verdict === 'REVISED_AND_PASS'
                        ? 'Auto-Revised'
                        : approval.proposed_payload.criticAudit.verdict === 'PASS'
                          ? 'Verified Safe'
                          : 'Needs Review'}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {approval.proposed_payload.criticAudit.checks.map((chk) => (
                      <span
                        key={chk.code}
                        title={chk.note}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold',
                          chk.passed
                            ? 'border-emerald-200 bg-white text-emerald-800'
                            : 'border-amber-200 bg-amber-50 text-amber-800'
                        )}
                      >
                        <span>{chk.passed ? '✓' : '↻'}</span>
                        <span>{chk.label}</span>
                      </span>
                    ))}
                  </div>
                  {approval.proposed_payload.criticAudit.revisionsApplied.length > 0 && (
                    <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-emerald-900">
                      {approval.proposed_payload.criticAudit.revisionsApplied.map((rev, i) => (
                        <li key={i}>{rev}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>

            {isNonTrafficDriverMode1 && (
              <div className="flex items-start gap-3 rounded-2xl border border-[#C7DCFA] bg-[#EEF5FF] p-4 text-[#043FA5]">
                <Info className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold">
                    Non-Traffic Driver · Upsell Tool Skipped
                  </p>
                  <p className="mt-0.5 text-xs text-slate-700">
                    Direct price adjustments or voucher removal are safe to apply on this item.
                  </p>
                </div>
              </div>
            )}

            <section className="rounded-[16px] border border-slate-200/80 bg-white p-5">
              <button
                type="button"
                onClick={() => setTraceOpenMobile((v) => !v)}
                className="flex w-full items-center justify-between gap-2 text-left lg:pointer-events-none"
              >
                <div>
                  <h3 className="text-[14px] font-semibold text-slate-900">
                    1. Analysis Step Trace ({run.trace.length} steps)
                  </h3>
                  <p className="text-[12px] text-slate-500">
                    Every finding is computed deterministically from your store data and stock ledger.
                  </p>
                </div>
                <span className="text-slate-400 lg:hidden">
                  {traceOpenMobile ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                </span>
              </button>

              <div className={cn('mt-4', traceOpenMobile ? 'block' : 'hidden lg:block')}>
                <TraceAccordionList trace={run.trace} />
              </div>
            </section>

            {!isNonTrafficDriverMode1 && (
              <section className="rounded-[16px] border border-slate-200/80 bg-white p-5">
                <button
                  type="button"
                  onClick={() => setRejectedOpenMobile((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 text-left lg:pointer-events-none"
                >
                  <div>
                    <h3 className="text-[14px] font-semibold text-slate-900">
                      2. Rejected Candidates ({approval.rejected_candidates.length})
                    </h3>
                    <p className="text-[12px] text-slate-500">
                      Filtered out by anti-cannibalization and margin floor rules.
                    </p>
                  </div>
                  <span className="text-slate-400 lg:hidden">
                    {rejectedOpenMobile ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                  </span>
                </button>

                <div className={cn('mt-3 space-y-2.5', rejectedOpenMobile ? 'block' : 'hidden lg:block')}>
                  {approval.rejected_candidates.length === 0 ? (
                    <p className="rounded-xl border border-slate-200/80 bg-[#F8FAFC] p-3.5 text-xs text-slate-500">
                      No candidates were rejected in this run.
                    </p>
                  ) : (
                    approval.rejected_candidates.map((cand) => (
                      <div
                        key={`${cand.code}-${cand.reason}`}
                        className="rounded-xl border border-red-200 bg-red-50/60 p-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="flex items-center gap-1.5 text-sm font-bold text-red-950">
                            <Ban className="h-4 w-4 shrink-0 text-red-700" />
                            <span>{cand.name}</span>
                          </p>
                          <span className="rounded-full border border-red-200 bg-white px-2.5 py-0.5 text-[10px] font-bold text-red-700">
                            {REJECTION_REASON_LABELS[cand.reason] ?? cand.reason}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-red-900/80">{cand.explanation}</p>
                      </div>
                    ))
                  )}
                </div>
              </section>
            )}
          </div>

          {/* Right Column, sticky aligned to top while scrolling 8-step trace */}
          <div className="space-y-4 lg:col-span-5 lg:self-start">
            <div className="space-y-4 lg:sticky lg:top-6">
              {projection && (
                <section className="rounded-[16px] border border-slate-200/80 bg-white p-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-[14px] font-medium text-[#041319]">
                      3. Before vs. After Projection
                    </h3>
                    <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10.5px] font-medium text-amber-800">
                      Simulated Scenarios
                    </span>
                  </div>

                  <div className="mt-3 h-44 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={chartData} margin={{ top: 10, right: 6, left: -12, bottom: 0 }}>
                        <CartesianGrid stroke="#e2e8f0" strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 10, fill: '#64748b' }} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} axisLine={false} tickLine={false} />
                        <ReferenceLine y={0} stroke="#CBD5E1" />
                        <Tooltip content={<ProjectionTooltip />} />
                        <Bar dataKey="value" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                          {chartData.map((entry, idx) => (
                            <Cell key={idx} fill={entry.fill} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

                  <div className="mt-3 overflow-hidden rounded-xl border border-slate-200/80">
                    <table className="w-full text-xs tabular-nums">
                      <thead className="bg-[#FAFBFD] text-[11px] text-[#797C86]">
                        <tr>
                          <th className="px-3 py-2 text-left font-medium">Scenario</th>
                          <th className="px-3 py-2 text-right font-medium">Net Profit</th>
                          <th className="px-3 py-2 text-right font-medium">Delta</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {projection.mode === 'MODE_2_OVERSTOCK'
                          ? projection.scenarios.map((s) => (
                              <tr key={s.key}>
                                <td className="px-3 py-2 font-medium text-[#041319]">
                                  {s.conversionRatePct}% ({s.soldPortions} servings)
                                </td>
                                <td className="px-3 py-2 text-right font-semibold text-[#041319]">
                                  {formatRp(s.totalNetProfitRp)}
                                </td>
                                <td
                                  className={cn(
                                    'px-3 py-2 text-right font-semibold',
                                    s.deltaVsBeforeRp >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                  )}
                                >
                                  {formatSignedRp(s.deltaVsBeforeRp)}
                                </td>
                              </tr>
                            ))
                          : projection.scenarios.map((s) => (
                              <tr key={s.key}>
                                <td className="px-3 py-2 font-medium text-[#041319]">{s.label}</td>
                                <td className="px-3 py-2 text-right font-semibold text-[#041319]">
                                  {formatRp(s.projectedNetProfitRp)}
                                </td>
                                <td
                                  className={cn(
                                    'px-3 py-2 text-right font-semibold',
                                    s.deltaVsBeforeRp >= 0 ? 'text-emerald-700' : 'text-rose-600'
                                  )}
                                >
                                  {formatSignedRp(s.deltaVsBeforeRp)} ({formatPct(s.deltaVsBeforePct)})
                                </td>
                              </tr>
                            ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}

              {(isMode2StockCheck || approval.proposed_max_quota !== null) && (
                <section className="space-y-4 rounded-[16px] border border-slate-200/80 bg-white p-5">
                  <h3 className="text-[14px] font-medium text-[#041319]">
                    4. Physical Stock Check &amp; Quota
                  </h3>

                  {projection?.mode === 'MODE_2_OVERSTOCK' && projection.stockProtection && (
                    <div className="space-y-2 rounded-xl border border-[#C7DCFA] bg-[#EEF5FF]/70 p-3">
                      <p className="text-[11px] font-semibold text-[#043FA5]">
                        Protected Shared Stock · {projection.stockProtection.ingredientName}
                      </p>
                      <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                        <div className="rounded-lg bg-white px-2 py-1.5">
                          <p className="text-[10px] text-slate-500">Total Usable</p>
                          <p className="text-xs font-semibold text-slate-900">
                            {formatQty(
                              projection.stockProtection.totalUsableQty,
                              projection.stockProtection.unit
                            )}
                          </p>
                        </div>
                        <div className="rounded-lg bg-white px-2 py-1.5">
                          <p className="text-[10px] text-slate-500">Locked</p>
                          <p className="text-xs font-semibold text-[#043FA5]">
                            {formatQty(
                              projection.stockProtection.reservedForPriorityMenusQty,
                              projection.stockProtection.unit
                            )}
                          </p>
                        </div>
                        <div className="rounded-lg bg-white px-2 py-1.5">
                          <p className="text-[10px] text-slate-500">Safe Surplus</p>
                          <p className="text-xs font-semibold text-emerald-700">
                            {formatQty(
                              projection.stockProtection.safeClearanceSurplusQty,
                              projection.stockProtection.unit
                            )}
                          </p>
                        </div>
                      </div>
                      {projection.stockProtection.protectedMenuNames.length > 0 && (
                        <p className="text-[10.5px] text-slate-600">
                          Reserved for:{' '}
                          <span className="font-medium text-slate-800">
                            {projection.stockProtection.protectedMenuNames.join(', ')}
                          </span>
                        </p>
                      )}
                    </div>
                  )}

                  {isMode2StockCheck && (
                    <div>
                      <label
                        htmlFor="hitl-physical-stock"
                        className="flex items-center gap-1.5 text-[12px] font-medium text-[#45474D]"
                      >
                        <ThermometerSnowflake className="h-4 w-4 text-[#043FA5]" />
                        Verify physical stock of {targetRadar?.name ?? approval.target_ingredient_code} ({stockUnitLabel})
                      </label>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!isPending}
                          onClick={() => setPhysicalStockL((v) => Math.max(0, Math.round((v - 1) * 10) / 10))}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#041319] hover:bg-slate-50 disabled:opacity-40"
                          aria-label="Decrease stock"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          id="hitl-physical-stock"
                          name="physicalStock"
                          type="number"
                          step="0.1"
                          min="0"
                          disabled={!isPending}
                          value={physicalStockL}
                          onChange={(e) => setPhysicalStockL(Math.max(0, Number(e.target.value)))}
                          className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-[#FAFBFD] text-center text-base font-semibold tabular-nums text-[#041319] focus:border-[#043FA5] focus:bg-white focus:outline-none disabled:opacity-60"
                        />
                        <button
                          type="button"
                          disabled={!isPending}
                          onClick={() => setPhysicalStockL((v) => Math.round((v + 1) * 10) / 10)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-[#041319] hover:bg-slate-50 disabled:opacity-40"
                          aria-label="Increase stock"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                      {stockInsufficient && isPending && (
                        <div className="mt-2 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs font-medium text-rose-700">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>Physical stock is insufficient for an overstock promo. Approval locked.</span>
                        </div>
                      )}
                    </div>
                  )}

                  {approval.proposed_max_quota !== null && (
                    <div>
                      <div className="flex items-center justify-between text-[12px]">
                        <label htmlFor="hitl-daily-quota" className="font-medium text-[#45474D]">
                          Daily promo quota
                        </label>
                        <span className="tabular-nums text-[#797C86]">
                          Suggested: {approval.proposed_max_quota}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!isPending}
                          onClick={() => setQuotaValue((q) => Math.max(1, q - 5))}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40"
                          aria-label="Decrease quota"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          id="hitl-daily-quota"
                          name="dailyQuota"
                          type="number"
                          min="1"
                          max="1000"
                          disabled={!isPending}
                          value={quotaValue}
                          onChange={(e) => setQuotaValue(Math.max(1, Math.round(Number(e.target.value))))}
                          className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-[#FAFBFD] text-center text-base font-semibold tabular-nums text-[#041319] focus:border-[#043FA5] focus:bg-white focus:outline-none disabled:opacity-60"
                        />
                        <button
                          type="button"
                          disabled={!isPending}
                          onClick={() => setQuotaValue((q) => Math.min(1000, q + 5))}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-40"
                          aria-label="Increase quota"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {isPending ? (
                <section className="hidden rounded-[16px] border border-slate-200/80 bg-white p-5 lg:block">
                  <h3 className="text-[14px] font-medium text-[#041319]">5. Owner Decision</h3>
                  <div className="mt-3">
                    <label
                      htmlFor="nalaris-webhook"
                      className="block text-[11.5px] font-medium text-slate-500"
                    >
                      Outbound Webhook (optional, Discord / Slack / n8n HTTPS)
                    </label>
                    <input
                      id="nalaris-webhook"
                      name="webhookUrl"
                      type="url"
                      value={webhookUrl}
                      onChange={(e) => saveWebhookUrl(e.target.value)}
                      placeholder="https://discord.com/api/webhooks/..."
                      className="mt-1.5 h-10 w-full rounded-[10px] border border-slate-200 bg-[#F8FAFC] px-3 font-mono text-[11px] text-slate-900 placeholder:text-slate-400 focus:border-[#043FA5] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div className="mt-3.5 space-y-2.5">
                    <button
                      type="button"
                      disabled={stockInsufficient || decisionMutation.isPending}
                      onClick={() =>
                        decisionMutation.mutate({
                          decision: 'APPROVE',
                          physical_stock_confirmed: isMode2StockCheck ? physicalStockL : undefined,
                          webhook_url: webhookUrl.trim() || undefined,
                        })
                      }
                      className="flex h-11 w-full items-center justify-center gap-2 rounded-[11px] bg-[#043FA5] px-4 text-[13.5px] font-medium text-white transition hover:bg-[#033285] disabled:opacity-45"
                    >
                      {decisionMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      <span>Approve &amp; Publish</span>
                    </button>

                    {approval.proposed_max_quota !== null && (
                      <button
                        type="button"
                        disabled={stockInsufficient || decisionMutation.isPending}
                        onClick={() =>
                          decisionMutation.mutate({
                            decision: 'MODIFY_APPROVE',
                            physical_stock_confirmed: isMode2StockCheck ? physicalStockL : undefined,
                            modified_max_quota: quotaValue,
                            webhook_url: webhookUrl.trim() || undefined,
                          })
                        }
                        className="flex h-10 w-full items-center justify-center rounded-[11px] border border-[#043FA5] bg-[#EEF5FF] px-4 text-[12.5px] font-medium text-[#043FA5] transition hover:bg-[#043FA5] hover:text-white disabled:opacity-45"
                      >
                        Modify &amp; Approve (Quota {quotaValue})
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={decisionMutation.isPending}
                      onClick={() => setRejectModalOpen(true)}
                      className="flex h-10 w-full items-center justify-center gap-2 rounded-[11px] border border-rose-200 bg-white px-4 text-[12.5px] font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-45"
                    >
                      <XCircle className="h-4 w-4" />
                      <span>Reject &amp; Re-plan</span>
                    </button>
                  </div>
                </section>
              ) : (
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                  <div className="flex items-start gap-2.5">
                    {approval.status === 'REJECTED' ? (
                      <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {APPROVAL_STATUS_META[approval.status].label}
                      </p>
                      {approval.rejection_reason && (
                        <p className="mt-1 text-xs text-slate-600">
                          Reason: {approval.rejection_reason}
                        </p>
                      )}
                      {approval.modified_max_quota && (
                        <p className="mt-1 text-xs tabular-nums text-slate-600">
                          Final quota: {approval.modified_max_quota} (suggested {approval.proposed_max_quota})
                        </p>
                      )}
                    </div>
                  </div>
                  {approval.status !== 'REJECTED' && (
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      {store && (
                        <a
                          href={`/toko/${store.slug}`}
                          target="_blank"
                          rel="noreferrer"
                          className="flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-[#043FA5] px-3 text-xs font-medium text-white hover:bg-[#033285]"
                        >
                          <ShoppingBag className="h-4 w-4" />
                          <span>Open Storefront</span>
                        </a>
                      )}
                      <Link
                        to={`/evaluations?approvalId=${approval.id}`}
                        className="flex h-10 items-center justify-center rounded-[10px] border border-slate-200 bg-white px-3 text-xs font-medium text-[#043FA5] hover:bg-[#EEF5FF]"
                      >
                        Day+3 Evaluation
                      </Link>
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Sticky Bottom Decision Bar */}
      {isPending && approval && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 p-3 backdrop-blur-sm lg:hidden">
          <div className="flex gap-2">
            <button
              type="button"
              disabled={decisionMutation.isPending}
              onClick={() => setRejectModalOpen(true)}
              className="flex h-11 items-center justify-center rounded-[10px] border border-rose-200 bg-white px-3.5 text-xs font-medium text-rose-600"
            >
              Reject
            </button>
            <button
              type="button"
              disabled={stockInsufficient || decisionMutation.isPending}
              onClick={() =>
                decisionMutation.mutate({
                  decision: 'APPROVE',
                  physical_stock_confirmed: isMode2StockCheck ? physicalStockL : undefined,
                })
              }
              className="flex h-11 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[#043FA5] px-4 text-xs font-medium text-white disabled:opacity-45"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>Approve &amp; Publish</span>
            </button>
          </div>
        </div>
      )}

      {/* Reject & Re-plan Modal */}
      {rejectModalOpen && approval && (
        <div className="animate-backdrop fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
          <div className="animate-sheet w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-semibold text-slate-900">Reject Recommendation</h2>
              <button
                type="button"
                onClick={() => setRejectModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-700">
                  Rejection reason (required)
                </label>
                <textarea
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => {
                    setRejectReason(e.target.value);
                    if (rejectError) setRejectError(null);
                  }}
                  placeholder="e.g. Complementary ingredient stock is running low this week"
                  className="mt-1.5 w-full rounded-xl border border-slate-200 bg-[#F8FAFC] p-3 text-sm text-slate-900 focus:border-[#043FA5] focus:bg-white focus:outline-none"
                />
                {rejectError && <p className="mt-1 text-xs font-medium text-rose-600">{rejectError}</p>}
              </div>

              {approval.proposed_payload.upsellActions.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-700">Exclude menus during re-plan</p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {approval.proposed_payload.upsellActions.map((u) => {
                      const active = excludedCodes.includes(u.upsellMenuCode);
                      return (
                        <button
                          key={u.upsellMenuCode}
                          type="button"
                          onClick={() => toggleExcludeCode(u.upsellMenuCode)}
                          className={cn(
                            'rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                            active
                              ? 'border-red-300 bg-red-100 text-red-800'
                              : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                          )}
                        >
                          {active ? 'Dikecualikan: ' : ''}{u.upsellMenuCode}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={decisionMutation.isPending}
                onClick={() => handleRejectSubmit(false)}
                className="min-h-[42px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
              >
                Reject Saja
              </button>
              <button
                type="button"
                disabled={decisionMutation.isPending}
                onClick={() => handleRejectSubmit(true)}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-red-700 px-3 text-xs font-bold text-white hover:bg-red-800"
              >
                {decisionMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Reject &amp; Re-plan</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
