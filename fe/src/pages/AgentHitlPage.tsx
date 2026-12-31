import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Loader2, Minus, Plus } from 'lucide-react';
import { AutoAgentPanel } from '@/components/agent/AutoAgentPanel';
import { Card, HeroCard, menuPhoto, PageHeader, PillTabs, ProgressBar, Row, usePageTitle } from '@/components/ds';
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

const OVERSTOCK_QUICK_TEXT =
  'Cek bahan baku yang berisiko kedaluwarsa dan susun promo pasangan yang aman.';

const COST_SPIKE_QUICK_TEXT =
  'Harga bahan baku utama naik 20%, lindungi margin menu tanpa perang diskon.';

const MODE_LABEL: Record<AgentMode, string> = {
  MODE_1_COST_SPIKE: 'Harga Naik',
  MODE_2_OVERSTOCK: 'Stok Berlebih',
  MODE_3_READONLY_QUERY: 'Cek Cepat',
};

/** Rapikan teks dari agen: tanpa tanda pisah panjang dan tanpa kode internal dalam kurung, mis. "Bubuk Matcha (ING-04)". */
function sanitizeDisplayText(text: string): string {
  return text
    .replace(/\s*\u2014\s*/g, ', ')
    .replace(/\s*\((?:ING-\d{1,4}|M\d{1,4})\)/g, '');
}

function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatListId(items: string[]): string {
  if (items.length === 0) return '';
  if (items.length === 1) return items[0]!;
  if (items.length === 2) return `${items[0]} dan ${items[1]}`;
  return `${items.slice(0, -1).join(', ')}, dan ${items[items.length - 1]}`;
}

function eyebrowSourceLabel(run: {
  trigger_type: string;
  mode: AgentMode;
}): string {
  if (run.trigger_type === 'FULL_STORE_AUDIT') return 'AUDIT TOKO';
  if (run.mode === 'MODE_2_OVERSTOCK') return 'STOK BERLEBIH';
  if (run.mode === 'MODE_1_COST_SPIKE') return 'HARGA NAIK';
  return 'CEK CEPAT';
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

function profitStatusBadge(deltaRp: number): {
  label: string;
  className: string;
} {
  if (deltaRp > 0) {
    return { label: 'Menguntungkan', className: 'bg-n-success-bg text-n-success' };
  }
  if (deltaRp < 0) {
    return { label: 'Berisiko rugi', className: 'bg-n-danger-bg text-n-danger' };
  }
  return { label: 'Impas', className: 'bg-n-soft text-n-muted' };
}

/** Soft pill stepper: "-  Label  value unit  +". */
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
    <div
      className={cn(
        'flex h-11 items-center gap-1 rounded-full bg-n-soft px-1.5 text-n-royal',
        disabled && 'opacity-60'
      )}
    >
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

/** Stepper kotak "Label  [ -  nilai  + ]". */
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
      <label htmlFor={id} className="text-[15px] font-bold text-n-navy sm:text-[16px]">
        {label}
        {unit && <span className="ml-1.5 text-[13px] font-medium text-n-muted">({unit})</span>}
      </label>
      <div className="flex h-[51px] w-[164px] shrink-0 items-center justify-between rounded-tile bg-n-soft px-2 text-n-royal sm:w-[216px]">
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

function TraceList({
  trace,
  numbered = 'plain',
}: {
  trace: AgentRunDetailResponse['trace'];
  numbered?: 'plain' | 'padded';
}) {
  return (
    <ol className="mt-4 space-y-3.5">
      {trace.map((step) => (
        <li key={step.stepOrder} className="flex gap-3 text-[14px] leading-[18px]">
          <span className="w-6 shrink-0 tabular-nums text-n-muted">
            {numbered === 'padded' ? String(step.stepOrder).padStart(2, '0') : step.stepOrder}
          </span>
          <div className="min-w-0">
            <p className="font-medium text-n-navy">{sanitizeDisplayText(step.traceTitle)}</p>
            {step.traceFacts.length > 0 && (
              <ul className="mt-1.5 space-y-1 text-[12px] leading-4 tabular-nums text-n-muted">
                {step.traceFacts.map((fact, idx) => (
                  <li key={idx}>· {sanitizeDisplayText(fact)}</li>
                ))}
              </ul>
            )}
            {step.traceRationale && (
              <p className="mt-1.5 text-[12px] leading-4 text-n-faint">
                {sanitizeDisplayText(step.traceRationale)}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

function ChannelSafetyList({
  channelSafety,
}: {
  channelSafety: NonNullable<
    Extract<Approval['projection'], { mode: 'MODE_2_OVERSTOCK' }>['channelSafety']
  >;
}) {
  if (channelSafety.length === 0) return null;
  const clearance = channelSafety
    .filter((c) => c.status === 'CLEARANCE_ONLY')
    .map((c) => formatSalesChannel(c.channel));
  const lossRisk = channelSafety
    .filter((c) => c.status === 'LOSS_RISK')
    .map((c) => formatSalesChannel(c.channel));

  return (
    <section className="n-card">
      <h2 className="text-[20px] font-bold text-n-navy sm:text-[22px]">Margin per kanal</h2>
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
              ch.status === 'LOSS_RISK'
                ? 'text-n-danger'
                : ch.status === 'CLEARANCE_ONLY'
                  ? 'text-n-warn'
                  : 'text-n-navy'
            )}
          />
        ))}
      </div>
      {(clearance.length > 0 || lossRisk.length > 0) && (
        <p className="mt-3 text-[13px] font-bold leading-5 text-n-warn">
          {clearance.length > 0 && `Khusus cuci gudang di ${formatListId(clearance)}.`}
          {lossRisk.length > 0 && (
            <span className="text-n-danger">
              {clearance.length > 0 ? ' ' : ''}
              Hindari promo di {formatListId(lossRisk)} karena berisiko rugi.
            </span>
          )}
        </p>
      )}
    </section>
  );
}

/** Lapis 3: accordion detail lengkap di tempat dengan animasi buka/tutup halus 250ms ease-out. */
function DetailAccordion({
  open,
  onToggle,
  run,
  approval,
  showCandidates,
  fallbackIngredientName,
}: {
  open: boolean;
  onToggle: () => void;
  run: AgentRunDetailResponse;
  approval: Approval;
  showCandidates: boolean;
  fallbackIngredientName: string;
}) {
  const payload = approval.proposed_payload;
  const audit = payload.criticAudit;
  const po = payload.purchaseOrderDraft;
  const passedChecks = audit ? audit.checks.filter((c) => c.passed).length : 0;

  return (
    <section className="n-card overflow-hidden p-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls="nalaris-layer3-drawer"
        className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-n-soft/40 sm:px-6 sm:py-5"
      >
        <div className="min-w-0">
          <p className="text-[16px] font-bold text-n-navy sm:text-[18px]">
            Lihat Jejak Analisis &amp; Draf PO
          </p>
          <p className="mt-0.5 text-[13px] font-medium text-n-muted">
            {run.trace.length} langkah analisis
            {audit ? ` · ${passedChecks}/${audit.checks.length} pemeriksaan lolos` : ''}
            {showCandidates ? ` · ${approval.rejected_candidates.length} kandidat ditolak` : ''}
            {po ? ` · Draf PO tersedia` : ''}
          </p>
        </div>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-n-soft text-n-royal">
          <ChevronDown
            style={{ transitionDuration: '250ms' }}
            className={cn(
              'h-4 w-4 transition-transform ease-out',
              open && 'rotate-180'
            )}
          />
        </span>
      </button>

      <div
        id="nalaris-layer3-drawer"
        style={{ transitionDuration: '250ms' }}
        className={cn(
          'grid transition-[grid-template-rows,opacity] ease-out',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        )}
      >
        <div className="overflow-hidden">
          <div className="space-y-5 border-t border-n-line px-5 py-5 sm:px-6">
            {audit && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-[16px] font-bold text-n-navy">
                    Pemeriksaan Keamanan ({audit.checks.length} Aturan)
                  </h3>
                  <span
                    className={cn(
                      'n-chip h-7 px-3 text-[12px]',
                      audit.verdict === 'NEEDS_REVIEW'
                        ? 'bg-n-warn-bg text-n-warn'
                        : 'bg-n-success-bg text-n-success'
                    )}
                  >
                    Skor {audit.score}/100 · {passedChecks}/{audit.checks.length} lolos
                  </span>
                </div>
                <ul className="mt-3 space-y-2.5">
                  {audit.checks.map((chk) => (
                    <li
                      key={chk.code}
                      className="rounded-tile bg-n-cream px-3.5 py-2.5 text-[13px] leading-[18px]"
                    >
                      <p className="flex items-start gap-2 font-bold text-n-navy">
                        <span className={cn('shrink-0', chk.passed ? 'text-n-success' : 'text-n-warn')}>
                          {chk.passed ? '✓' : '↻'}
                        </span>
                        <span>{chk.label}</span>
                      </p>
                      <p className="mt-1 pl-5 text-[12px] text-n-muted">{sanitizeDisplayText(chk.note)}</p>
                    </li>
                  ))}
                </ul>
                {audit.revisionsApplied.length > 0 && (
                  <div className="mt-3 rounded-tile bg-n-warn-bg px-3.5 py-2.5 text-[12px] leading-4 text-n-warn">
                    <p className="font-bold">Revisi otomatis diterapkan:</p>
                    <ul className="mt-1 space-y-1">
                      {audit.revisionsApplied.map((rev, idx) => (
                        <li key={idx}>· {sanitizeDisplayText(rev)}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="border-t border-n-line pt-4">
              <h3 className="text-[16px] font-bold text-n-navy">
                Jejak Analisis ({run.trace.length} langkah)
              </h3>
              <p className="mt-1 text-[12px] font-medium text-n-muted">
                Sumber orkestrasi: {run.used_fallback ? 'Mesin deterministik lokal' : 'Orkestrasi Gemini'} · {run.tokens.tool_output_tokens.toLocaleString('id-ID')} token tool
              </p>
              <TraceList trace={run.trace} numbered="padded" />
            </div>

            {showCandidates && (
              <div className="border-t border-n-line pt-4">
                <h3 className="text-[16px] font-bold text-n-navy">
                  Kandidat Ditolak ({approval.rejected_candidates.length})
                </h3>
                {approval.rejected_candidates.length === 0 ? (
                  <p className="mt-2 text-[13px] text-n-muted">
                    Tidak ada kandidat yang ditolak pada analisis ini.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2.5">
                    {approval.rejected_candidates.map((cand) => (
                      <div
                        key={`${cand.code}-${cand.reason}`}
                        className="rounded-tile bg-n-cream px-3.5 py-2.5"
                      >
                        <p className="text-[13px] font-bold text-n-danger">
                          {cand.name}
                          <span className="mx-1.5">·</span>
                          {REJECTION_REASON_LABELS[cand.reason] ?? cand.reason}
                        </p>
                        <p className="mt-1 text-[12px] leading-4 text-n-muted">
                          {sanitizeDisplayText(cand.explanation)}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="border-t border-n-line pt-4">
              <h3 className="text-[16px] font-bold text-n-navy">Draf PO Restok</h3>
              {po ? (
                <div className="mt-3">
                  <p className="text-[13px] text-n-muted">{sanitizeDisplayText(po.supplierNote)}</p>
                  <Row
                    className="mt-3"
                    label={`Pesan ${po.ingredientName}`}
                    value={`+${po.recommendedOrderQty.toLocaleString('id-ID')} ${po.unit}`}
                    valueClassName="tabular-nums text-n-royal"
                  />
                  <Row
                    label="Perkiraan biaya"
                    value={formatRp(po.estimatedCostRp)}
                    valueClassName="tabular-nums"
                  />
                  <Row
                    label="Cakupan stok"
                    value={`${po.targetCoverageDays} hari`}
                    valueClassName="tabular-nums"
                  />
                </div>
              ) : (
                <p className="mt-2 text-[13px] text-n-muted">
                  Belum perlu memesan {fallbackIngredientName || 'bahan tambahan'} pada siklus ini.
                </p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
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
        className="mt-4 flex w-full items-center justify-between text-left text-[14px] font-medium text-n-muted transition-colors hover:text-n-royal"
      >
        <span>
          Notifikasi webhook {value.trim() ? <span className="font-bold text-n-success">aktif</span> : 'nonaktif'}
        </span>
        <ChevronDown
          style={{ transitionDuration: '250ms' }}
          className={cn(
            'h-4 w-4 transition-transform ease-out',
            open && 'rotate-180'
          )}
        />
      </button>
      <div
        id="nalaris-webhook-panel"
        style={{ transitionDuration: '250ms' }}
        className={cn(
          'grid transition-[grid-template-rows,opacity] ease-out',
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        )}
      >
        <div className="overflow-hidden">
          <div className="pt-3">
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
        </div>
      </div>
    </>
  );
}

export default function AgentHitlPage() {
  usePageTitle('Strategi AI');
  const { store } = useAuth();
  const { runId: routeRunId } = useParams<{ runId?: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [pageTab, setPageTab] = useState<'audit' | 'history'>('audit');
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);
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

  const catalogQuery = useQuery({
    queryKey: ['catalog', store?.id],
    queryFn: api.getCatalog,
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
    // Saran yang menunggu keputusan dipantau berkala agar keputusan dari Telegram langsung terlihat.
    refetchInterval: (query) => {
      const data = query.state.data;
      if (data?.status === 'RUNNING') return 800;
      if (data?.approval?.status === 'PENDING_APPROVAL') return 5000;
      return false;
    },
  });

  const run = runQuery.data;
  const approval = run?.approval ?? null;

  const approvalStatus = approval?.status;
  useEffect(() => {
    if (approvalStatus && approvalStatus !== 'PENDING_APPROVAL') {
      void queryClient.invalidateQueries({ queryKey: ['agent-runs'] });
      void queryClient.invalidateQueries({ queryKey: ['overview'] });
    }
  }, [approvalStatus, queryClient]);

  const targetRadar = overviewQuery.data?.inventory_radar.find(
    (r) => r.code === (approval?.target_ingredient_code ?? 'ING-01')
  );
  const stockUnit = displayUnit(targetRadar?.unit);
  const stockStep = stockUnit.factor > 1 ? 0.1 : 1;
  const dailyUsageDisplay = targetRadar ? targetRadar.avgDailyUsage / stockUnit.factor : 0;

  const menuNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of overviewQuery.data?.menu_matrix.items ?? []) {
      map.set(item.code, item.name);
    }
    for (const item of catalogQuery.data?.menus ?? []) {
      if (!map.has(item.code)) map.set(item.code, item.name);
    }
    return map;
  }, [overviewQuery.data?.menu_matrix.items, catalogQuery.data?.menus]);

  const runs = runsQuery.data?.runs ?? [];
  const allGroupedRuns = useMemo(() => {
    const byId = new Map(runs.map((r) => [r.run_id, r]));
    const rootOf = (id: string): string => {
      let current = id;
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
        const versions = [...items].sort(
          (a, b) => new Date(a.started_at).getTime() - new Date(b.started_at).getTime()
        );
        return { rootId, versions, latest: versions[versions.length - 1]! };
      })
      .sort(
        (a, b) =>
          new Date(b.latest.started_at).getTime() - new Date(a.latest.started_at).getTime()
      );
  }, [runs]);

  const activeGroup =
    allGroupedRuns.find((g) => g.versions.some((v) => v.run_id === activeRunId)) ?? null;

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
    setDetailDrawerOpen(false);
    setPageTab('audit');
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
            description: 'Strategi AI sudah menyusun rencana alternatif.',
          });
          navigate(`/agent/${res.replan_run_id}`);
        } else {
          pushToast({
            variant: 'warning',
            title: 'Draf ditolak',
            description: 'Halaman toko publik tidak berubah.',
          });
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
    mutationFn: (params: { trigger_type: TriggerType; trigger_text: string }) =>
      api.createAgentRun(params),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['agent-runs'] });
      setAskOpen(false);
      setAskText('');
      setPageTab('audit');
      navigate(`/agent/${res.run_id}`);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Analisis AI belum bisa dijalankan.';
      pushToast({ variant: 'error', title: 'Permintaan belum diproses', description: msg });
    },
  });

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

  const storeName = overviewQuery.data?.store?.name ?? store?.name ?? 'Toko Anda';

  const runAsk = (text: string, triggerType: TriggerType = 'FREE_TEXT') => {
    const trimmed = text.trim();
    if (trimmed.length < 3) return;
    rerunMutation.mutate({ trigger_type: triggerType, trigger_text: trimmed });
  };

  const askCard = (
    <Card title="Investigasi Baru" subtitle="Pilih jenis investigasi atau tulis kondisi toko Anda.">
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={rerunMutation.isPending}
          onClick={() => runAsk(OVERSTOCK_QUICK_TEXT, 'FREE_TEXT')}
          className="n-chip-off"
        >
          Stok berlebih
        </button>
        <button
          type="button"
          disabled={rerunMutation.isPending}
          onClick={() => runAsk(COST_SPIKE_QUICK_TEXT, 'FREE_TEXT')}
          className="n-chip-off"
        >
          Harga naik
        </button>
        <button
          type="button"
          disabled={rerunMutation.isPending}
          onClick={() => runAsk(FULL_AUDIT_TEXT, 'FULL_STORE_AUDIT')}
          className="n-chip-off"
        >
          Audit toko
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runAsk(askText);
        }}
        className="mt-4"
      >
        <label htmlFor="agent-ask" className="n-label block">
          Pertanyaan bebas
        </label>
        <input
          id="agent-ask"
          value={askText}
          onChange={(e) => setAskText(e.target.value)}
          placeholder="Contoh: Harga susu naik 20%, apa saran promo?"
          className="mt-2 h-[46px] w-full rounded-field bg-[#EFF5FD] px-4 text-[14px] font-medium text-n-navy outline-none placeholder:text-n-muted focus:ring-2 focus:ring-n-royal/30"
        />
        <button
          type="submit"
          disabled={rerunMutation.isPending || askText.trim().length < 3}
          className="n-btn-primary mt-3.5 w-full"
        >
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
          <button
            type="button"
            onClick={() => setAskOpen((v) => !v)}
            aria-expanded={askOpen}
            className="n-btn-primary px-7 sm:px-9"
          >
            <Plus className="h-4 w-4" />
            Investigasi baru
          </button>
        }
      />
      <PillTabs
        items={[
          {
            key: 'audit',
            label: 'Audit Toko',
            active: pageTab === 'audit',
            onClick: () => setPageTab('audit'),
          },
          {
            key: 'history',
            label: `Riwayat${allGroupedRuns.length > 0 ? ` (${allGroupedRuns.length})` : ''}`,
            active: pageTab === 'history',
            onClick: () => setPageTab('history'),
          },
        ]}
      />
      {askOpen && <div className="animate-pop lg:max-w-[520px]">{askCard}</div>}
      <AutoAgentPanel />
    </div>
  );

  const revisionPills =
    activeGroup && activeGroup.versions.length > 1 ? (
      <div className="mb-4 border-b border-n-line pb-4">
        <p className="n-label">Revisi investigasi ini</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {activeGroup.versions.map((ver, idx) => (
            <span key={ver.run_id} className="flex items-center gap-1.5">
              {idx > 0 && <span className="text-[12px] text-n-haze">→</span>}
              <Link
                to={`/agent/${ver.run_id}`}
                aria-current={ver.run_id === activeRunId ? 'page' : undefined}
                className={cn(
                  'n-chip h-8 px-3 text-[12px]',
                  ver.run_id === activeRunId
                    ? 'bg-n-royal text-white'
                    : 'bg-n-soft text-n-royal hover:bg-n-soft-hover'
                )}
              >
                v{idx + 1} · {versionStatus(ver)}
              </Link>
            </span>
          ))}
        </div>
      </div>
    ) : null;

  const historyTabView = (
    <Card
      title="Riwayat Investigasi"
      subtitle="Arsip seluruh investigasi toko beserta status keputusan dan jumlah revisinya."
    >
      {allGroupedRuns.length === 0 ? (
        <p className="mt-4 text-[14px] text-n-muted">
          Belum ada riwayat investigasi. Klik tombol Investigasi baru untuk memulai.
        </p>
      ) : (
        <div className="mt-4 divide-y divide-n-divider">
          {allGroupedRuns.map((group) => {
            const isActiveGroup = group.versions.some((v) => v.run_id === activeRunId);
            const revCount = group.versions.length;
            const categoryLabel =
              group.latest.trigger_type === 'FULL_STORE_AUDIT'
                ? 'Audit Toko'
                : MODE_LABEL[group.latest.mode] ?? 'Analisis';
            const statusText = versionStatus(group.latest);
            return (
              <button
                key={group.rootId}
                type="button"
                onClick={() => {
                  setPageTab('audit');
                  navigate(`/agent/${group.latest.run_id}`);
                }}
                className="flex w-full flex-wrap items-center justify-between gap-3 py-3.5 text-left transition-colors hover:text-n-royal"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={cn(
                        'text-[14px] font-bold',
                        isActiveGroup ? 'text-n-royal' : 'text-n-navy'
                      )}
                    >
                      {categoryLabel}
                    </span>
                    <span
                      className={cn(
                        'n-chip h-6 px-2.5 text-[11px]',
                        group.latest.approval_status === 'REJECTED'
                          ? 'bg-n-danger-bg text-n-danger'
                          : group.latest.approval_status === 'APPROVED' ||
                              group.latest.approval_status === 'MODIFIED_APPROVED'
                            ? 'bg-n-success-bg text-n-success'
                            : 'bg-n-soft text-n-royal'
                      )}
                    >
                      {statusText}
                    </span>
                    <span className="text-[12px] font-medium text-n-muted">
                      {revCount > 1 ? `${revCount} revisi` : '1 versi'}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-[13px] text-n-muted">
                    {sanitizeDisplayText(group.latest.trigger_text)}
                  </p>
                </div>
                <span className="shrink-0 text-[13px] font-medium tabular-nums text-n-muted">
                  {formatClock(group.latest.started_at)}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </Card>
  );

  if (pageTab === 'history') {
    return (
      <div className="space-y-5">
        {header}
        {runsQuery.isLoading ? <Skeleton className="h-64 w-full rounded-card" /> : historyTabView}
      </div>
    );
  }

  if (runsQuery.isLoading || (activeRunId && runQuery.isLoading)) {
    return (
      <div className="space-y-5">
        {header}
        <Skeleton className="h-[225px] w-full rounded-card" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,587fr)_minmax(0,490fr)]">
          <Skeleton className="h-96 rounded-card" />
          <Skeleton className="h-72 rounded-card" />
        </div>
      </div>
    );
  }

  if (!activeRunId || !run) {
    return (
      <div className="space-y-5">
        {header}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,607fr)_minmax(0,477fr)]">
          <Card
            title="Belum ada investigasi AI"
            subtitle="Pilih jenis investigasi di samping atau mulai dari peringatan di halaman Ringkasan."
          >
            <Link to="/dashboard" className="n-btn-soft mt-4 w-full">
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
    setExcludedCodes((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  };

  const isMode2StockCheck =
    run.mode === 'MODE_2_OVERSTOCK' && Boolean(approval?.target_ingredient_code);
  const stockInsufficient =
    isMode2StockCheck &&
    (physicalStock <= 0 || (dailyUsageDisplay > 0 && physicalStock <= dailyUsageDisplay));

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

  const quotaChanged =
    approval?.proposed_max_quota != null && quotaValue !== approval.proposed_max_quota;
  const approveSmart = () => (quotaChanged ? approveWithQuota() : approve());

  const rerun = () => {
    const type: TriggerType = (
      ['FREE_TEXT', 'WATCHDOG', 'FULL_STORE_AUDIT'] as const
    ).includes(run.trigger_type as TriggerType)
      ? (run.trigger_type as TriggerType)
      : 'FREE_TEXT';
    rerunMutation.mutate({ trigger_type: type, trigger_text: run.trigger_text });
  };

  /* ---------- Running / Failed / Read-only ---------- */
  if (
    run.status === 'RUNNING' ||
    run.status === 'FAILED' ||
    run.status === 'COMPLETED_READONLY' ||
    !approval
  ) {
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
                  : 'Mode Baca Saja · Halaman Toko Tidak Berubah'
            }
          >
            {revisionPills}
            <p className="mt-3 text-[14px] leading-[18px] text-n-muted">
              {running || failed
                ? `“${sanitizeDisplayText(run.trigger_text)}”`
                : sanitizeDisplayText(
                    run.summary_text ?? 'Pertanyaan dijawab tanpa membuat draf promo.'
                  )}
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
              <button
                type="button"
                onClick={rerun}
                disabled={rerunMutation.isPending}
                className="n-btn-primary mt-6 w-full"
              >
                {rerunMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Jalankan Ulang
              </button>
            ) : (
              <Link to="/dashboard" className="n-btn-primary mt-6 w-full">
                Kembali ke Ringkasan
              </Link>
            )}
          </Card>
          {run.trace.length > 0 && (
            <Card title={`Jejak Analisis (${run.trace.length} langkah)`}>
              <TraceList trace={run.trace} numbered="padded" />
            </Card>
          )}
        </div>
      </div>
    );
  }

  /* ---------- Active Approval Flow (3-Layer Progressive Disclosure) ---------- */
  const payload = approval.proposed_payload;
  const projection = approval.projection;
  const isPending = approval.status === 'PENDING_APPROVAL';
  const isRejected = approval.status === 'REJECTED';
  const statusMeta = APPROVAL_STATUS_META[approval.status];
  const finalQuota = approval.modified_max_quota ?? approval.proposed_max_quota;
  const firstUpsell = payload.upsellActions[0];
  const audit = payload.criticAudit;
  const isNonTrafficDriverMode1 =
    projection.mode === 'MODE_1_COST_SPIKE' && !projection.isTrafficDriver;
  const showCandidates = !isNonTrafficDriverMode1;

  const hasValidUpsell = payload.upsellActions.length > 0;
  const hasActionablePlan =
    hasValidUpsell || (run.mode === 'MODE_1_COST_SPIKE' && Boolean(payload.promoAction));
  const approvalBlockedByNoUpsell =
    !hasActionablePlan || (projection.mode === 'MODE_2_OVERSTOCK' && !hasValidUpsell);
  const approveDisabled =
    stockInsufficient || approvalBlockedByNoUpsell || decisionMutation.isPending;

  const upsellMenuName = firstUpsell
    ? menuNames.get(firstUpsell.upsellMenuCode) ?? firstUpsell.upsellMenuCode
    : null;
  const anchorMenuName = firstUpsell
    ? menuNames.get(firstUpsell.anchorMenuCode) ?? firstUpsell.anchorMenuCode
    : null;
  const ingredientName =
    (projection.mode === 'MODE_2_OVERSTOCK' ? projection.stockProtection?.ingredientName : null) ??
    targetRadar?.name ??
    null;

  const dynamicHeroPhoto = upsellMenuName ? menuPhoto(upsellMenuName) : null;
  const fallbackHeroPhoto = run.mode === 'MODE_1_COST_SPIKE' ? 'barista' : 'latte';

  // Angka utama memakai skenario tengah (moderat), bukan yang paling optimis, agar keputusan tidak bias.
  // Rencana yang tidak bisa disetujui tidak menampilkan estimasi laba sama sekali.
  const bestScenario = approvalBlockedByNoUpsell
    ? null
    : projection.scenarios[Math.floor((projection.scenarios.length - 1) / 2)] ?? null;
  const bestNetDeltaRp = bestScenario?.deltaVsBeforeRp ?? 0;
  const profitBadge = profitStatusBadge(bestNetDeltaRp);

  const preBatchPenaltyRp =
    projection.mode === 'MODE_2_OVERSTOCK' &&
    bestScenario &&
    'unusedPreBatchPenaltyRp' in bestScenario
      ? bestScenario.unusedPreBatchPenaltyRp
      : 0;
  const showPreBatchWarning = preBatchPenaltyRp > 0 && bestNetDeltaRp < 0;

  const sp = projection.mode === 'MODE_2_OVERSTOCK' ? projection.stockProtection : undefined;
  const targetMenuCatalog = firstUpsell
    ? (catalogQuery.data?.menus ?? []).find((m) => m.code === firstUpsell.upsellMenuCode)
    : undefined;
  const recipeQtyPerServing =
    targetMenuCatalog && sp
      ? targetMenuCatalog.recipes.find((r) => r.ingredient_code === sp.ingredientCode)
          ?.qty_per_serving ?? 0
      : 0;
  const proposedQuota = approval.proposed_max_quota ?? (projection.mode === 'MODE_2_OVERSTOCK' ? projection.maxQuota : null);
  const impliedQtyPerServing =
    recipeQtyPerServing > 0
      ? recipeQtyPerServing
      : sp && proposedQuota && proposedQuota > 0
        ? Math.round(sp.safeClearanceSurplusQty / proposedQuota)
        : 0;

  const promoPrice =
    firstUpsell?.promoPriceRp ??
    (projection.mode === 'MODE_2_OVERSTOCK' ? projection.promoPriceRp : null);

  const channelSafety =
    projection.mode === 'MODE_2_OVERSTOCK'
      ? projection.channelSafety ??
        evaluateChannelPromoSafetyLocal({
          promoPriceRp: projection.promoPriceRp,
          fullHppRp: projection.fullHppRp,
          incrementalNewCostRp: projection.incrementalNewCostRp,
        })
      : [];

  const heroFacts = [
    upsellMenuName ? `Menu upsell: ${upsellMenuName}` : 'Belum ada kandidat upsell valid',
    ingredientName ? `Bahan: ${ingredientName}` : null,
    projection.mode === 'MODE_2_OVERSTOCK' && sp
      ? `Surplus ${formatQty(sp.safeClearanceSurplusQty, sp.unit)}`
      : null,
    projection.mode === 'MODE_2_OVERSTOCK' && targetRadar
      ? `Kedaluwarsa ${targetRadar.dteDays <= 1 ? 'dalam 1 hari' : `dalam ${Math.round(targetRadar.dteDays)} hari`}`
      : null,
  ].filter(Boolean);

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
          {rejectError && (
            <p className="mt-2 text-[12px] font-bold text-n-danger">{rejectError}</p>
          )}
          {decisionMutation.isPending && (
            <p className="mt-2 text-[12px] font-bold text-n-royal">
              Menyusun ulang strategi dan memeriksa 6 batas keamanan...
            </p>
          )}

          {payload.upsellActions.length > 0 && (
            <div className="mt-4">
              <p className="text-[14px] text-n-muted">Kecualikan menu saat menyusun ulang</p>
              <p className="mt-1 text-[12px] leading-[17px] text-n-muted">
                Bila alasanmu menolak menu, usulan saat ini otomatis dikecualikan. Bila hanya
                menambah info harga atau stok baru, menu yang masih valid tetap dipertahankan.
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
            <button
              type="button"
              onClick={() => setRejectModalOpen(false)}
              className="n-btn-soft"
            >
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

      {/* LAPIS 1: Inspeksi Cepat 5 Detik */}
      <HeroCard
        eyebrow={
          <span className="text-[13px] font-bold uppercase tracking-[0.02em] text-white sm:text-[14px]">
            {eyebrowSourceLabel(run)}
            <span className="mx-3">/</span>
            {isPending ? storeName : isRejected ? 'DITOLAK' : 'AKTIF DI TOKO'}
            {run.parent_run_id && (
              <>
                <span className="mx-3">/</span>SUSUN ULANG
              </>
            )}
          </span>
        }
        value={
          <span className="block max-w-[580px] text-[24px] leading-[1.25] sm:text-[32px] sm:leading-[42px]">
            {sanitizeDisplayText(payload.headline)}
          </span>
        }
        caption={<span className="font-bold">{heroFacts.join(' · ')}</span>}
        photoSrc={dynamicHeroPhoto}
        photo={fallbackHeroPhoto}
        pill={!approvalBlockedByNoUpsell && firstUpsell && promoPrice !== null ? `+${formatRp(promoPrice)}` : undefined}
        className="min-h-[215px]"
      />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,587fr)_minmax(0,490fr)]">
        {/* KOLOM KIRI: Lapis 2 Dasar Keputusan 30 Detik */}
        <div className="space-y-5">
          <section className="n-card">
            {revisionPills}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-[20px] font-bold leading-7 text-n-navy sm:text-[23px]">
                Dasar keputusan
              </h2>
              {bestScenario && (
                <span className={cn('n-chip h-7 px-3 text-[12px]', profitBadge.className)}>
                  {profitBadge.label}
                </span>
              )}
            </div>

            {bestScenario && (
              <div className="mt-4 rounded-tile bg-n-cream p-4 sm:p-5">
                <p className="text-[13px] font-bold text-n-muted">
                  Estimasi laba bersih ({bestScenario.label})
                </p>
                <p
                  className={cn(
                    'mt-1 text-[32px] font-bold leading-[1.15] tracking-[-0.02em] tabular-nums sm:text-[38px]',
                    bestNetDeltaRp < 0 ? 'text-n-danger' : 'text-n-royal'
                  )}
                >
                  {formatSignedRp(bestNetDeltaRp)}
                </p>
                <p className="mt-1.5 text-[13px] font-medium tabular-nums text-n-muted">
                  Dibanding tanpa promo
                  {projection.mode === 'MODE_2_OVERSTOCK' && promoPrice !== null && 'soldPortions' in bestScenario
                    ? ` · Omzet kotor ${formatRp(bestScenario.soldPortions * promoPrice)} (${bestScenario.soldPortions} porsi × ${formatRp(promoPrice)})`
                    : ` · Perubahan ${formatPct(bestScenario.deltaVsBeforePct)}`}
                </p>
              </div>
            )}

            {showPreBatchWarning && (
              <div className="mt-4 rounded-tile bg-n-danger-bg px-4 py-3 text-[13px] font-medium leading-[18px] text-n-danger">
                Laba bersih menjadi negatif akibat penalti porsi pre-batched yang tidak terjual
                sebesar <span className="font-bold tabular-nums">{formatRp(preBatchPenaltyRp)}</span>.
                Turunkan kuota promo harian agar jumlah produksi sesuai perkiraan terjual.
              </div>
            )}

            <dl className="mt-5 divide-y divide-n-divider text-[14px]">
              {projection.mode === 'MODE_2_OVERSTOCK' && sp ? (
                <>
                  <div className="py-3">
                    <div className="flex items-baseline justify-between gap-4">
                      <dt className="font-medium text-n-muted">Surplus aman promo</dt>
                      <dd className="shrink-0 font-bold tabular-nums text-n-navy">
                        {formatQty(sp.safeClearanceSurplusQty, sp.unit)}
                      </dd>
                    </div>
                    <p className="mt-1 text-[12px] tabular-nums text-n-faint">
                      = stok siap pakai ({formatQty(sp.totalUsableQty, sp.unit)}) - kebutuhan reguler ({formatQty(sp.reservedForPriorityMenusQty, sp.unit)})
                    </p>
                  </div>

                  {!approvalBlockedByNoUpsell && proposedQuota !== null && (
                    <div className="py-3">
                      <div className="flex items-baseline justify-between gap-4">
                        <dt className="font-medium text-n-muted">Kuota aman harian</dt>
                        <dd className="shrink-0 font-bold tabular-nums text-n-navy">
                          {proposedQuota} porsi
                        </dd>
                      </div>
                      <p className="mt-1 text-[12px] tabular-nums text-n-faint">
                        = surplus ({formatQty(sp.safeClearanceSurplusQty, sp.unit)}) ÷ takaran per porsi
                        {impliedQtyPerServing > 0
                          ? ` (${formatQty(impliedQtyPerServing, sp.unit)}/porsi)`
                          : ''}
                      </p>
                    </div>
                  )}

                  <div className="py-3">
                    <div className="flex items-baseline justify-between gap-4">
                      <dt className="font-medium text-n-muted">Nilai modal berisiko</dt>
                      <dd className="shrink-0 font-bold tabular-nums text-n-navy">
                        {formatRp(projection.wasteBeforeRp)}
                      </dd>
                    </div>
                    <p className="mt-1 text-[12px] tabular-nums text-n-faint">
                      {targetRadar
                        ? `= surplus (${formatQty(sp.safeClearanceSurplusQty, sp.unit)}) × ${formatRp(targetRadar.currentUnitCostRp)}/${targetRadar.unit}`
                        : 'Perkiraan modal bahan baku yang berisiko terbuang'}
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div className="py-3">
                    <div className="flex items-baseline justify-between gap-4">
                      <dt className="font-medium text-n-muted">Laba sebelum penyesuaian</dt>
                      <dd className="shrink-0 font-bold tabular-nums text-n-navy">
                        {formatRp(
                          projection.mode === 'MODE_2_OVERSTOCK'
                            ? projection.beforeNetProfitRp
                            : projection.beforeHorizonProfitRp
                        )}
                      </dd>
                    </div>
                    <p className="mt-1 text-[12px] text-n-faint">
                      Baseline margin kontribusi berdasarkan data penjualan saat ini.
                    </p>
                  </div>
                  {payload.promoAction && (
                    <div className="py-3">
                      <div className="flex items-baseline justify-between gap-4">
                        <dt className="font-medium text-n-muted">Jam aktif promo</dt>
                        <dd className="shrink-0 font-bold tabular-nums text-n-navy">
                          {formatHourRange(
                            payload.promoAction.activeStartHour,
                            payload.promoAction.activeEndHour
                          )}
                        </dd>
                      </div>
                      <p className="mt-1 text-[12px] text-n-faint">
                        {sanitizeDisplayText(payload.promoAction.title)}
                      </p>
                    </div>
                  )}
                </>
              )}
            </dl>

            <p className="mt-4 text-[14px] leading-[20px] text-n-muted">
              {sanitizeDisplayText(payload.businessSummary)}
            </p>

            {payload.upsellActions.length > 0 && (
              <div className="mt-4 space-y-2">
                {payload.upsellActions.map((u) => {
                  const targetName = menuNames.get(u.upsellMenuCode) ?? u.upsellMenuCode;
                  const anchorName = menuNames.get(u.anchorMenuCode) ?? u.anchorMenuCode;
                  return (
                    <div
                      key={`${u.anchorMenuCode}-${u.upsellMenuCode}`}
                      className="rounded-tile bg-n-soft/60 px-3.5 py-3 text-[13px]"
                    >
                      <p className="font-bold text-n-navy">{sanitizeDisplayText(u.title)}</p>
                      <p className="mt-1 font-medium tabular-nums text-n-muted">
                        Menu utama: {anchorName} · Upsell: {targetName} · Maks {u.maxQuota} porsi/hari · +{formatRp(u.promoPriceRp)}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {isNonTrafficDriverMode1 && (
              <p className="mt-4 rounded-tile bg-n-warn-bg px-3.5 py-2.5 text-[13px] font-medium text-n-warn">
                Upsell dilewati karena bukan menu penarik pelanggan. Penyesuaian harga langsung atau
                pencabutan voucher lebih aman diterapkan.
              </p>
            )}
          </section>

          {channelSafety.length > 0 && !approvalBlockedByNoUpsell && <ChannelSafetyList channelSafety={channelSafety} />}

          {/* Ringkasan Skenario */}
          {!approvalBlockedByNoUpsell && (
          <section className="n-card">
            <h2 className="text-[20px] font-bold text-n-navy sm:text-[22px]">
              Perbandingan skenario
            </h2>
            <p className="mt-1 text-[13px] text-n-muted">
              {anchorMenuName
                ? `Asumsi tingkat konversi pembeli ${anchorMenuName.toLowerCase()} (laba bersih dibanding tanpa promo).`
                : 'Perbandingan estimasi laba bersih per tingkat konversi.'}
            </p>
            {projection.mode === 'MODE_2_OVERSTOCK' && projection.calibration?.applied && (
              <p className="mt-2 rounded-field bg-n-soft px-3 py-2 text-[12px] font-medium text-n-royal">
                {projection.calibration.note}
              </p>
            )}
            <div className="mt-5 space-y-4">
              {(() => {
                const maxPct = Math.max(1, ...projection.scenarios.map((s) => s.conversionRatePct));
                return projection.scenarios.map((s) => (
                  <div key={s.key}>
                    <div className="flex items-center justify-between gap-3 text-[14px]">
                      <span className="font-medium tabular-nums text-n-muted">
                        {s.conversionRatePct}%
                        <span className="mx-2">·</span>
                        {'soldPortions' in s ? `${s.soldPortions} porsi` : s.label}
                      </span>
                      <span
                        className={cn(
                          'font-bold tabular-nums',
                          s.deltaVsBeforeRp < 0 ? 'text-n-danger' : 'text-n-success'
                        )}
                      >
                        {formatSignedRp(s.deltaVsBeforeRp)}
                      </span>
                    </div>
                    <ProgressBar
                      value={(s.conversionRatePct / maxPct) * 100}
                      tone={s.deltaVsBeforeRp < 0 ? 'risk' : 'royal'}
                      className="mt-2 h-2 bg-n-soft"
                    />
                  </div>
                ));
              })()}
            </div>
          </section>
          )}
        </div>

        {/* KOLOM KANAN: Tinjau & Keputusan Pemilik */}
        <div className="space-y-5 lg:sticky lg:top-6">
          {isPending ? (
            <section className="n-card">
              <h2 className="text-[20px] font-bold leading-7 text-n-navy sm:text-[23px]">
                Tinjau promo
              </h2>
              <p className="mt-2 text-[14px] font-medium text-n-muted">
                {approvalBlockedByNoUpsell
                  ? 'Tidak ada kandidat upsell yang valid untuk diterapkan otomatis.'
                  : 'Pastikan stok fisik dan kuota harian sesuai sebelum menyetujui.'}
              </p>

              {audit && (
                <p
                  className={cn(
                    'mt-4 rounded-tile px-3.5 py-2.5 text-[13px] font-bold tabular-nums',
                    audit.verdict === 'NEEDS_REVIEW'
                      ? 'bg-n-warn-bg text-n-warn'
                      : 'bg-n-success-bg text-n-success'
                  )}
                >
                  {audit.checks.filter((c) => c.passed).length} dari {audit.checks.length} pemeriksaan keamanan lolos · Skor {audit.score}/100
                </p>
              )}

              {approvalBlockedByNoUpsell ? (
                <div className="mt-4 rounded-tile bg-n-danger-bg p-4 text-[13px] leading-[18px] text-n-danger">
                  <p className="font-bold">Belum ada kandidat upsell valid</p>
                  <p className="mt-1">
                    Rekomendasi ini tidak bisa langsung disetujui sebagai promo. Gunakan tombol
                    Tolak untuk menyusun ulang atau sesuaikan harga menu langsung di Katalog.
                  </p>
                </div>
              ) : (
                <div className="mt-5 space-y-4">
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
                  {approval.proposed_max_quota !== null && !approvalBlockedByNoUpsell && (
                    <PillStepper
                      id="hitl-daily-quota"
                      label="Kuota promo"
                      value={quotaValue}
                      step={1}
                      min={1}
                      max={1000}
                      onChange={(v) => setQuotaValue(Math.round(v))}
                    />
                  )}
                  {quotaChanged && approval.proposed_max_quota !== null && (
                    <p className="text-[12px] tabular-nums text-n-muted">
                      Saran Strategi AI: {approval.proposed_max_quota} porsi
                    </p>
                  )}
                </div>
              )}

              {stockInsufficient && !approvalBlockedByNoUpsell && (
                <div className="mt-4 rounded-tile bg-n-danger-bg p-4">
                  <p className="text-[14px] font-bold text-n-danger">
                    Stok fisik tidak cukup untuk promo
                  </p>
                  <p className="mt-1 text-[13px] leading-[17px] text-n-danger">
                    Perbarui stok fisik untuk membuka persetujuan.
                  </p>
                </div>
              )}

              <button
                type="button"
                disabled={approveDisabled}
                onClick={approveSmart}
                className="n-btn-primary mt-6 h-12 w-full text-[15px]"
              >
                {decisionMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {quotaChanged && !approvalBlockedByNoUpsell
                  ? `Setujui dengan kuota ${quotaValue}`
                  : 'Setujui dan terapkan'}
              </button>
              <button
                type="button"
                disabled={decisionMutation.isPending}
                onClick={() => setRejectModalOpen(true)}
                className="n-btn-danger mt-3 h-12 w-full text-[15px]"
              >
                Tolak
              </button>

              <WebhookToggle
                open={webhookOpen}
                onToggle={() => setWebhookOpen((v) => !v)}
                value={webhookUrl}
                onChange={saveWebhookUrl}
              />
            </section>
          ) : isRejected ? (
            <Card title="Ditolak">
              <p className="mt-4 text-[14px] font-bold text-n-danger">
                {approval.rejection_reason ?? 'Ditolak oleh pemilik.'}
              </p>
              <p className="mt-2 n-card-sub">Halaman toko publik tidak berubah.</p>
              <button
                type="button"
                onClick={rerun}
                disabled={rerunMutation.isPending}
                className="n-btn-primary mt-5 w-full"
              >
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
                  {approval.modified_max_quota !== null &&
                    approval.proposed_max_quota !== null && (
                      <span className="font-normal text-n-muted">
                        {' '}
                        (saran {approval.proposed_max_quota})
                      </span>
                    )}
                </p>
              )}
              {store && (
                <a
                  href={`/toko/${store.slug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="n-btn-primary mt-5 w-full"
                >
                  Buka Halaman Toko
                </a>
              )}
              <Link to={`/evaluations?approvalId=${approval.id}`} className="n-btn-soft mt-3 w-full">
                Evaluasi Hari+3
              </Link>
            </Card>
          )}
        </div>
      </div>

      {/* LAPIS 3: Detail Lengkap (Accordion di Tempat, 250ms ease-out) */}
      <DetailAccordion
        open={detailDrawerOpen}
        onToggle={() => setDetailDrawerOpen((v) => !v)}
        run={run}
        approval={approval}
        showCandidates={showCandidates}
        fallbackIngredientName={ingredientName ?? ''}
      />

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
              disabled={approveDisabled}
              onClick={approveSmart}
              className="n-btn-primary flex-1"
            >
              {decisionMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Setujui dan terapkan
            </button>
          </div>
        </div>
      )}

      {rejectModalOpen && rejectModal()}
    </div>
  );
}
