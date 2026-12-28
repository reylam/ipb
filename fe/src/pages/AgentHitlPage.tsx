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
    <div className="rounded-xl border border-[#D5C7BA]/60 bg-white px-3 py-2 shadow-lg">
      <p className="text-[11px] font-semibold text-slate-600">{row.label}</p>
      <p className="text-sm font-bold tabular-nums text-slate-900">
        {formatRp(row.value)}
      </p>
      {row.delta !== undefined && row.delta !== 0 && (
        <p className="text-[11px] font-semibold tabular-nums text-[#7C5649]">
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
  usedFallback = false,
}: {
  trace: AgentRunDetailResponse['trace'];
  usedFallback?: boolean;
}) {
  return (
    <div className="space-y-3">
      {usedFallback && (
        <p className="rounded-lg border border-[#E4DFD3] bg-[#FAF8F1] px-3 py-2 text-xs text-[#6B5E56]">
          Ringkasan disusun langsung dari perhitungan data toko.
        </p>
      )}
      <ol className="relative space-y-3 border-l-2 border-[#DFD3C8] pl-4">
        {trace.map((step) => (
          <li key={step.stepOrder} className="relative">
            <span className="absolute -left-[25px] top-0.5 flex h-5 w-5 items-center justify-center rounded-full border-2 border-white bg-[#7C5649] text-[10px] font-bold text-white tabular-nums">
              {step.stepOrder}
            </span>
            <div className="rounded-xl border border-[#E4DFD3] bg-[#FAF8F1] p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#2B211C]">
                  {sanitizeDisplayText(step.traceTitle)}
                </p>
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] text-[#6B5E56] border border-[#E4DFD3]">
                    {step.toolName}
                  </span>
                  <span className="rounded bg-[#EEF2E7] px-1.5 py-0.5 text-[10px] font-semibold text-[#3F4D34]">
                    Selesai
                  </span>
                </div>
              </div>
              <ul className="mt-2 space-y-1 text-xs text-[#6B5E56]">
                {step.traceFacts.map((fact, idx) => (
                  <li key={idx} className="flex items-start gap-1.5">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#ADBB9A]" />
                    <span className="tabular-nums">{sanitizeDisplayText(fact)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 border-t border-[#E4DFD3] pt-1.5 text-[11px] leading-relaxed text-[#6B5E56]">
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

  const [traceOpen, setTraceOpen] = useState(false);
  const [channelOpen, setChannelOpen] = useState(false);
  const [projectionOpen, setProjectionOpen] = useState(false);
  const [rejectedOpen, setRejectedOpen] = useState(false);
  const [poOpen, setPoOpen] = useState(false);
  const [webhookOpen, setWebhookOpen] = useState(false);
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
  const stockUnitDivisor =
    targetRadar?.unit === 'ml' || targetRadar?.unit === 'g' ? 1000 : 1;
  const dailyUsageL = targetRadar
    ? Math.round((targetRadar.avgDailyUsage / stockUnitDivisor) * 10) / 10
    : 0;

  useEffect(() => {
    if (!approval) return;
    if (approval.physical_stock_confirmed !== null) {
      setPhysicalStockL(Math.round(approval.physical_stock_confirmed * 100) / 100);
    } else if (targetRadar) {
      const val = targetRadar.usableQty / stockUnitDivisor;
      setPhysicalStockL(
        stockUnitDivisor === 1 ? Math.round(val) : Math.round(val * 10) / 10
      );
    }
    setQuotaValue(approval.modified_max_quota ?? approval.proposed_max_quota ?? 40);
    setExcludedCodes([]);
    setRejectReason('');
    setRejectError(null);
  }, [approval?.id, targetRadar?.usableQty, stockUnitDivisor]);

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
            title: 'Rencana sebelumnya ditolak',
            description: 'Strategi AI menyusun rencana alternatif baru.',
          });
          navigate(`/agent/${res.replan_run_id}`);
        } else {
          pushToast({
            variant: 'warning',
            title: 'Draf ditolak',
            description: 'Halaman pembeli (Storefront) tidak berubah.',
          });
        }
        return;
      }

      const webhookNote = res.webhook_dispatch
        ? res.webhook_dispatch.sent
          ? ` Notifikasi webhook terkirim ke ${res.webhook_dispatch.target_host}.`
          : ' Notifikasi webhook gagal dikirim, tetapi perubahan toko tetap tersimpan aman.'
        : '';

      pushToast({
        variant: 'success',
        title:
          vars.decision === 'MODIFY_APPROVE'
            ? `Disetujui dengan perubahan (kuota ${res.modified_max_quota})`
            : 'Disetujui & aktif di toko',
        description: `Perubahan sudah langsung tampil di Storefront.${webhookNote}`,
      });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Gagal menyimpan keputusan.';
      if (rejectModalOpen) setRejectError(msg);
      pushToast({ variant: 'error', title: 'Keputusan gagal', description: msg });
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
        description: 'Kondisi awal toko telah kembali bersih.',
      });
      navigate('/dashboard');
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Gagal mengatur ulang data contoh',
        description: err instanceof ApiError ? err.message : 'Silakan coba lagi.',
      });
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
                ? '#7C5649'
                : '#ADBB9A',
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
              ? '#7C5649'
              : '#ADBB9A',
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

  const allRuns = runsQuery.data?.runs ?? [];
  const groupedRuns = useMemo(() => {
    const byId = new Map(allRuns.map((r) => [r.run_id, r]));
    const getRootId = (runId: string): string => {
      let current = runId;
      const visited = new Set<string>([current]);
      while (true) {
        const node = byId.get(current);
        const parentId = node?.parent_run_id;
        if (!parentId || !byId.has(parentId) || visited.has(parentId)) break;
        visited.add(parentId);
        current = parentId;
      }
      return current;
    };

    const groupsMap = new Map<string, typeof allRuns>();
    for (const item of allRuns) {
      const rootId = getRootId(item.run_id);
      const list = groupsMap.get(rootId) ?? [];
      list.push(item);
      groupsMap.set(rootId, list);
    }

    const groups = Array.from(groupsMap.entries()).map(([rootId, items]) => {
      const ordered = [...items].sort(
        (a, b) => new Date(a.started_at).getTime() - new Date(b.started_at).getTime()
      );
      const latest = ordered[ordered.length - 1]!;
      return { rootId, versions: ordered, latest };
    });

    groups.sort(
      (a, b) =>
        new Date(b.latest.started_at).getTime() -
        new Date(a.latest.started_at).getTime()
    );
    return groups.slice(0, 6);
  }, [allRuns]);

  const activeGroup = useMemo(
    () => groupedRuns.find((g) => g.versions.some((v) => v.run_id === activeRunId)) ?? null,
    [groupedRuns, activeRunId]
  );

  const menuNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of overviewQuery.data?.menu_matrix.items ?? []) {
      map.set(item.code, item.name);
    }
    return map;
  }, [overviewQuery.data?.menu_matrix.items]);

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
          className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-[#7C5649] px-5 text-xs font-medium text-white hover:bg-[#634237]"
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
      setRejectError('Mohon isi alasan penolakan (minimal 3 karakter).');
      return;
    }
    setRejectError(null);
    const autoExcluded =
      triggerReplan && excludedCodes.length === 0
        ? (approval?.proposed_payload.upsellActions ?? []).map((u) => u.upsellMenuCode)
        : excludedCodes;
    decisionMutation.mutate({
      decision: 'REJECT',
      rejection_reason: trimmed,
      trigger_replan: triggerReplan,
      excluded_menu_codes: autoExcluded,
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
              <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#2B211C]">
                Strategi AI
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
                <span className="rounded-md border border-[#DFD3C8] bg-[#F2ECE7] px-2.5 py-0.5 text-[11px] font-medium text-[#7C5649]">
                  Rencana ulang
                </span>
              )}
            </div>
            <p className="mt-1 truncate text-[13px] text-[#6B5E56]">
              Pemicu: “{sanitizeDisplayText(run.trigger_text)}”
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={resetMutation.isPending}
              onClick={() => resetMutation.mutate()}
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-[#E4DFD3] bg-white px-3.5 text-[12.5px] font-medium text-[#6B5E56] transition hover:border-[#7C5649] hover:text-[#7C5649] disabled:opacity-50"
            >
              <RotateCcw className={cn('h-3.5 w-3.5', resetMutation.isPending && 'animate-spin')} />
              <span>Atur ulang data contoh</span>
            </button>
            <Link
              to="/dashboard"
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-[#DFD3C8] bg-[#F2ECE7] px-3.5 text-[12.5px] font-medium text-[#7C5649] transition hover:bg-[#7C5649] hover:text-white"
            >
              <span>Investigasi Baru</span>
            </Link>
          </div>
        </div>

        {groupedRuns.length > 0 && (
          <div className="space-y-2">
            {(groupedRuns.length > 1 || (activeGroup && activeGroup.versions.length > 1)) && (
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <span className="shrink-0 pr-1 text-[11px] font-medium text-[#8A7D74]">
                  Riwayat:
                </span>
                {groupedRuns.map((group) => {
                  const isActiveGroup = group.versions.some((v) => v.run_id === activeRunId);
                  const modeLabel =
                    group.latest.mode === 'MODE_2_OVERSTOCK'
                      ? 'Stok Berlebih'
                      : group.latest.mode === 'MODE_3_READONLY_QUERY'
                        ? 'Cek Cepat'
                        : 'Kenaikan Biaya';
                  const revCount = group.versions.length;
                  const shortStatus = group.latest.approval_status
                    ? APPROVAL_STATUS_META[group.latest.approval_status].label
                    : RUN_STATUS_META[group.latest.status].label;
                  return (
                    <button
                      key={group.rootId}
                      type="button"
                      onClick={() => navigate(`/agent/${group.latest.run_id}`)}
                      className={cn(
                        'min-h-[34px] shrink-0 rounded-full border px-3 text-[11px] font-semibold transition',
                        isActiveGroup
                          ? 'border-[#7C5649] bg-[#7C5649] text-white'
                          : 'border-[#E4DFD3] bg-white text-[#6B5E56] hover:bg-[#FAF8F1]'
                      )}
                    >
                      {modeLabel}
                      {revCount > 1 ? ` · ${revCount} revisi` : ` · ${shortStatus}`}
                    </button>
                  );
                })}
              </div>
            )}

            {activeGroup && activeGroup.versions.length > 1 && (
              <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
                <span className="shrink-0 pr-1 text-[11px] font-medium text-[#8A7D74]">
                  Revisi:
                </span>
                {activeGroup.versions.map((ver, idx) => {
                  const isCurrent = ver.run_id === activeRunId;
                  const statusShort =
                    ver.approval_status === 'REJECTED'
                      ? 'Ditolak'
                      : ver.approval_status === 'APPROVED'
                        ? 'Disetujui'
                        : ver.approval_status === 'MODIFIED_APPROVED'
                          ? 'Diubah & Disetujui'
                          : ver.approval_status === 'PENDING_APPROVAL'
                            ? 'Menunggu'
                            : RUN_STATUS_META[ver.status].label;
                  return (
                    <div key={ver.run_id} className="flex shrink-0 items-center gap-1.5">
                      {idx > 0 && (
                        <span className="text-[11px] text-[#B5A99F]">→</span>
                      )}
                      <button
                        type="button"
                        onClick={() => navigate(`/agent/${ver.run_id}`)}
                        className={cn(
                          'min-h-[28px] rounded-md border px-2.5 text-[11px] font-medium transition',
                          isCurrent
                            ? 'border-[#7C5649] bg-[#F2ECE7] font-semibold text-[#7C5649]'
                            : 'border-[#E4DFD3] bg-white text-[#6B5E56] hover:bg-[#FAF8F1]'
                        )}
                      >
                        v{idx + 1} ({statusShort})
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {run.status === 'COMPLETED_READONLY' || !approval ? (
        <div className="space-y-4">
          <div className="rounded-2xl border border-[#DFD3C8] bg-[#F2ECE7] p-5">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#7C5649]">
                <Eye className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-[#7C5649]">
                  Analisis Baca Saja · Halaman Toko Tidak Berubah
                </p>
                <p className="mt-1.5 text-sm font-medium leading-relaxed text-[#2B211C]">
                  {run.summary_text ?? 'Pertanyaan dijawab tanpa membuat draf promo.'}
                </p>
              </div>
            </div>
          </div>

          {run.trace.length > 0 && (
            <section className="rounded-2xl border border-[#E4DFD3] bg-white p-5">
              <h2 className="mb-3 text-sm font-bold text-[#7C5649]">
                Jejak Analisis Agen ({run.trace.length} langkah)
              </h2>
              <TraceAccordionList trace={run.trace} usedFallback={run.used_fallback} />
            </section>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 lg:gap-6">
          {/* Mobile Hero Impact Card */}
          <div className="rounded-2xl bg-gradient-to-br from-[#7C5649] to-[#5F3F35] p-4 text-white lg:hidden">
            <div className="flex items-center justify-between gap-2">
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[10px] font-bold">
                Data Simulasi
              </span>
              <span className="text-[11px] text-white/85">{heroLabel}</span>
            </div>
            <p className="mt-2 text-2xl font-extrabold tabular-nums">
              {formatSignedRp(heroDeltaRp)}
            </p>
            <p className="mt-1 text-xs font-medium text-white/90">
              {approval.proposed_payload.headline}
            </p>
          </div>

          {/* Left Column (Primary Layer + Collapsed 1-Click Details) */}
          <div className="space-y-4 lg:col-span-7">
            <section className="hidden rounded-2xl border border-[#E4DFD3] bg-white p-5 lg:block">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-[#7C5649]">
                    {run.mode === 'MODE_2_OVERSTOCK'
                      ? 'Penyelamatan Stok Berlebih'
                      : 'Kenaikan Biaya & Kebocoran Margin'}
                  </p>
                  <h2 className="mt-1 text-lg font-bold text-[#2B211C]">
                    {approval.proposed_payload.headline}
                  </h2>
                </div>
                {approval.proposed_payload.promoAction && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#DFD3C8] bg-[#F2ECE7] px-2.5 py-1 text-[11px] font-semibold text-[#7C5649]">
                    <Clock className="h-3.5 w-3.5" />
                    {formatHourRange(
                      approval.proposed_payload.promoAction.activeStartHour,
                      approval.proposed_payload.promoAction.activeEndHour
                    )}
                  </span>
                )}
              </div>
              <p className="mt-2 text-xs leading-relaxed text-[#6B5E56]">
                {approval.proposed_payload.businessSummary}
              </p>

              {/* Primary Impact Strip */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4DFD3] bg-[#FAF8F1] px-4 py-3.5">
                <div>
                  <p
                    className={cn(
                      'text-2xl font-bold tabular-nums',
                      heroDeltaRp >= 0 ? 'text-emerald-600' : 'text-red-600'
                    )}
                  >
                    {formatSignedRp(heroDeltaRp)}
                  </p>
                  <p className="mt-0.5 text-[11.5px] text-[#6B5E56]">
                    Estimasi tambahan laba · {heroLabel}
                  </p>
                </div>
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700">
                  Data Simulasi
                </span>
              </div>

              {approval.proposed_payload.upsellActions.length > 0 && (
                <div className="mt-3 rounded-xl border border-[#DFD3C8] bg-[#F2ECE7]/70 p-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-[#7C5649]">
                    Usulan Penawaran Tambahan ({approval.proposed_payload.upsellActions.length})
                  </p>
                  <div className="mt-2 space-y-2">
                    {approval.proposed_payload.upsellActions.map((u) => (
                      <div
                        key={`${u.anchorMenuCode}-${u.upsellMenuCode}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white bg-white px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-[#2B211C]">{u.title}</p>
                          <p className="text-[11px] text-[#6B5E56]">
                            Menu utama {u.anchorMenuCode} ke {u.upsellMenuCode} · Maks {u.maxQuota}/hari
                          </p>
                        </div>
                        <span className="shrink-0 rounded-md bg-[#F2ECE7] px-2.5 py-1 font-semibold tabular-nums text-[#7C5649]">
                          +{formatRp(u.promoPriceRp)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {approval.proposed_payload.criticAudit && (
                <div className="mt-3 rounded-xl border border-[#ADBB9A] bg-[#EEF2E7]/70 p-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#3F4D34]">
                      Ringkasan Pemeriksaan Keamanan
                    </span>
                    <span className="rounded-md border border-[#ADBB9A] bg-white px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#3F4D34]">
                      {approval.proposed_payload.criticAudit.checks.filter((c) => c.passed).length}/
                      {approval.proposed_payload.criticAudit.checks.length} Lolos · Skor{' '}
                      {approval.proposed_payload.criticAudit.score}/100
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {approval.proposed_payload.criticAudit.checks.map((chk) => (
                      <span
                        key={chk.code}
                        title={chk.note}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-semibold',
                          chk.passed
                            ? 'border-[#ADBB9A] bg-white text-[#3F4D34]'
                            : 'border-amber-200 bg-amber-50 text-amber-700'
                        )}
                      >
                        <span>{chk.passed ? '✓' : '↻'}</span>
                        <span>{chk.label}</span>
                      </span>
                    ))}
                  </div>
                  {approval.proposed_payload.criticAudit.revisionsApplied.length > 0 && (
                    <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[11px] text-[#3F4D34]">
                      {approval.proposed_payload.criticAudit.revisionsApplied.map((rev, i) => (
                        <li key={i}>{rev}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>

            {/* Primary Layer: Shared Stock (MODE_2_OVERSTOCK only) */}
            {projection?.mode === 'MODE_2_OVERSTOCK' && projection.stockProtection && (
              <section className="space-y-2.5 rounded-2xl border border-[#DFD3C8] bg-white p-5">
                <div>
                  <h3 className="text-[14px] font-semibold text-[#2B211C]">
                    Stok Bahan Bersama · {projection.stockProtection.ingredientName}
                  </h3>
                  <p className="text-[11.5px] text-[#6B5E56]">
                    Menjaga kebutuhan menu utama agar tidak ikut terpakai untuk promo.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-2.5 text-center tabular-nums">
                  <div className="rounded-xl border border-[#E4DFD3] bg-[#FAF8F1] px-2.5 py-2.5">
                    <p className="text-[10.5px] text-[#6B5E56]">Stok Layak Pakai</p>
                    <p className="mt-0.5 text-sm font-bold text-[#2B211C]">
                      {formatQty(
                        projection.stockProtection.totalUsableQty,
                        projection.stockProtection.unit
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E4DFD3] bg-[#FAF8F1] px-2.5 py-2.5">
                    <p className="text-[10.5px] text-[#6B5E56]">Terkunci Menu Utama</p>
                    <p className="mt-0.5 text-sm font-bold text-[#7C5649]">
                      {formatQty(
                        projection.stockProtection.reservedForPriorityMenusQty,
                        projection.stockProtection.unit
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#ADBB9A] bg-[#EEF2E7] px-2.5 py-2.5">
                    <p className="text-[10.5px] text-[#3F4D34]">Surplus Aman Promo</p>
                    <p className="mt-0.5 text-sm font-bold text-emerald-600">
                      {formatQty(
                        projection.stockProtection.safeClearanceSurplusQty,
                        projection.stockProtection.unit
                      )}
                    </p>
                  </div>
                </div>
                {projection.stockProtection.protectedMenuNames.length > 0 && (
                  <p className="text-[11px] text-[#6B5E56]">
                    Dilindungi untuk:{' '}
                    <span className="font-semibold text-[#2B211C]">
                      {projection.stockProtection.protectedMenuNames.join(', ')}
                    </span>
                  </p>
                )}
              </section>
            )}

            {isNonTrafficDriverMode1 && (
              <div className="flex items-start gap-3 rounded-2xl border border-[#C9E1ED] bg-[#EBF5FA] p-4 text-[#24536B]">
                <Info className="mt-0.5 h-5 w-5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold">
                    Bukan Menu Penarik Pelanggan · Tanpa Penawaran Tambahan
                  </p>
                  <p className="mt-0.5 text-xs text-[#2B211C]">
                    Penyesuaian harga langsung atau penghentian voucer aman dilakukan untuk menu ini.
                  </p>
                </div>
              </div>
            )}

            {/* Detail Layer: All 1-click accordions closed by default */}
            <div className="pt-1">
              <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-wider text-[#8A7D74]">
                Detail Pendukung (Tertutup Default · Klik untuk Membuka)
              </p>
              <div className="space-y-2.5">
                {/* 1. Jejak Analisis Agen */}
                <section className="overflow-hidden rounded-2xl border border-[#E4DFD3] bg-white">
                  <button
                    type="button"
                    onClick={() => setTraceOpen((v) => !v)}
                    className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left transition hover:bg-[#FAF8F1]"
                  >
                    <div>
                      <h3 className="text-[13.5px] font-semibold text-[#2B211C]">
                        Jejak Analisis Agen ({run.trace.length} langkah)
                      </h3>
                      <p className="text-[11.5px] text-[#6B5E56]">
                        Urutan langkah, <i>tool</i> yang dipanggil, ringkasan hasil, dan status.
                      </p>
                    </div>
                    <span className="text-[#8A7D74]">
                      {traceOpen ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                    </span>
                  </button>
                  {traceOpen && (
                    <div className="border-t border-[#ECE8D8] px-5 py-4">
                      <TraceAccordionList trace={run.trace} usedFallback={run.used_fallback} />
                    </div>
                  )}
                </section>

                {/* 2. Keamanan Margin Lintas Kanal */}
                {projection?.mode === 'MODE_2_OVERSTOCK' && (() => {
                  const channelSafety =
                    projection.channelSafety ??
                    evaluateChannelPromoSafetyLocal({
                      promoPriceRp: projection.promoPriceRp,
                      fullHppRp: projection.fullHppRp,
                      incrementalNewCostRp: projection.incrementalNewCostRp,
                    });
                  return (
                    <section className="overflow-hidden rounded-2xl border border-[#E4DFD3] bg-white">
                      <button
                        type="button"
                        onClick={() => setChannelOpen((v) => !v)}
                        className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left transition hover:bg-[#FAF8F1]"
                      >
                        <div>
                          <h3 className="text-[13.5px] font-semibold text-[#2B211C]">
                            Keamanan Margin Lintas Kanal (4 kanal · Asumsi)
                          </h3>
                          <p className="text-[11.5px] text-[#6B5E56]">
                            Cek kelayakan harga promo {formatRp(projection.promoPriceRp)} di tiap kanal penjualan.
                          </p>
                        </div>
                        <span className="text-[#8A7D74]">
                          {channelOpen ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                        </span>
                      </button>
                      {channelOpen && (
                        <div className="border-t border-[#ECE8D8] px-5 py-4">
                          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                            {channelSafety.map((ch) => (
                              <div
                                key={ch.channel}
                                className={cn(
                                  'rounded-lg border px-2.5 py-2 text-[11px] tabular-nums',
                                  ch.status === 'SAFE'
                                    ? 'border-[#ADBB9A] bg-[#EEF2E7] text-[#3F4D34]'
                                    : ch.status === 'CLEARANCE_ONLY'
                                      ? 'border-amber-200 bg-amber-50 text-amber-800'
                                      : 'border-red-200 bg-red-50 text-red-700'
                                )}
                              >
                                <p className="font-semibold">
                                  {formatSalesChannel(ch.channel)}{' '}
                                  <span className="font-normal opacity-80">
                                    {ch.commissionRatePct}%
                                  </span>
                                </p>
                                <p className="mt-0.5 text-[10.5px]">
                                  Bersih {formatRp(ch.netPriceRp)}
                                </p>
                                <p className="mt-0.5 text-[10px] font-semibold">
                                  {ch.status === 'SAFE'
                                    ? 'Aman'
                                    : ch.status === 'CLEARANCE_ONLY'
                                      ? 'Khusus stok berlebih'
                                      : 'Risiko rugi · Hindari'}
                                </p>
                              </div>
                            ))}
                          </div>
                          <p className="mt-2 text-[11px] text-[#6B5E56]">
                            Persentase komisi kanal di atas adalah asumsi bawaan. Sesuaikan kembali di simulator <i>What-If</i> jika berbeda dari kontrak toko.
                          </p>
                        </div>
                      )}
                    </section>
                  );
                })()}

                {/* 3. Tabel & Grafik Proyeksi 3 Skenario */}
                {projection && (
                  <section className="overflow-hidden rounded-2xl border border-[#E4DFD3] bg-white">
                    <button
                      type="button"
                      onClick={() => setProjectionOpen((v) => !v)}
                      className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left transition hover:bg-[#FAF8F1]"
                    >
                      <div>
                        <h3 className="text-[13.5px] font-semibold text-[#2B211C]">
                          Tabel Proyeksi 3 Skenario (Data Simulasi)
                        </h3>
                        <p className="text-[11.5px] text-[#6B5E56]">
                          Grafik dan rincian perbandingan laba sebelum vs sesudah.
                        </p>
                      </div>
                      <span className="text-[#8A7D74]">
                        {projectionOpen ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                      </span>
                    </button>
                    {projectionOpen && (
                      <div className="border-t border-[#ECE8D8] px-5 py-4">
                        <div className="h-44 w-full">
                          <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={chartData} margin={{ top: 10, right: 6, left: -12, bottom: 0 }}>
                              <CartesianGrid stroke="#E4DFD3" strokeDasharray="3 3" vertical={false} />
                              <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#6B5E56' }} axisLine={false} tickLine={false} />
                              <YAxis tick={{ fontSize: 10, fill: '#6B5E56' }} tickFormatter={(v: number) => `${Math.round(v / 1000)}k`} axisLine={false} tickLine={false} />
                              <ReferenceLine y={0} stroke="#D5C7BA" />
                              <Tooltip content={<ProjectionTooltip />} />
                              <Bar dataKey="value" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                                {chartData.map((entry, idx) => (
                                  <Cell key={idx} fill={idx === 0 ? '#9A8E85' : idx === chartData.length - 1 ? '#7C5649' : '#ADBB9A'} />
                                ))}
                              </Bar>
                            </BarChart>
                          </ResponsiveContainer>
                        </div>
                        <div className="mt-3 overflow-hidden rounded-xl border border-[#E4DFD3]">
                          <table className="w-full text-xs tabular-nums">
                            <thead className="bg-[#FAF8F1] text-[11px] text-[#6B5E56]">
                              <tr>
                                <th className="px-3 py-2 text-left font-medium">Skenario</th>
                                <th className="px-3 py-2 text-right font-medium">Laba Bersih</th>
                                <th className="px-3 py-2 text-right font-medium">Selisih</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#ECE8D8]">
                              {projection.mode === 'MODE_2_OVERSTOCK'
                                ? projection.scenarios.map((s) => (
                                    <tr key={s.key}>
                                      <td className="px-3 py-2 font-medium text-[#2B211C]">
                                        {s.conversionRatePct}% ({s.soldPortions} porsi)
                                      </td>
                                      <td className="px-3 py-2 text-right font-semibold text-[#2B211C]">
                                        {formatRp(s.totalNetProfitRp)}
                                      </td>
                                      <td
                                        className={cn(
                                          'px-3 py-2 text-right font-semibold',
                                          s.deltaVsBeforeRp >= 0 ? 'text-emerald-600' : 'text-red-600'
                                        )}
                                      >
                                        {formatSignedRp(s.deltaVsBeforeRp)}
                                      </td>
                                    </tr>
                                  ))
                                : projection.scenarios.map((s) => (
                                    <tr key={s.key}>
                                      <td className="px-3 py-2 font-medium text-[#2B211C]">{s.label}</td>
                                      <td className="px-3 py-2 text-right font-semibold text-[#2B211C]">
                                        {formatRp(s.projectedNetProfitRp)}
                                      </td>
                                      <td
                                        className={cn(
                                          'px-3 py-2 text-right font-semibold',
                                          s.deltaVsBeforeRp >= 0 ? 'text-emerald-600' : 'text-red-600'
                                        )}
                                      >
                                        {formatSignedRp(s.deltaVsBeforeRp)} ({formatPct(s.deltaVsBeforePct)})
                                      </td>
                                    </tr>
                                  ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </section>
                )}

                {/* 4. Kandidat Ditolak */}
                {!isNonTrafficDriverMode1 && (
                  <section className="overflow-hidden rounded-2xl border border-[#E4DFD3] bg-white">
                    <button
                      type="button"
                      onClick={() => setRejectedOpen((v) => !v)}
                      className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left transition hover:bg-[#FAF8F1]"
                    >
                      <div>
                        <h3 className="text-[13.5px] font-semibold text-[#2B211C]">
                          Kandidat Ditolak ({approval.rejected_candidates.length})
                        </h3>
                        <p className="text-[11.5px] text-[#6B5E56]">
                          Menu yang disaring otomatis oleh aturan anti-kanibalisasi dan batas margin.
                        </p>
                      </div>
                      <span className="text-[#8A7D74]">
                        {rejectedOpen ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                      </span>
                    </button>
                    {rejectedOpen && (
                      <div className="space-y-2.5 border-t border-[#ECE8D8] px-5 py-4">
                        {approval.rejected_candidates.length === 0 ? (
                          <p className="rounded-xl border border-[#E4DFD3] bg-[#FAF8F1] p-3.5 text-xs text-[#6B5E56]">
                            Tidak ada kandidat yang ditolak pada analisis ini.
                          </p>
                        ) : (
                          approval.rejected_candidates.map((cand) => (
                            <div
                              key={`${cand.code}-${cand.reason}`}
                              className="rounded-xl border border-red-200 bg-red-50/60 p-3"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="flex items-center gap-1.5 text-sm font-bold text-red-900">
                                  <Ban className="h-4 w-4 shrink-0 text-red-600" />
                                  <span>{cand.name}</span>
                                </p>
                                <span className="rounded-full border border-red-200 bg-white px-2.5 py-0.5 text-[10px] font-bold text-red-600">
                                  {REJECTION_REASON_LABELS[cand.reason] ?? cand.reason}
                                </span>
                              </div>
                              <p className="mt-1 text-xs text-red-900/80">{cand.explanation}</p>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </section>
                )}

                {/* 5. Draf Pesanan Pembelian (PO) */}
                {approval.proposed_payload.purchaseOrderDraft && (
                  <section className="overflow-hidden rounded-2xl border border-[#E4DFD3] bg-white">
                    <button
                      type="button"
                      onClick={() => setPoOpen((v) => !v)}
                      className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left transition hover:bg-[#FAF8F1]"
                    >
                      <div>
                        <h3 className="text-[13.5px] font-semibold text-[#2B211C]">
                          Draf Pesanan Pembelian (PO)
                        </h3>
                        <p className="text-[11.5px] text-[#6B5E56]">
                          {approval.proposed_payload.purchaseOrderDraft.ingredientName} · est.{' '}
                          {formatRp(approval.proposed_payload.purchaseOrderDraft.estimatedCostRp)}
                        </p>
                      </div>
                      <span className="text-[#8A7D74]">
                        {poOpen ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                      </span>
                    </button>
                    {poOpen && (
                      <div className="border-t border-[#ECE8D8] px-5 py-4 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#7C5649]">
                            {approval.proposed_payload.purchaseOrderDraft.ingredientName}
                          </span>
                          <span className="font-extrabold tabular-nums text-[#7C5649]">
                            +{approval.proposed_payload.purchaseOrderDraft.recommendedOrderQty.toLocaleString('id-ID')}{' '}
                            {approval.proposed_payload.purchaseOrderDraft.unit} (est.{' '}
                            {formatRp(approval.proposed_payload.purchaseOrderDraft.estimatedCostRp)})
                          </span>
                        </div>
                        <p className="mt-1.5 text-[#6B5E56]">
                          {approval.proposed_payload.purchaseOrderDraft.supplierNote}
                        </p>
                      </div>
                    )}
                  </section>
                )}

                {/* 6. Pengaturan Webhook (Opsional) */}
                {isPending && (
                  <section className="overflow-hidden rounded-2xl border border-[#E4DFD3] bg-white">
                    <button
                      type="button"
                      onClick={() => setWebhookOpen((v) => !v)}
                      className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left transition hover:bg-[#FAF8F1]"
                    >
                      <div>
                        <h3 className="text-[13.5px] font-semibold text-[#2B211C]">
                          Pengaturan Notifikasi <i>Webhook</i> (Opsional)
                        </h3>
                        <p className="text-[11.5px] text-[#6B5E56]">
                          Kirim ringkasan keputusan ke Discord, Slack, atau sistem lain.
                        </p>
                      </div>
                      <span className="text-[#8A7D74]">
                        {webhookOpen ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
                      </span>
                    </button>
                    {webhookOpen && (
                      <div className="border-t border-[#ECE8D8] px-5 py-4">
                        <label
                          htmlFor="nalaris-webhook"
                          className="block text-[11.5px] font-medium text-[#6B5E56]"
                        >
                          Alamat <i>webhook</i> HTTPS (Discord / Slack / n8n)
                        </label>
                        <input
                          id="nalaris-webhook"
                          name="webhookUrl"
                          type="url"
                          value={webhookUrl}
                          onChange={(e) => saveWebhookUrl(e.target.value)}
                          placeholder="https://discord.com/api/webhooks/..."
                          className="mt-1.5 h-10 w-full rounded-[10px] border border-[#E4DFD3] bg-[#FAF8F1] px-3 font-mono text-[11px] text-[#2B211C] placeholder:text-[#8A7D74] focus:border-[#7C5649] focus:bg-white focus:outline-none"
                        />
                      </div>
                    )}
                  </section>
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Sticky Core Decision Panel */}
          <div className="space-y-4 lg:col-span-5 lg:self-start">
            <div className="space-y-4 lg:sticky lg:top-6">
              {(isMode2StockCheck || approval.proposed_max_quota !== null) && (
                <section className="space-y-4 rounded-[16px] border border-[#E4DFD3] bg-white p-5">
                  <h3 className="text-[14.5px] font-semibold text-[#2B211C]">
                    Cek Stok Fisik &amp; Kuota
                  </h3>

                  {isMode2StockCheck && (
                    <div>
                      <label
                        htmlFor="hitl-physical-stock"
                        className="flex items-center gap-1.5 text-[12px] font-medium text-[#6B5E56]"
                      >
                        <ThermometerSnowflake className="h-4 w-4 text-[#7C5649]" />
                        Cek stok fisik {targetRadar?.name ?? approval.target_ingredient_code} ({stockUnitLabel})
                      </label>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!isPending}
                          onClick={() => setPhysicalStockL((v) => Math.max(0, Math.round((v - 1) * 10) / 10))}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E4DFD3] bg-white text-[#2B211C] hover:bg-[#FAF8F1] disabled:opacity-40"
                          aria-label="Kurangi stok fisik"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <input
                          id="hitl-physical-stock"
                          name="physicalStock"
                          type="number"
                          step={stockUnitDivisor === 1 ? '1' : '0.1'}
                          min="0"
                          disabled={!isPending}
                          value={physicalStockL}
                          onChange={(e) => setPhysicalStockL(Math.max(0, Number(e.target.value)))}
                          className="h-11 min-w-0 flex-1 rounded-xl border border-[#E4DFD3] bg-[#FAF8F1] text-center text-base font-semibold tabular-nums text-[#2B211C] focus:border-[#7C5649] focus:bg-white focus:outline-none disabled:opacity-60"
                        />
                        <button
                          type="button"
                          disabled={!isPending}
                          onClick={() => setPhysicalStockL((v) => Math.round((v + 1) * 10) / 10)}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E4DFD3] bg-white text-[#2B211C] hover:bg-[#FAF8F1] disabled:opacity-40"
                          aria-label="Tambah stok fisik"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                      {stockInsufficient && isPending && (
                        <div className="mt-2 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-600">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>Stok fisik tidak cukup untuk promo stok berlebih. Tombol Setujui dikunci.</span>
                        </div>
                      )}
                    </div>
                  )}

                  {approval.proposed_max_quota !== null && (
                    <div>
                      <div className="flex items-center justify-between text-[12px]">
                        <label htmlFor="hitl-daily-quota" className="font-medium text-[#6B5E56]">
                          Kuota promo harian (porsi)
                        </label>
                        <span className="tabular-nums text-[#8A7D74]">
                          Saran: {approval.proposed_max_quota}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <button
                          type="button"
                          disabled={!isPending}
                          onClick={() => setQuotaValue((q) => Math.max(1, q - 5))}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E4DFD3] bg-white hover:bg-[#FAF8F1] disabled:opacity-40"
                          aria-label="Kurangi kuota"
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
                          className="h-11 min-w-0 flex-1 rounded-xl border border-[#E4DFD3] bg-[#FAF8F1] text-center text-base font-semibold tabular-nums text-[#2B211C] focus:border-[#7C5649] focus:bg-white focus:outline-none disabled:opacity-60"
                        />
                        <button
                          type="button"
                          disabled={!isPending}
                          onClick={() => setQuotaValue((q) => Math.min(1000, q + 5))}
                          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E4DFD3] bg-white hover:bg-[#FAF8F1] disabled:opacity-40"
                          aria-label="Tambah kuota"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  )}
                </section>
              )}

              {isPending ? (
                <section className="hidden rounded-[16px] border border-[#E4DFD3] bg-white p-5 lg:block">
                  <h3 className="text-[14px] font-semibold text-[#2B211C]">Keputusan Pemilik</h3>
                  <div className="mt-3 space-y-2.5">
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
                      className="flex h-11 w-full items-center justify-center gap-2 rounded-[11px] bg-[#7C5649] px-4 text-[13.5px] font-semibold text-white transition hover:bg-[#634237] disabled:opacity-45"
                    >
                      {decisionMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                      <span>Setujui &amp; Terapkan</span>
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
                        className="flex h-11 w-full items-center justify-center rounded-[11px] border border-[#7C5649] bg-[#F2ECE7] px-4 text-[13px] font-semibold text-[#7C5649] transition hover:bg-[#7C5649] hover:text-white disabled:opacity-45"
                      >
                        Ubah Kuota &amp; Setujui ({quotaValue})
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={decisionMutation.isPending}
                      onClick={() => setRejectModalOpen(true)}
                      className="flex h-11 w-full items-center justify-center gap-2 rounded-[11px] border border-red-200 bg-white px-4 text-[13px] font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-45"
                    >
                      <XCircle className="h-4 w-4" />
                      <span>Tolak &amp; Susun Ulang</span>
                    </button>
                  </div>
                </section>
              ) : (
                <section className="rounded-2xl border border-[#E4DFD3] bg-white p-5">
                  <div className="flex items-start gap-2.5">
                    {approval.status === 'REJECTED' ? (
                      <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#2B211C]">
                        {APPROVAL_STATUS_META[approval.status].label}
                      </p>
                      {approval.rejection_reason && (
                        <p className="mt-1 text-xs text-[#6B5E56]">
                          Alasan: {approval.rejection_reason}
                        </p>
                      )}
                      {approval.modified_max_quota && (
                        <p className="mt-1 text-xs tabular-nums text-[#6B5E56]">
                          Kuota akhir: {approval.modified_max_quota} (saran {approval.proposed_max_quota})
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
                          className="flex h-10 items-center justify-center gap-1.5 rounded-[10px] bg-[#7C5649] px-3 text-xs font-medium text-white hover:bg-[#634237]"
                        >
                          <ShoppingBag className="h-4 w-4" />
                          <span>Buka Storefront</span>
                        </a>
                      )}
                      <Link
                        to={`/evaluations?approvalId=${approval.id}`}
                        className="flex h-10 items-center justify-center rounded-[10px] border border-[#E4DFD3] bg-white px-3 text-xs font-medium text-[#7C5649] hover:bg-[#F2ECE7]"
                      >
                        Evaluasi Hari+3
                      </Link>
                    </div>
                  )}
                </section>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mobile Sticky Bottom Decision Bar (All 3 actions, >= 44px touch target) */}
      {isPending && approval && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-[#E4DFD3] bg-white/95 p-3 backdrop-blur-sm lg:hidden">
          <div className="grid grid-cols-[1.2fr_1fr_0.85fr] gap-2">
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
              className="flex h-11 items-center justify-center gap-1 rounded-[10px] bg-[#7C5649] px-3 text-xs font-semibold text-white disabled:opacity-45"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>Setujui</span>
            </button>
            <button
              type="button"
              disabled={stockInsufficient || decisionMutation.isPending || approval.proposed_max_quota === null}
              onClick={() =>
                decisionMutation.mutate({
                  decision: 'MODIFY_APPROVE',
                  physical_stock_confirmed: isMode2StockCheck ? physicalStockL : undefined,
                  modified_max_quota: quotaValue,
                  webhook_url: webhookUrl.trim() || undefined,
                })
              }
              className="flex h-11 items-center justify-center rounded-[10px] border border-[#7C5649] bg-[#F2ECE7] px-2 text-xs font-semibold text-[#7C5649] disabled:opacity-45"
            >
              <span>Ubah Kuota</span>
            </button>
            <button
              type="button"
              disabled={decisionMutation.isPending}
              onClick={() => setRejectModalOpen(true)}
              className="flex h-11 items-center justify-center rounded-[10px] border border-red-200 bg-white px-2 text-xs font-semibold text-red-600"
            >
              Tolak
            </button>
          </div>
        </div>
      )}

      {/* Reject & Re-plan Modal */}
      {rejectModalOpen && approval && (
        <div className="animate-backdrop fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4">
          <div className="animate-sheet w-full max-w-md rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-2xl sm:p-6">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-semibold text-[#2B211C]">Tolak Rekomendasi</h2>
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
                <label className="text-xs font-medium text-[#2B211C]">
                  Alasan penolakan (wajib)
                </label>
                <textarea
                  rows={3}
                  value={rejectReason}
                  onChange={(e) => {
                    setRejectReason(e.target.value);
                    if (rejectError) setRejectError(null);
                  }}
                  placeholder="Contoh: 'kurang cocok, ganti menu lain' untuk opsi baru, atau 'coklat naik 10%' untuk tambah asumsi harga"
                  className="mt-1.5 w-full rounded-xl border border-[#E4DFD3] bg-[#FAF8F1] p-3 text-sm text-[#2B211C] focus:border-[#7C5649] focus:bg-white focus:outline-none"
                />
                {rejectError && <p className="mt-1 text-xs font-medium text-rose-600">{rejectError}</p>}
                {decisionMutation.isPending && (
                  <p className="mt-1.5 text-[11px] font-medium text-[#7C5649]">
                    Menyusun ulang strategi dan memverifikasi 6 guardrail keamanan...
                  </p>
                )}
              </div>

              {approval.proposed_payload.upsellActions.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-[#2B211C]">
                    Kecualikan menu saat menyusun ulang
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#6B5E56]">
                    Jika alasanmu menolak menu, usulan saat ini otomatis dikecualikan. Jika hanya menambah info harga/stok baru (mis. &quot;coklat naik 10%&quot;), menu yang masih valid tetap dipertahankan.
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {approval.proposed_payload.upsellActions.map((u) => {
                      const active = excludedCodes.includes(u.upsellMenuCode);
                      const displayName =
                        menuNameByCode.get(u.upsellMenuCode) ??
                        u.title.replace(/^.*dapat\s+/i, '').trim() ??
                        u.upsellMenuCode;
                      return (
                        <button
                          key={u.upsellMenuCode}
                          type="button"
                          onClick={() => toggleExcludeCode(u.upsellMenuCode)}
                          className={cn(
                            'rounded-full border px-3 py-1.5 text-xs font-semibold transition',
                            active
                              ? 'border-red-300 bg-red-100 text-red-700'
                              : 'border-[#E4DFD3] bg-[#FAF8F1] text-[#2B211C] hover:bg-[#F2ECE7]'
                          )}
                        >
                          {active ? 'Dikecualikan: ' : ''}{displayName}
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
                Tolak Saja
              </button>
              <button
                type="button"
                disabled={decisionMutation.isPending}
                onClick={() => handleRejectSubmit(true)}
                className="flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700"
              >
                {decisionMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <span>Tolak &amp; Susun Ulang</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
