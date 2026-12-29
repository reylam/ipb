import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Loader2, Minus, Plus } from 'lucide-react';
import { Card, HeroCard, PageHeader, PillTabs, ProgressBar, Row, usePageTitle } from '@/components/ds';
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
  type AgentMode,
} from '@/lib/formatters';
import { evaluateChannelPromoSafetyLocal } from '@/lib/whatIfEngine';
import { cn } from '@/lib/utils';
import { api, ApiError, type AgentRunDetailResponse } from '@/services/api';

type Approval = NonNullable<AgentRunDetailResponse['approval']>;
type TriggerType = 'FREE_TEXT' | 'WATCHDOG' | 'FULL_STORE_AUDIT';

const FULL_AUDIT_TEXT =
  'Audit menyeluruh toko: periksa semua stok kritis, kebocoran margin menu, dan kebutuhan PO restok.';

const MODE_LABEL: Record<AgentMode, string> = {
  MODE_1_COST_SPIKE: 'Harga Naik',
  MODE_2_OVERSTOCK: 'Stok Berlebih',
  MODE_3_READONLY_QUERY: 'Cek Cepat',
};

function sanitizeDisplayText(text: string): string {
  return text.replace(/\s*\u2014\s*/g, ', ');
}

function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

/** Large display unit for kitchen checks: g to kg, ml to L, others stay as is. */
function displayUnit(unit: string | undefined): { label: string; factor: number } {
  if (unit === 'g') return { label: 'kg', factor: 1000 };
  if (unit === 'ml') return { label: 'L', factor: 1000 };
  return { label: unit ?? 'unit', factor: 1 };
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

/** Soft pill stepper: "−  Label  value unit  +". */
function PillStepper({
  id,
  label,
  value,
  unit,
  step,
  min,
  max,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  unit?: string;
  step: number;
  min: number;
  max?: number;
  disabled?: boolean;
  onChange: (value: number) => void;
}) {
  const clamp = (v: number) => Math.max(min, max !== undefined ? Math.min(max, v) : v);
  const decimals = step < 1 ? 1 : 0;
  return (
    <div className={cn('flex h-11 items-center gap-1 rounded-full bg-n-soft px-1.5 text-n-royal', disabled && 'opacity-60')}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(clamp(Number((value - step).toFixed(decimals))))}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/70"
        aria-label={`Kurangi ${label.toLowerCase()}`}
      >
        <Minus className="h-4 w-4" />
      </button>
      <label htmlFor={id} className="min-w-0 flex-1 truncate text-center text-[13px] font-bold">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="decimal"
        step={step}
        min={min}
        max={max}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(clamp(Number(e.target.value) || 0))}
        className="w-16 rounded-full bg-white/70 px-2 py-1 text-center text-[13px] font-bold tabular-nums text-n-royal outline-none focus:ring-2 focus:ring-n-royal/30"
      />
      {unit && <span className="shrink-0 text-[13px] font-bold">{unit}</span>}
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(clamp(Number((value + step).toFixed(decimals))))}
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/70"
        aria-label={`Tambah ${label.toLowerCase()}`}
      >
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

function TraceList({ trace, numbered = 'plain' }: { trace: AgentRunDetailResponse['trace']; numbered?: 'plain' | 'padded' }) {
  return (
    <ol className="mt-4 space-y-3.5">
      {trace.map((step) => (
        <li key={step.stepOrder} className="flex gap-3 text-[14px] leading-[18px]">
          <span className="w-6 shrink-0 tabular-nums text-n-muted">
            {numbered === 'padded' ? String(step.stepOrder).padStart(2, '0') : step.stepOrder}
          </span>
          <div className="min-w-0">
            <p className="text-n-navy">{sanitizeDisplayText(step.traceTitle)}</p>
            {step.traceFacts.length > 0 && (
              <ul className="mt-1.5 space-y-1 text-[12px] leading-4 tabular-nums text-n-muted">
                {step.traceFacts.map((fact, idx) => (
                  <li key={idx}>· {sanitizeDisplayText(fact)}</li>
                ))}
              </ul>
            )}
            {step.traceRationale && (
              <p className="mt-1.5 text-[12px] leading-4 text-n-faint">{sanitizeDisplayText(step.traceRationale)}</p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** Upsell offer plus per channel margin safety (D07 / D12). */
function OfferCard({ title, approval }: { title: ReactNode; approval: Approval }) {
  const payload = approval.proposed_payload;
  const projection = approval.projection;
  const channelSafety =
    projection.mode === 'MODE_2_OVERSTOCK'
      ? projection.channelSafety ??
        evaluateChannelPromoSafetyLocal({
          promoPriceRp: projection.promoPriceRp,
          fullHppRp: projection.fullHppRp,
          incrementalNewCostRp: projection.incrementalNewCostRp,
        })
      : [];
  const clearance = channelSafety.filter((c) => c.status === 'CLEARANCE_ONLY').map((c) => formatSalesChannel(c.channel));
  const lossRisk = channelSafety.filter((c) => c.status === 'LOSS_RISK').map((c) => formatSalesChannel(c.channel));

  return (
    <Card title={title}>
      <p className="mt-4 n-card-sub">{sanitizeDisplayText(payload.businessSummary)}</p>
      {payload.promoAction && (
        <p className="mt-2 text-[13px] font-bold text-n-muted">
          Jam aktif {formatHourRange(payload.promoAction.activeStartHour, payload.promoAction.activeEndHour)}
        </p>
      )}
      {payload.upsellActions.map((u) => (
        <div key={`${u.anchorMenuCode}-${u.upsellMenuCode}`} className="mt-3">
          <p className="text-[14px] text-n-navy">{u.title}</p>
          <p className="mt-1.5 text-[14px] font-bold text-n-success">
            Maksimal {u.maxQuota} porsi/hari · +{formatRp(u.promoPriceRp)}
          </p>
        </div>
      ))}
      {channelSafety.length > 0 && (
        <div className="mt-4">
          {channelSafety.map((ch) => (
            <Row
              key={ch.channel}
              label={
                <>
                  {formatSalesChannel(ch.channel)}
                  <span className="mx-1.5">·</span>
                  {ch.commissionRatePct}%
                </>
              }
              value={formatRp(ch.netPriceRp)}
              valueClassName={cn(
                'tabular-nums',
                ch.status === 'LOSS_RISK' ? 'text-n-danger' : ch.status === 'CLEARANCE_ONLY' ? 'text-n-warn' : ''
              )}
            />
          ))}
          {(clearance.length > 0 || lossRisk.length > 0) && (
            <p className="mt-1 text-[14px] leading-[18px] text-n-muted">
              {clearance.length > 0 && `Khusus clearance untuk ${clearance.join(' dan ')}.`}
              {lossRisk.length > 0 && (
                <span className="text-n-danger"> Hindari promo di {lossRisk.join(' dan ')}, berisiko rugi.</span>
              )}
            </p>
          )}
        </div>
      )}
    </Card>
  );
}

export default function AgentHitlPage() {
  usePageTitle('Strategi AI');
  const { store } = useAuth();
  const { runId: routeRunId } = useParams<{ runId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [detailView, setDetailView] = useState<'summary' | 'trace'>('summary');
  const [webhookOpen, setWebhookOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [askText, setAskText] = useState('');
  const [physicalStock, setPhysicalStock] = useState<number>(20);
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
    refetchInterval: (query) => (query.state.data?.status === 'RUNNING' ? 800 : false),
  });

  const run = runQuery.data;
  const approval = run?.approval ?? null;

  const targetRadar = overviewQuery.data?.inventory_radar.find(
    (r) => r.code === (approval?.target_ingredient_code ?? 'ING-01')
  );
  const stockUnit = displayUnit(targetRadar?.unit);
  const stockStep = stockUnit.factor > 1 ? 0.1 : 1;
  const dailyUsageDisplay = targetRadar ? targetRadar.avgDailyUsage / stockUnit.factor : 0;

  const menuNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of overviewQuery.data?.menu_matrix.items ?? []) map.set(item.code, item.name);
    return map;
  }, [overviewQuery.data?.menu_matrix.items]);

  useEffect(() => {
    if (!approval) return;
    if (approval.physical_stock_confirmed !== null) {
      setPhysicalStock(Math.round(approval.physical_stock_confirmed * 100) / 100);
    } else if (targetRadar) {
      setPhysicalStock(roundTo(targetRadar.usableQty / stockUnit.factor, stockStep));
    }
    setQuotaValue(approval.modified_max_quota ?? approval.proposed_max_quota ?? 40);
    setExcludedCodes([]);
    setRejectReason('');
    setRejectError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approval?.id, targetRadar?.usableQty]);

  useEffect(() => {
    setDetailView('summary');
  }, [activeRunId]);

  useEffect(() => {
    if (!rejectModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRejectModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [rejectModalOpen]);

  const decisionMutation = useMutation({
    mutationFn: (payload: Parameters<typeof api.submitDecision>[1]) => api.submitDecision(activeRunId, payload),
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
            description: 'Strategi AI sudah menyusun rencana alternatif.',
          });
          navigate(`/agent/${res.replan_run_id}`);
        } else {
          pushToast({ variant: 'warning', title: 'Draf ditolak', description: 'Halaman toko publik tidak berubah.' });
        }
        return;
      }

      const webhookNote = res.webhook_dispatch
        ? res.webhook_dispatch.sent
          ? ` Notifikasi webhook terkirim ke ${res.webhook_dispatch.target_host}.`
          : ' Notifikasi webhook belum terkirim, tetapi perubahan toko sudah tersimpan.'
        : '';

      pushToast({
        variant: 'success',
        title:
          vars.decision === 'MODIFY_APPROVE'
            ? `Diterapkan dengan kuota ${res.modified_max_quota}`
            : 'Rekomendasi disetujui & diterapkan',
        description: `Perubahan sudah aktif di halaman toko.${webhookNote}`,
      });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Keputusan belum bisa disimpan.';
      if (rejectModalOpen) setRejectError(msg);
      pushToast({ variant: 'error', title: 'Keputusan gagal disimpan', description: msg });
    },
  });

  const rerunMutation = useMutation({
    mutationFn: (params: { trigger_type: TriggerType; trigger_text: string }) => api.createAgentRun(params),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['agent-runs'] });
      setAskOpen(false);
      setAskText('');
      navigate(`/agent/${res.run_id}`);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Analisis AI belum bisa dijalankan.';
      pushToast({ variant: 'error', title: 'Permintaan belum diproses', description: msg });
    },
  });

  const isMode2StockCheck = run?.mode === 'MODE_2_OVERSTOCK' && Boolean(approval?.target_ingredient_code);
  const stockInsufficient =
    isMode2StockCheck &&
    (physicalStock <= 0 || (dailyUsageDisplay > 0 && physicalStock <= dailyUsageDisplay));

  const isPending = approval?.status === 'PENDING_APPROVAL';
  const projection = approval?.projection ?? null;
  const isNonTrafficDriverMode1 = projection?.mode === 'MODE_1_COST_SPIKE' && !projection.isTrafficDriver;
  const topScenario = projection?.scenarios[projection.scenarios.length - 1] ?? null;

  const runs = runsQuery.data?.runs ?? [];
  const groupedRuns = (() => {
    const byId = new Map(runs.map((r) => [r.run_id, r]));
    const rootOf = (runId: string): string => {
      let current = runId;
      const visited = new Set<string>([current]);
      for (;;) {
        const parentId = byId.get(current)?.parent_run_id;
        if (!parentId || !byId.has(parentId) || visited.has(parentId)) break;
        visited.add(parentId);
        current = parentId;
      }
      return current;
    };
    const groups = new Map<string, typeof runs>();
    for (const item of runs) {
      const root = rootOf(item.run_id);
      groups.set(root, [...(groups.get(root) ?? []), item]);
    }
    return Array.from(groups.entries())
      .map(([rootId, items]) => {
        const versions = [...items].sort((a, b) => new Date(a.started_at).getTime() - new Date(b.started_at).getTime());
        return { rootId, versions, latest: versions[versions.length - 1]! };
      })
      .sort((a, b) => new Date(b.latest.started_at).getTime() - new Date(a.latest.started_at).getTime())
      .slice(0, 6);
  })();
  const activeGroup = groupedRuns.find((g) => g.versions.some((v) => v.run_id === activeRunId)) ?? null;

  const storeName = overviewQuery.data?.store?.name ?? store?.name ?? 'Toko Anda';
  const overstockRun = runs.find((r) => r.mode === 'MODE_2_OVERSTOCK' && r.trigger_type !== 'FULL_STORE_AUDIT');
  const costRun = runs.find((r) => r.mode === 'MODE_1_COST_SPIKE' && r.trigger_type !== 'FULL_STORE_AUDIT');
  const auditRun = runs.find((r) => r.trigger_type === 'FULL_STORE_AUDIT');

  const activeTab: 'overstock' | 'cost' | 'trace' | 'audit' =
    detailView === 'trace'
      ? 'trace'
      : run?.trigger_type === 'FULL_STORE_AUDIT'
        ? 'audit'
        : run?.mode === 'MODE_1_COST_SPIKE'
          ? 'cost'
          : 'overstock';

  const openRun = (id: string | undefined, fallback: () => void) => {
    setDetailView('summary');
    if (id) navigate(`/agent/${id}`);
    else fallback();
  };

  const runAsk = (text: string) => {
    const trimmed = text.trim();
    if (trimmed.length < 3) return;
    rerunMutation.mutate({ trigger_type: 'FREE_TEXT', trigger_text: trimmed });
  };

  const askCard = (
    <Card title="Tanya Strategi AI">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runAsk(askText);
        }}
        className="mt-5"
      >
        <label htmlFor="agent-ask" className="n-label block">
          Kondisi toko
        </label>
        <input
          id="agent-ask"
          value={askText}
          onChange={(e) => setAskText(e.target.value)}
          placeholder="Harga susu naik 20%"
          className="mt-2 h-[46px] w-full rounded-field bg-[#EFF5FD] px-4 text-[14px] font-medium text-n-navy outline-none placeholder:text-n-muted focus:ring-2 focus:ring-n-royal/30"
        />
        <button type="submit" disabled={rerunMutation.isPending || askText.trim().length < 3} className="n-btn-primary mt-3.5 w-full">
          {rerunMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Jalankan
        </button>
      </form>
    </Card>
  );

  const header = (
    <div className="space-y-4">
      <PageHeader
        title="Strategi AI"
        storeName={storeName}
        actions={
          <button type="button" onClick={() => setAskOpen((v) => !v)} aria-expanded={askOpen} className="n-btn-primary px-9">
            <Plus className="h-4 w-4" />
            Investigasi baru
          </button>
        }
      />
      <PillTabs
        items={[
          {
            key: 'overstock',
            label: 'Stok berlebih',
            active: activeTab === 'overstock',
            onClick: () => openRun(overstockRun?.run_id, () => setAskOpen(true)),
          },
          {
            key: 'cost',
            label: 'Harga naik',
            active: activeTab === 'cost',
            onClick: () => openRun(costRun?.run_id, () => setAskOpen(true)),
          },
          {
            key: 'trace',
            label: 'Jejak analisis',
            active: activeTab === 'trace',
            onClick: () => setDetailView('trace'),
          },
          {
            key: 'audit',
            label: 'Audit toko',
            active: activeTab === 'audit',
            onClick: () =>
              openRun(auditRun?.run_id, () =>
                rerunMutation.mutate({ trigger_type: 'FULL_STORE_AUDIT', trigger_text: FULL_AUDIT_TEXT })
              ),
          },
        ]}
      />
      {askOpen && <div className="animate-pop lg:max-w-[477px]">{askCard}</div>}
    </div>
  );

  const versionStatus = (ver: (typeof runs)[number]) =>
    ver.approval_status === 'REJECTED'
      ? 'Ditolak'
      : ver.approval_status === 'APPROVED'
        ? 'Disetujui'
        : ver.approval_status === 'MODIFIED_APPROVED'
          ? 'Diubah & disetujui'
          : ver.approval_status === 'PENDING_APPROVAL'
            ? 'Menunggu'
            : RUN_STATUS_META[ver.status].label;

  const historyCard = groupedRuns.length > 0 && (
    <Card title="Riwayat">
      <div className="mt-3">
        {groupedRuns.map((group) => {
          const isActiveGroup = group.versions.some((v) => v.run_id === activeRunId);
          const revCount = group.versions.length;
          return (
            <Link
              key={group.rootId}
              to={`/agent/${group.latest.run_id}`}
              className={cn(
                'flex items-center justify-between gap-3 py-2.5 text-[14px] transition-colors hover:text-n-royal',
                isActiveGroup ? 'font-bold text-n-royal' : 'font-medium text-n-muted'
              )}
            >
              <span className="truncate">
                {group.latest.trigger_type === 'FULL_STORE_AUDIT' ? 'Audit toko' : MODE_LABEL[group.latest.mode] ?? 'Analisis'}
                <span className="font-medium text-n-muted">
                  {' · '}
                  {revCount > 1 ? `${revCount} revisi` : versionStatus(group.latest)}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">{formatClock(group.latest.started_at)}</span>
            </Link>
          );
        })}
      </div>
      {activeGroup && activeGroup.versions.length > 1 && (
        <div className="mt-4 border-t border-n-line pt-4">
          <p className="n-label">Revisi investigasi ini</p>
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
            {activeGroup.versions.map((ver, idx) => (
              <span key={ver.run_id} className="flex items-center gap-1.5">
                {idx > 0 && <span className="text-[12px] text-n-haze">→</span>}
                <Link
                  to={`/agent/${ver.run_id}`}
                  aria-current={ver.run_id === activeRunId ? 'page' : undefined}
                  className={cn(
                    'n-chip h-8 px-3.5 text-[12px]',
                    ver.run_id === activeRunId ? 'bg-n-royal text-white' : 'bg-n-soft text-n-royal hover:bg-n-soft-hover'
                  )}
                >
                  v{idx + 1} · {versionStatus(ver)}
                </Link>
              </span>
            ))}
          </div>
        </div>
      )}
    </Card>
  );

  if (runsQuery.isLoading || (activeRunId && runQuery.isLoading)) {
    return (
      <div className="space-y-5">
        {header}
        <Skeleton className="h-[225px] w-full rounded-hero" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,587fr)_minmax(0,490fr)]">
          <Skeleton className="h-96 rounded-card" />
          <Skeleton className="h-72 rounded-card" />
        </div>
      </div>
    );
  }

  /* ---------- D14: belum ada analisis ---------- */
  if (!activeRunId || !run) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Strategi AI"
          storeName={store?.name}
          actions={
            <Link to="/dashboard" className="n-btn-primary px-9">
              <Plus className="h-4 w-4" />
              Investigasi baru
            </Link>
          }
        />
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,607fr)_minmax(0,477fr)]">
          <Card title="Belum ada analisis AI" subtitle="Tulis kondisi toko atau investigasi peringatan dari halaman Ringkasan.">
            <Link to="/dashboard" className="n-btn-primary mt-4 w-full">
              Buka Ringkasan
            </Link>
          </Card>
          {askCard}
        </div>
      </div>
    );
  }

  const handleRejectSubmit = (triggerReplan: boolean) => {
    const trimmed = rejectReason.trim();
    if (trimmed.length < 3) {
      setRejectError('Tulis alasan penolakan (minimal 3 karakter).');
      return;
    }
    setRejectError(null);
    decisionMutation.mutate({
      decision: 'REJECT',
      rejection_reason: trimmed,
      trigger_replan: triggerReplan,
      excluded_menu_codes:
        triggerReplan && excludedCodes.length === 0
          ? (approval?.proposed_payload.upsellActions ?? []).map((u) => u.upsellMenuCode)
          : excludedCodes,
    });
  };

  const toggleExcludeCode = (code: string) => {
    setExcludedCodes((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  };

  const approve = () =>
    decisionMutation.mutate({
      decision: 'APPROVE',
      physical_stock_confirmed: isMode2StockCheck ? physicalStock : undefined,
      webhook_url: webhookUrl.trim() || undefined,
    });

  const approveWithQuota = () =>
    decisionMutation.mutate({
      decision: 'MODIFY_APPROVE',
      physical_stock_confirmed: isMode2StockCheck ? physicalStock : undefined,
      modified_max_quota: quotaValue,
      webhook_url: webhookUrl.trim() || undefined,
    });

  const quotaChanged = approval?.proposed_max_quota != null && quotaValue !== approval.proposed_max_quota;
  const approveSmart = () => (quotaChanged ? approveWithQuota() : approve());

  const rerun = () => {
    const type: TriggerType = (['FREE_TEXT', 'WATCHDOG', 'FULL_STORE_AUDIT'] as const).includes(
      run.trigger_type as TriggerType
    )
      ? (run.trigger_type as TriggerType)
      : 'FREE_TEXT';
    rerunMutation.mutate({ trigger_type: type, trigger_text: run.trigger_text });
  };

  /* ---------- Run still running / failed / read only (D13) ---------- */
  if (run.status === 'RUNNING' || run.status === 'FAILED' || run.status === 'COMPLETED_READONLY' || !approval) {
    const running = run.status === 'RUNNING';
    const failed = run.status === 'FAILED';
    return (
      <div className="space-y-5">
        {header}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,607fr)_minmax(0,477fr)]">
          <Card
            title={
              running
                ? 'Strategi AI sedang menganalisis'
                : failed
                  ? 'Analisis belum selesai'
                  : 'Mode Baca Saja • Halaman Toko Tidak Berubah'
            }
          >
            <p className="mt-4 text-[14px] leading-[18px] text-n-muted">
              {running || failed ? `“${sanitizeDisplayText(run.trigger_text)}”` : sanitizeDisplayText(run.summary_text ?? 'Pertanyaan dijawab tanpa membuat draf promo.')}
            </p>
            {failed && (
              <p className="mt-3 text-[14px] font-bold leading-[18px] text-n-danger">
                Strategi AI belum bisa menyelesaikan analisis ini. Coba jalankan ulang.
              </p>
            )}
            {running ? (
              <p className="mt-6 inline-flex items-center gap-2 text-[14px] font-bold text-n-royal">
                <Loader2 className="h-4 w-4 animate-spin" />
                Memeriksa data toko…
              </p>
            ) : failed ? (
              <button type="button" onClick={rerun} disabled={rerunMutation.isPending} className="n-btn-primary mt-6 w-full">
                {rerunMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Jalankan Ulang
              </button>
            ) : (
              <Link to="/dashboard" className="n-btn-primary mt-6 w-full">
                Investigasi
              </Link>
            )}
          </Card>
          <div className="space-y-5">
            {run.trace.length > 0 && (
              <Card title={`${running || failed ? 'Jejak Analisis' : 'Jejak Tool Baca'} (${run.trace.length} langkah)`}>
                <TraceList trace={run.trace} numbered="padded" />
              </Card>
            )}
            {detailView === 'trace' && historyCard}
          </div>
        </div>
      </div>
    );
  }

  /* ---------- Approval flow ---------- */
  const modeLabel = MODE_LABEL[run.mode];
  const statusMeta = APPROVAL_STATUS_META[approval.status];
  const isRejected = approval.status === 'REJECTED';
  const finalQuota = approval.modified_max_quota ?? approval.proposed_max_quota;
  const payload = approval.proposed_payload;
  const firstUpsell = payload.upsellActions[0];
  const heroPhoto = run.mode === 'MODE_1_COST_SPIKE' ? 'barista' : 'latte';
  const audit = payload.criticAudit;
  const po = payload.purchaseOrderDraft;
  const showCandidates = !isNonTrafficDriverMode1;
  const channelSafety =
    projection?.mode === 'MODE_2_OVERSTOCK'
      ? projection.channelSafety ??
        evaluateChannelPromoSafetyLocal({
          promoPriceRp: projection.promoPriceRp,
          fullHppRp: projection.fullHppRp,
          incrementalNewCostRp: projection.incrementalNewCostRp,
        })
      : [];

  /* ---------- 261:447: menunggu persetujuan, stok berlebih ---------- */
  if (isPending && detailView === 'summary' && projection?.mode === 'MODE_2_OVERSTOCK') {
    const sp = projection.stockProtection;
    const promoPrice = firstUpsell?.promoPriceRp ?? projection.promoPriceRp;
    const best = projection.scenarios[projection.scenarios.length - 1];
    const anchorName = firstUpsell ? menuNames.get(firstUpsell.anchorMenuCode) ?? 'menu utama' : 'menu utama';
    const surplusLabel = sp ? formatQty(sp.safeClearanceSurplusQty, sp.unit) : null;
    const facts = [
      sp && surplusLabel ? `${surplusLabel} ${sp.ingredientName.toLowerCase()} berlebih` : null,
      targetRadar ? `Kedaluwarsa ${targetRadar.dteDays <= 1 ? 'dalam 1 hari' : `dalam ${Math.round(targetRadar.dteDays)} hari`}` : null,
      projection.wasteBeforeRp > 0 ? `Nilai stok ${formatRp(projection.wasteBeforeRp)}` : null,
    ].filter(Boolean);
    const clearance = channelSafety.filter((c) => c.status === 'CLEARANCE_ONLY').map((c) => formatSalesChannel(c.channel));
    const lossRisk = channelSafety.filter((c) => c.status === 'LOSS_RISK').map((c) => formatSalesChannel(c.channel));
    const maxSold = Math.max(1, ...projection.scenarios.map((s) => s.soldPortions));
    const focusInput = (id: string) => {
      const el = document.getElementById(id) as HTMLInputElement | null;
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => el?.focus(), 350);
    };

    return (
      <div className="space-y-5">
        {header}
        <HeroCard
          eyebrow={
            <span className="text-[14px] font-bold uppercase tracking-[0.01em] text-white">
              Stok berlebih<span className="mx-4">/</span>
              {storeName}
              {run.parent_run_id && (
                <>
                  <span className="mx-4">/</span>Susun ulang
                </>
              )}
            </span>
          }
          value={
            <span className="block max-w-[560px] text-[24px] leading-[1.3] sm:text-[31px] sm:leading-[41px]">
              {sanitizeDisplayText(payload.headline)}
            </span>
          }
          caption={facts.length > 0 ? <span className="font-bold">{facts.join(' · ')}</span> : undefined}
          photo="croissant"
          pill={`+${formatRp(promoPrice)}`}
          className="min-h-[225px]"
        />

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,587fr)_minmax(0,490fr)]">
          <section className="n-card">
            <h2 className="text-[22px] font-bold leading-7 text-n-navy sm:text-[25px]">Dasar rekomendasi</h2>
            <dl className="mt-5 space-y-[18px] text-[16px] sm:text-[17px]">
              {(sp
                ? [
                    { label: `Stok ${sp.ingredientName.toLowerCase()} siap pakai`, value: formatQty(sp.totalUsableQty, sp.unit) },
                    { label: 'Untuk penjualan reguler', value: formatQty(sp.reservedForPriorityMenusQty, sp.unit) },
                    { label: 'Batas promo hari ini', value: `${approval.proposed_max_quota ?? projection.maxQuota} porsi` },
                  ]
                : [
                    { label: 'Harga promo', value: formatRp(promoPrice) },
                    { label: 'Batas promo hari ini', value: `${approval.proposed_max_quota ?? projection.maxQuota} porsi` },
                  ]
              ).map((r) => (
                <div key={r.label} className="flex items-center justify-between gap-4">
                  <dt className="font-medium text-n-muted">{r.label}</dt>
                  <dd className="shrink-0 font-bold tabular-nums text-n-navy">{r.value}</dd>
                </div>
              ))}
            </dl>
            {best && (
              <>
                <h3 className="mt-8 text-[18px] font-bold text-n-navy sm:text-[19px]">Simulasi penjualan tambahan</h3>
                <p className="mt-3 text-[15px] font-medium text-n-muted sm:text-[16px]">
                  Jika {best.conversionRatePct}% dari {Math.round(projection.anchorQtyPerDay)} pesanan {anchorName.toLowerCase()} mengambil promo
                </p>
                <p className="mt-4 text-[34px] font-bold leading-[1.15] tracking-[-0.02em] tabular-nums text-n-royal sm:text-[41px]">
                  +{formatRp(best.soldPortions * promoPrice)}
                </p>
                <p className="mt-3 text-[15px] font-medium tabular-nums text-n-muted sm:text-[16px]">
                  {best.soldPortions} × {formatRp(promoPrice)} · Omzet sebelum biaya
                </p>
              </>
            )}
          </section>

          <section className="n-card">
            <h2 className="text-[22px] font-bold leading-7 text-n-navy sm:text-[25px]">Tinjau promo</h2>
            <p className="mt-5 text-[15px] font-medium text-n-muted sm:text-[16px]">Pastikan stok fisik sesuai sebelum menyetujui.</p>
            <div className="mt-6 space-y-5">
              {isMode2StockCheck && (
                <BoxStepper
                  id="hitl-physical-stock"
                  label="Stok fisik"
                  value={physicalStock}
                  unit={stockUnit.label}
                  step={stockStep}
                  min={0}
                  onChange={setPhysicalStock}
                />
              )}
              {approval.proposed_max_quota !== null && (
                <BoxStepper
                  id="hitl-daily-quota"
                  label="Kuota promo"
                  value={quotaValue}
                  step={1}
                  min={1}
                  max={1000}
                  onChange={(v) => setQuotaValue(Math.round(v))}
                />
              )}
              {quotaChanged && (
                <p className="text-[13px] tabular-nums text-n-muted">Saran Strategi AI: {approval.proposed_max_quota} porsi</p>
              )}
            </div>
            {stockInsufficient && (
              <div className="mt-5 rounded-tile bg-n-danger-bg p-4">
                <p className="text-[14px] font-bold text-n-danger">0 porsi tersedia untuk promo</p>
                <p className="mt-1.5 text-[13px] leading-[17px] text-n-danger">
                  Stok fisik tidak cukup untuk promo stok berlebih. Perbarui stok fisik untuk membuka persetujuan.
                </p>
              </div>
            )}
            <button
              type="button"
              disabled={stockInsufficient || decisionMutation.isPending}
              onClick={approveSmart}
              className="n-btn-primary mt-8 h-12 w-full text-[15px]"
            >
              {decisionMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              {quotaChanged ? `Setujui dengan kuota ${quotaValue}` : 'Setujui dan terapkan'}
            </button>
            <button
              type="button"
              disabled={decisionMutation.isPending}
              onClick={() => setRejectModalOpen(true)}
              className="n-btn-danger mt-4 h-12 w-full text-[15px]"
            >
              Tolak
            </button>
          </section>
        </div>

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,587fr)_minmax(0,490fr)]">
          <div className="space-y-5">
            {channelSafety.length > 0 && (
              <section className="n-card">
                <h2 className="text-[21px] font-bold text-n-navy sm:text-[23px]">Margin per kanal</h2>
                <div className="mt-6 space-y-[31px] text-[15px] sm:text-[16px]">
                  {channelSafety.map((ch) => (
                    <div key={ch.channel} className="flex items-center justify-between gap-3">
                      <span className="font-medium text-n-muted">
                        {formatSalesChannel(ch.channel)} · {ch.commissionRatePct}%
                      </span>
                      <span
                        className={cn(
                          'font-bold tabular-nums',
                          ch.status === 'LOSS_RISK' ? 'text-n-danger' : 'text-n-navy'
                        )}
                      >
                        {formatRp(ch.netPriceRp)}
                      </span>
                    </div>
                  ))}
                </div>
                {(clearance.length > 0 || lossRisk.length > 0) && (
                  <p className="mt-6 text-[15px] font-bold leading-5 text-[#AE540C] sm:text-[16px]">
                    {clearance.length > 0 && `${clearance.join(' dan ')} hanya untuk cuci gudang.`}
                    {lossRisk.length > 0 && (
                      <span className="text-n-danger"> Hindari promo di {lossRisk.join(' dan ')}, berisiko rugi.</span>
                    )}
                  </p>
                )}
              </section>
            )}

            {audit && (
              <section className="n-card">
                <h2 className="text-[21px] font-bold text-n-navy sm:text-[23px]">Pemeriksaan keamanan</h2>
                <p
                  className={cn(
                    'mt-5 text-[18px] font-bold tabular-nums sm:text-[20px]',
                    audit.verdict === 'NEEDS_REVIEW' ? 'text-n-warn' : 'text-[#147552]'
                  )}
                >
                  {audit.checks.filter((c) => c.passed).length} dari {audit.checks.length} pemeriksaan lolos
                </p>
                {sp && (
                  <p className="mt-2 text-[15px] font-medium text-n-muted sm:text-[17px]">
                    Stok utama terlindungi · {formatQty(sp.reservedForPriorityMenusQty, sp.unit)} disisihkan
                  </p>
                )}
                {audit.checks.some((c) => !c.passed) && (
                  <ul className="mt-3 space-y-1.5 text-[13px] text-n-warn">
                    {audit.checks
                      .filter((c) => !c.passed)
                      .map((c) => (
                        <li key={c.code}>↻ {c.label}</li>
                      ))}
                  </ul>
                )}
                <button type="button" onClick={() => setDetailView('trace')} className="n-btn-soft mt-6 h-12 w-full text-[15px]">
                  Jejak analisis dan draf PO
                </button>
              </section>
            )}
          </div>

          <div className="space-y-5">
            <section className="n-card">
              <h2 className="text-[21px] font-bold text-n-navy sm:text-[23px]">Simulasi penjualan</h2>
              <div className="mt-6 space-y-6">
                {projection.scenarios.map((s) => (
                  <div key={s.key}>
                    <div className="flex items-center justify-between gap-3 text-[15px] sm:text-[16px]">
                      <span className="font-medium tabular-nums text-n-muted">
                        {s.conversionRatePct}%<span className="mx-2">·</span>
                        {s.soldPortions} porsi
                      </span>
                      <span className="font-bold tabular-nums text-n-navy">+{formatRp(s.soldPortions * promoPrice)}</span>
                    </div>
                    <ProgressBar value={(s.soldPortions / maxSold) * 100} className="mt-3 h-2 bg-n-soft" />
                  </div>
                ))}
              </div>
              {best && (
                <p className="mt-6 text-[13px] font-medium tabular-nums text-n-muted">
                  Laba bersih terbaik {formatSignedRp(best.deltaVsBeforeRp)} dibanding tanpa promo.
                </p>
              )}
            </section>

            <section className="n-card">
              <h2 className="text-[21px] font-bold text-n-navy sm:text-[23px]">Skenario lain</h2>
              <div className="mt-5 flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => openRun(costRun?.run_id, () => setAskOpen(true))}
                  className="n-chip-off h-[45px] px-7 text-[15px] sm:text-[16px]"
                >
                  Harga bahan naik
                </button>
                {approval.proposed_max_quota !== null && (
                  <button
                    type="button"
                    onClick={() => focusInput('hitl-daily-quota')}
                    className="n-chip-off h-[45px] px-7 text-[15px] sm:text-[16px]"
                  >
                    Sesuaikan kuota
                  </button>
                )}
                {isMode2StockCheck && (
                  <button
                    type="button"
                    onClick={() => focusInput('hitl-physical-stock')}
                    className="n-chip-off h-[45px] px-7 text-[15px] sm:text-[16px]"
                  >
                    Cek stok fisik
                  </button>
                )}
              </div>
              <WebhookToggle
                open={webhookOpen}
                onToggle={() => setWebhookOpen((v) => !v)}
                value={webhookUrl}
                onChange={saveWebhookUrl}
              />
            </section>
          </div>
        </div>

        {rejectModalOpen && rejectModal()}
      </div>
    );
  }

  const hero = isPending ? (
    <HeroCard
      eyebrow={
        <span className="font-bold text-white">
          Menunggu Persetujuan<span className="mx-3">/</span>
          {modeLabel}
          {run.parent_run_id && (
            <>
              <span className="mx-3">/</span>Hasil Susun Ulang
            </>
          )}
        </span>
      }
      value={<span className="tabular-nums">{formatSignedRp(topScenario?.deltaVsBeforeRp ?? 0)}</span>}
      caption={`Asumsi simulasi · ${topScenario?.label ?? 'Skenario terbaik'}`}
      photo={heroPhoto}
    />
  ) : (
    <HeroCard
      eyebrow={<span className="font-bold text-white">{isRejected ? 'Ditolak' : 'Aktif di Toko'}</span>}
      value={
        <span className="block text-[30px] leading-[1.15] sm:text-[44px] sm:leading-[54px]">
          {sanitizeDisplayText(payload.headline)}
        </span>
      }
      caption={
        isRejected
          ? `Alasan: ${approval.rejection_reason ?? 'Ditolak oleh pemilik.'}`
          : firstUpsell?.title ?? sanitizeDisplayText(payload.businessSummary)
      }
      photo={heroPhoto}
    />
  );

  const traceDetail = (
    <>
      <Card title={`Jejak Analisis (${run.trace.length} langkah)`}>
        <TraceList trace={run.trace} />
      </Card>
      {showCandidates && (
        <Card title="Kandidat Ditolak">
          {approval.rejected_candidates.length === 0 ? (
            <p className="mt-4 n-card-sub">Tidak ada kandidat yang ditolak pada analisis ini.</p>
          ) : (
            approval.rejected_candidates.map((cand) => (
              <div key={`${cand.code}-${cand.reason}`} className="mt-4">
                <p className="text-[14px] font-bold text-n-danger">
                  {cand.name}
                  <span className="mx-2">·</span>
                  {REJECTION_REASON_LABELS[cand.reason] ?? cand.reason}
                </p>
                <p className="mt-2 text-[14px] leading-[18px] text-n-muted">{cand.explanation}</p>
              </div>
            ))
          )}
        </Card>
      )}
      <Card title="Draf PO Restok">
        {po ? (
          <>
            <p className="mt-4 n-card-sub">{po.supplierNote}</p>
            <Row
              className="mt-4"
              label={`Pesan ${po.ingredientName}`}
              value={`+${po.recommendedOrderQty.toLocaleString('id-ID')} ${po.unit}`}
              valueClassName="tabular-nums text-n-royal"
            />
            <Row label="Perkiraan biaya" value={formatRp(po.estimatedCostRp)} valueClassName="tabular-nums" />
          </>
        ) : (
          <p className="mt-4 n-card-sub">Belum perlu memesan {targetRadar?.name ?? 'bahan tambahan'}.</p>
        )}
        <button type="button" onClick={() => setDetailView('summary')} className="n-btn-primary mt-5 w-full">
          Kembali ke rekomendasi
        </button>
      </Card>
      {historyCard}
    </>
  );

  const summaryDetail = (
    <>
      <OfferCard title={isPending ? sanitizeDisplayText(payload.headline) : 'Penawaran bundel & upsell'} approval={approval} />

      {isNonTrafficDriverMode1 && (
        <Card title="Bukan menu penarik pelanggan">
          <p className="mt-4 n-card-sub">
            Upsell dilewati. Penyesuaian harga langsung atau pencabutan voucher aman diterapkan pada menu ini.
          </p>
        </Card>
      )}

      {audit && (
        <Card title="Pemeriksaan Keamanan Rencana">
          <p
            className={cn(
              'mt-4 text-[14px] font-bold tabular-nums',
              audit.verdict === 'NEEDS_REVIEW' ? 'text-n-warn' : 'text-n-success'
            )}
          >
            Skor {audit.score}/100 · {audit.checks.filter((c) => c.passed).length}/{audit.checks.length} lolos
            {audit.verdict === 'REVISED_AND_PASS' ? ' · direvisi otomatis' : audit.verdict === 'NEEDS_REVIEW' ? ' · perlu ditinjau' : ''}
          </p>
          <ul className="mt-4 space-y-3.5">
            {audit.checks.map((chk) => (
              <li key={chk.code} className="flex gap-3 text-[14px] leading-[18px] text-n-muted" title={chk.note}>
                <span className={cn('w-3 shrink-0', chk.passed ? 'text-n-muted' : 'text-n-warn')}>
                  {chk.passed ? '✓' : '↻'}
                </span>
                {chk.label}
              </li>
            ))}
          </ul>
          {audit.revisionsApplied.length > 0 && (
            <ul className="mt-4 space-y-1 border-t border-n-line pt-3 text-[12px] leading-4 text-n-muted">
              {audit.revisionsApplied.map((rev, i) => (
                <li key={i}>· {rev}</li>
              ))}
            </ul>
          )}
        </Card>
      )}

      <Card title={`Jejak Analisis (${run.trace.length} langkah)`}>
        <div className="mt-4">
          {showCandidates && (
            <Row
              label={`Kandidat Ditolak (${approval.rejected_candidates.length})`}
              value={
                <button type="button" onClick={() => setDetailView('trace')} className="n-link">
                  Lihat alasan <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              }
            />
          )}
          <Row
            label="Draf PO Restok"
            value={
              <button type="button" onClick={() => setDetailView('trace')} className="n-link">
                Lihat draf <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            }
          />
        </div>
        <button type="button" onClick={() => setDetailView('trace')} className="n-btn-soft mt-1 w-full">
          Buka Jejak Analisis
        </button>
      </Card>
    </>
  );

  const projectionCard = projection && (
    <Card title="Proyeksi Sebelum vs Sesudah" subtitle="Skenario Simulasi · Laba bersih">
      <p className="mt-4 text-[13px] text-n-muted">
        Sebelum{' '}
        <span className="font-bold tabular-nums text-n-navy">
          {formatRp(projection.mode === 'MODE_2_OVERSTOCK' ? projection.beforeNetProfitRp : projection.beforeHorizonProfitRp)}
        </span>
      </p>
      <div className="mt-1">
        {(() => {
          const maxPct = Math.max(1, ...projection.scenarios.map((s) => s.conversionRatePct));
          return projection.scenarios.map((s) => {
            const profit = 'totalNetProfitRp' in s ? s.totalNetProfitRp : s.projectedNetProfitRp;
            return (
              <div key={s.key} className="pt-4">
                <p className="text-[13px] font-bold tabular-nums text-n-navy">
                  {s.conversionRatePct}%
                  <span className="mx-2.5">/</span>
                  {'soldPortions' in s ? `${s.soldPortions} porsi` : s.label}
                  <span className="ml-3">{formatRp(profit)}</span>
                </p>
                <ProgressBar
                  value={(s.conversionRatePct / maxPct) * 100}
                  tone={s.deltaVsBeforeRp < 0 ? 'risk' : 'royal'}
                  className="mt-2.5 bg-n-soft"
                />
              </div>
            );
          });
        })()}
      </div>
      <p className="mt-4 text-[14px] tabular-nums text-n-muted">
        Selisih
        {projection.scenarios.map((s, i) => (
          <span key={s.key} className={s.deltaVsBeforeRp < 0 ? 'text-n-danger' : undefined}>
            {i === 0 ? '  ' : '  /  '}
            {formatSignedRp(s.deltaVsBeforeRp)}
            {projection.mode === 'MODE_1_COST_SPIKE' && ` (${formatPct(s.deltaVsBeforePct)})`}
          </span>
        ))}
      </p>
    </Card>
  );

  const stockProtection = projection?.mode === 'MODE_2_OVERSTOCK' ? projection.stockProtection : undefined;
  const stockCard = isPending && (isMode2StockCheck || approval.proposed_max_quota !== null) && (
    <Card
      title="Stok fisik & kuota"
      subtitle={stockProtection ? `Perlindungan stok bersama · ${stockProtection.ingredientName}` : undefined}
    >
      {stockProtection && (
        <div className="mt-4">
          <Row label="Layak Pakai" value={formatQty(stockProtection.totalUsableQty, stockProtection.unit)} valueClassName="tabular-nums" />
          <Row
            label="Dikunci Menu Utama"
            value={formatQty(stockProtection.reservedForPriorityMenusQty, stockProtection.unit)}
            valueClassName="tabular-nums"
          />
          <Row
            label="Surplus Aman Promo"
            value={formatQty(stockProtection.safeClearanceSurplusQty, stockProtection.unit)}
            valueClassName="tabular-nums text-n-success"
          />
          {stockProtection.protectedMenuNames.length > 0 && (
            <p className="mt-1 text-[12px] leading-4 text-n-muted">
              Dicadangkan untuk {stockProtection.protectedMenuNames.join(', ')}.
            </p>
          )}
        </div>
      )}
      <div className="mt-4 space-y-3">
        {isMode2StockCheck && (
          <PillStepper
            id="hitl-physical-stock"
            label={`Stok fisik ${targetRadar?.name ?? ''}`.trim()}
            value={physicalStock}
            unit={stockUnit.label}
            step={stockStep}
            min={0}
            onChange={setPhysicalStock}
          />
        )}
        {approval.proposed_max_quota !== null && (
          <PillStepper
            id="hitl-daily-quota"
            label="Kuota promo harian"
            value={quotaValue}
            step={5}
            min={1}
            max={1000}
            onChange={(v) => setQuotaValue(Math.round(v))}
          />
        )}
        {quotaChanged && (
          <p className="text-[12px] tabular-nums text-n-muted">Saran Strategi AI: {approval.proposed_max_quota} porsi</p>
        )}
      </div>
      {stockInsufficient && (
        <div className="mt-4 rounded-tile bg-n-danger-bg p-4">
          <p className="text-[14px] font-bold text-n-danger">Stok fisik tidak cukup untuk promo.</p>
          <p className="mt-1.5 text-[13px] leading-[17px] text-n-danger">
            Perbarui stok fisik untuk membuka persetujuan.
          </p>
        </div>
      )}
    </Card>
  );

  const decisionCard = isPending ? (
    <Card title="Keputusan Pemilik" className="hidden lg:block">
      <button
        type="button"
        disabled={stockInsufficient || decisionMutation.isPending}
        onClick={approve}
        className="n-btn-primary mt-5 w-full"
      >
        {decisionMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        Setujui &amp; Terapkan
      </button>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {approval.proposed_max_quota !== null ? (
          <button
            type="button"
            disabled={stockInsufficient || decisionMutation.isPending}
            onClick={approveWithQuota}
            className="n-btn-soft"
            title={`Setujui dengan kuota ${quotaValue} porsi`}
          >
            Ubah Kuota{quotaChanged ? ` · ${quotaValue}` : ''}
          </button>
        ) : (
          <span />
        )}
        <button
          type="button"
          disabled={decisionMutation.isPending}
          onClick={() => setRejectModalOpen(true)}
          className="n-btn-danger"
        >
          Tolak
        </button>
      </div>
      <WebhookToggle
        open={webhookOpen}
        onToggle={() => setWebhookOpen((v) => !v)}
        value={webhookUrl}
        onChange={saveWebhookUrl}
      />
    </Card>
  ) : isRejected ? (
    <Card title="Ditolak">
      <p className="mt-4 text-[14px] font-bold text-n-danger">{approval.rejection_reason ?? 'Ditolak oleh pemilik.'}</p>
      <p className="mt-2 n-card-sub">Halaman toko publik tidak berubah.</p>
      <button type="button" onClick={rerun} disabled={rerunMutation.isPending} className="n-btn-primary mt-5 w-full">
        {rerunMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
        Susun Ulang
      </button>
      {run.parent_run_id && (
        <Link to={`/agent/${run.parent_run_id}`} className="n-btn-soft mt-3 w-full">
          Rencana sebelumnya
        </Link>
      )}
    </Card>
  ) : (
    <Card title={statusMeta.label}>
      {finalQuota !== null && (
        <p className="mt-4 text-[14px] font-bold tabular-nums text-n-success">
          Kuota {finalQuota} porsi per hari
          {approval.modified_max_quota !== null && approval.proposed_max_quota !== null && (
            <span className="font-normal text-n-muted"> (saran {approval.proposed_max_quota})</span>
          )}
        </p>
      )}
      {store && (
        <a href={`/toko/${store.slug}`} target="_blank" rel="noreferrer" className="n-btn-primary mt-5 w-full">
          Buka Halaman Toko
        </a>
      )}
      <Link to={`/evaluations?approvalId=${approval.id}`} className="n-btn-soft mt-3 w-full">
        Evaluasi Hari+3
      </Link>
    </Card>
  );

  function rejectModal() {
    return (
      <div
        className="animate-backdrop fixed inset-0 z-[90] flex items-end justify-center bg-n-navy/45 sm:items-center sm:p-4"
        onClick={(e) => {
          if (e.target === e.currentTarget) setRejectModalOpen(false);
        }}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-title"
          className="animate-sheet w-full max-w-[500px] rounded-t-card bg-white p-6 sm:rounded-card"
        >
          <h2 id="reject-title" className="n-card-title">
            Tolak Rekomendasi
          </h2>
          <label htmlFor="hitl-reject-reason" className="n-label mt-6 block">
            Alasan penolakan · minimal 3 karakter
          </label>
          <input
            id="hitl-reject-reason"
            autoFocus
            value={rejectReason}
            onChange={(e) => {
              setRejectReason(e.target.value);
              if (rejectError) setRejectError(null);
            }}
            placeholder="Contoh: 'kurang cocok, ganti menu lain' atau 'cokelat naik 10%'"
            className="mt-2 h-[46px] w-full rounded-field bg-[#EFF5FD] px-4 text-[14px] font-medium text-n-navy outline-none placeholder:text-n-muted focus:ring-2 focus:ring-n-royal/30"
            aria-invalid={Boolean(rejectError)}
          />
          {rejectError && <p className="mt-2 text-[12px] font-bold text-n-danger">{rejectError}</p>}
          {decisionMutation.isPending && (
            <p className="mt-2 text-[12px] font-bold text-n-royal">Menyusun ulang strategi dan memeriksa 6 batas keamanan...</p>
          )}

          {payload.upsellActions.length > 0 && (
            <div className="mt-4">
              <p className="text-[14px] text-n-muted">Kecualikan menu saat menyusun ulang</p>
              <p className="mt-1 text-[12px] leading-[17px] text-n-muted">
                Bila alasanmu menolak menu, usulan saat ini otomatis dikecualikan. Bila hanya menambah info harga atau stok baru, menu yang masih valid tetap dipertahankan.
              </p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {payload.upsellActions.map((u) => {
                  const active = excludedCodes.includes(u.upsellMenuCode);
                  return (
                    <button
                      key={u.upsellMenuCode}
                      type="button"
                      onClick={() => toggleExcludeCode(u.upsellMenuCode)}
                      aria-pressed={active}
                      className={active ? 'n-chip bg-n-danger-bg text-n-danger' : 'n-chip-off'}
                    >
                      {menuNames.get(u.upsellMenuCode) ?? u.upsellMenuCode}
                      {active && ' · dikecualikan'}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <button
            type="button"
            disabled={decisionMutation.isPending}
            onClick={() => handleRejectSubmit(true)}
            className="n-btn-danger mt-5 w-full"
          >
            {decisionMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Tolak &amp; Susun Ulang
          </button>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={decisionMutation.isPending}
              onClick={() => handleRejectSubmit(false)}
              className="n-btn-danger"
            >
              Tolak Saja
            </button>
            <button type="button" onClick={() => setRejectModalOpen(false)} className="n-btn-soft">
              Tutup
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={cn('space-y-5', isPending && 'pb-24 lg:pb-0')}>
      {header}
      {hero}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,607fr)_minmax(0,477fr)]">
        <div className="space-y-5">{detailView === 'trace' ? traceDetail : summaryDetail}</div>
        <div className="space-y-5 lg:sticky lg:top-6">
          {projectionCard}
          {stockCard}
          {decisionCard}
          {isRejected && detailView === 'summary' && historyCard}
        </div>
      </div>

      {/* Mobile sticky decision bar */}
      {isPending && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-n-line bg-n-cream/95 p-3 backdrop-blur-sm lg:hidden">
          <div className="flex gap-2">
            <button
              type="button"
              disabled={decisionMutation.isPending}
              onClick={() => setRejectModalOpen(true)}
              className="n-btn-danger px-6"
            >
              Tolak
            </button>
            <button
              type="button"
              disabled={stockInsufficient || decisionMutation.isPending}
              onClick={approveSmart}
              className="n-btn-primary flex-1"
            >
              {decisionMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Setujui &amp; Terapkan
            </button>
          </div>
        </div>
      )}

      {rejectModalOpen && rejectModal()}
    </div>
  );
}

/** Stepper kotak "Label  [ −  nilai  + ]" (Page 1, Tinjau promo). */
function BoxStepper({
  id,
  label,
  value,
  unit,
  step,
  min,
  max,
  onChange,
}: {
  id: string;
  label: string;
  value: number;
  unit?: string;
  step: number;
  min: number;
  max?: number;
  onChange: (value: number) => void;
}) {
  const clamp = (v: number) => Math.max(min, max !== undefined ? Math.min(max, v) : v);
  const decimals = step < 1 ? 1 : 0;
  return (
    <div className="flex items-center justify-between gap-4">
      <label htmlFor={id} className="text-[16px] font-bold text-n-navy sm:text-[17px]">
        {label}
        {unit && <span className="ml-1.5 text-[13px] font-medium text-n-muted">({unit})</span>}
      </label>
      <div className="flex h-[51px] w-[164px] shrink-0 items-center justify-between rounded-tile bg-n-soft px-2 text-n-royal sm:w-[224px]">
        <button
          type="button"
          onClick={() => onChange(clamp(Number((value - step).toFixed(decimals))))}
          className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-white/70"
          aria-label={`Kurangi ${label.toLowerCase()}`}
        >
          <Minus className="h-4 w-4" strokeWidth={2.5} />
        </button>
        <input
          id={id}
          type="number"
          inputMode="decimal"
          step={step}
          min={min}
          max={max}
          value={value}
          onChange={(e) => onChange(clamp(Number(e.target.value) || 0))}
          className="w-20 bg-transparent text-center text-[20px] font-bold tabular-nums text-n-navy outline-none"
        />
        <button
          type="button"
          onClick={() => onChange(clamp(Number((value + step).toFixed(decimals))))}
          className="flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-white/70"
          aria-label={`Tambah ${label.toLowerCase()}`}
        >
          <Plus className="h-4 w-4" strokeWidth={2.5} />
        </button>
      </div>
    </div>
  );
}

function WebhookToggle({
  open,
  onToggle,
  value,
  onChange,
}: {
  open: boolean;
  onToggle: () => void;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls="nalaris-webhook-panel"
        className="mt-5 text-left text-[15px] font-medium text-n-muted transition-colors hover:text-n-royal"
      >
        Notifikasi webhook {value.trim() ? <span className="text-n-success">aktif</span> : 'nonaktif'}
      </button>
      {open && (
        <div id="nalaris-webhook-panel" className="animate-pop mt-3">
          <label htmlFor="nalaris-webhook" className="n-label">
            URL HTTPS Discord, Slack, atau n8n. Dikirim setelah Anda menyetujui.
          </label>
          <input
            id="nalaris-webhook"
            name="webhookUrl"
            type="url"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder="https://discord.com/api/webhooks/..."
            className="n-input mt-2 font-mono text-[12px]"
          />
        </div>
      )}
    </>
  );
}
