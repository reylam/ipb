import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  FileDown,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/Skeleton';
import Reveal from '@/components/ui/Reveal';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { APPROVAL_STATUS_META, formatRp } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { api, ApiError } from '@/services/api';

export default function EvaluationsPage() {
  const { store } = useAuth();
  const { pushToast } = useToast();
  const [searchParams] = useSearchParams();
  const initialId = searchParams.get('approvalId') ?? '';
  const [selectedId, setSelectedId] = useState(initialId);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  const handleDownloadPdf = async () => {
    setDownloadingPdf(true);
    try {
      const { blob, filename } = await api.downloadExecutivePdf(selectedId || undefined);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      pushToast({
        variant: 'success',
        title: 'Executive PDF downloaded',
        description: filename,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Unable to download PDF',
        description: err instanceof ApiError ? err.message : 'Please try again shortly.',
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const listQuery = useQuery({
    queryKey: ['evaluations', store?.id],
    queryFn: api.listEvaluations,
    staleTime: 60_000,
  });

  const evaluations = listQuery.data?.evaluations ?? [];

  useEffect(() => {
    if (!evaluations.length) {
      setSelectedId('');
      return;
    }
    if (!selectedId || !evaluations.some((e) => e.approval_id === selectedId)) {
      setSelectedId(evaluations[0]!.approval_id);
    }
  }, [evaluations, selectedId]);

  const detailQuery = useQuery({
    queryKey: ['evaluation', selectedId],
    queryFn: () => api.getEvaluation(selectedId),
    enabled: Boolean(selectedId),
    staleTime: 60_000,
    placeholderData: (prev) => prev,
  });

  const opsQuery = useQuery({
    queryKey: ['operations-live', store?.id],
    queryFn: api.getLiveOperations,
    staleTime: 60_000,
  });

  const report = detailQuery.data ?? null;
  const ops = opsQuery.data ?? null;
  const totalLiveRev = (ops?.recent_orders ?? []).reduce((s, o) => s + o.total_net_rp, 0);
  const totalQuotaUsed = (ops?.upsell_rules ?? []).reduce((s, u) => s + u.used_quota, 0);
  const totalQuotaMax = (ops?.upsell_rules ?? []).reduce((s, u) => s + u.max_quota, 0);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-900">
            Evaluations
          </h1>
          <p className="mt-0.5 text-[12.5px] text-slate-500">
            Compare live store telemetry against post-approval Day+3 simulation benchmarks.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/operations"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4DFD3] bg-white px-3 text-[12.5px] font-medium text-[#2B211C] transition hover:border-[#7C5649] hover:text-[#7C5649]"
          >
            <span>Kembali ke Operasional</span>
          </Link>
          <button
            type="button"
            disabled={downloadingPdf}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#7C5649] px-3.5 text-[12.5px] font-medium text-white transition hover:bg-[#634237] disabled:opacity-60"
          >
          {downloadingPdf ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <FileDown className="h-3.5 w-3.5" />
          )}
          <span>{downloadingPdf ? 'Membuat PDF...' : 'Unduh PDF'}</span>
        </button>
        </div>
      </header>

      {/* Single-Layer Segmented Live Telemetry Bar */}
      {ops && (
        <section className="grid grid-cols-2 divide-y divide-slate-200/80 rounded-xl border border-slate-200/80 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
          <div className="px-5 py-3.5">
            <p className="text-[12px] text-slate-500">Recorded Receipts</p>
            <p className="mt-1 text-[22px] font-semibold tabular-nums text-slate-900">
              {ops.recent_orders.length}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">Live database</p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-[12px] text-slate-500">Latest 25 Revenue</p>
            <p className="mt-1 text-[22px] font-semibold tabular-nums text-slate-900">
              {formatRp(totalLiveRev)}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">Net sales</p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-[12px] text-slate-500">Upsell Redemptions</p>
            <p className="mt-1 text-[22px] font-semibold tabular-nums text-[#7C5649]">
              {totalQuotaUsed} / {totalQuotaMax}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">Atomic quota</p>
          </div>
          <div className="px-5 py-3.5">
            <p className="text-[12px] text-slate-500">Active Rules</p>
            <p className="mt-1 text-[22px] font-semibold tabular-nums text-emerald-700">
              {ops.promo_rules.filter((p) => p.status === 'ACTIVE').length +
                ops.upsell_rules.filter((u) => u.status === 'ACTIVE').length}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">Published on storefront</p>
          </div>
        </section>
      )}

      {listQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      ) : evaluations.length === 0 ? (
        <div className="rounded-[16px] border border-slate-200/80 bg-white p-8 text-center">
          <BarChart3 className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            No approved promos yet
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Run an investigation from the Dashboard and approve a recommendation at the HITL gate.
          </p>
          <Link
            to="/dashboard"
            className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-[#7C5649] px-4 text-xs font-medium text-white hover:bg-[#634237]"
          >
            <span>Go to Dashboard</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <>
          {report && (
            <p className="flex items-center gap-2 text-[12px] text-slate-500">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              <span>
                Day+3 Post-Execution Evaluation (Simulated Benchmark). Compare against live store database telemetry above.
              </span>
            </p>
          )}

          {evaluations.length > 1 && (
            <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
              {evaluations.map((ev) => {
                const active = ev.approval_id === selectedId;
                return (
                  <button
                    key={ev.approval_id}
                    type="button"
                    onClick={() => setSelectedId(ev.approval_id)}
                    className={cn(
                      'inline-flex min-h-[38px] shrink-0 items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition',
                      active
                        ? 'border-[#7C5649] bg-[#7C5649] text-white'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                    )}
                  >
                    <span className="max-w-[200px] truncate">{ev.headline}</span>
                    <span
                      className={cn(
                        'rounded-full px-1.5 py-0.5 text-[10px]',
                        active
                          ? 'bg-white/20 text-white'
                          : APPROVAL_STATUS_META[ev.status].badgeClass
                      )}
                    >
                      {ev.mode === 'MODE_2_OVERSTOCK' ? 'Overstock' : 'Cost-Spike'}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          {detailQuery.isLoading || !report ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-32 rounded-2xl" />
              ))}
            </div>
          ) : (
            <div className="space-y-5">
              <div className="stagger-grid grid grid-cols-1 gap-4 sm:grid-cols-2">
                {report.metrics.map((metric) => {
                  const isGood = metric.status === 'ABOVE_TARGET';
                  const isWatch = metric.status === 'WATCH';
                  return (
                    <div
                      key={metric.label}
                      className="rounded-xl border border-slate-200/80 bg-white p-5"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-[13.5px] font-semibold text-slate-900">{metric.label}</p>
                        <span
                          className={cn(
                            'shrink-0 text-[11px] font-medium',
                            isGood
                              ? 'text-emerald-700'
                              : isWatch
                                ? 'text-amber-700'
                                : 'text-[#7C5649]'
                          )}
                        >
                          {isGood ? 'Above Target' : isWatch ? 'Watch' : 'On Track'}
                        </span>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-4 border-t border-slate-100 pt-3.5">
                        <div>
                          <p className="text-[11px] text-slate-500">Projected</p>
                          <p className="mt-0.5 text-[14px] font-medium tabular-nums text-slate-700">
                            {metric.projected}
                          </p>
                        </div>
                        <div className="border-l border-slate-100 pl-4">
                          <p className="text-[11px] text-slate-500">
                            Day+3 Benchmark
                          </p>
                          <p className="mt-0.5 text-[14px] font-semibold tabular-nums text-[#7C5649]">
                            {metric.actualSimulated}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <Reveal delay={60}>
              <div
                className={cn(
                  'flex flex-col justify-between gap-3 rounded-2xl border p-5 sm:flex-row sm:items-center',
                  report.anti_cannibalization_status === 'AMAN'
                    ? 'border-green-200 bg-green-50/70'
                    : 'border-amber-200 bg-amber-50/70'
                )}
              >
                <div className="flex items-start gap-3">
                  {report.anti_cannibalization_status === 'AMAN' ? (
                    <ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-green-700" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-700" />
                  )}
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      Anti-Cannibalization Status:{' '}
                      <span
                        className={
                          report.anti_cannibalization_status === 'AMAN'
                            ? 'text-emerald-700'
                            : 'text-amber-800'
                        }
                      >
                        {report.anti_cannibalization_status === 'AMAN'
                          ? 'Healthy'
                          : 'Watch'}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-slate-700">
                      {report.anti_cannibalization_note}
                    </p>
                  </div>
                </div>
                {store && (
                  <a
                    href={`/toko/${store.slug}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-[10px] border border-slate-200 bg-white px-3.5 text-xs font-medium text-[#7C5649] hover:border-[#7C5649] hover:bg-[#F2ECE7]"
                  >
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    <span>Open Storefront</span>
                  </a>
                )}
              </div>
              </Reveal>
            </div>
          )}
        </>
      )}
    </div>
  );
}
