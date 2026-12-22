import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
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
        title: 'Laporan PDF berhasil diunduh',
        description: filename,
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Gagal mengunduh PDF',
        description: err instanceof ApiError ? err.message : 'Coba ulangi beberapa saat lagi.',
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const listQuery = useQuery({
    queryKey: ['evaluations', store?.id],
    queryFn: api.listEvaluations,
    staleTime: 10_000,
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
    staleTime: 10_000,
  });

  const opsQuery = useQuery({
    queryKey: ['operations-live', store?.id],
    queryFn: api.getLiveOperations,
    staleTime: 10_000,
  });

  const report = detailQuery.data ?? null;
  const ops = opsQuery.data ?? null;
  const totalLiveRev = (ops?.recent_orders ?? []).reduce((s, o) => s + o.total_net_rp, 0);
  const totalQuotaUsed = (ops?.upsell_rules ?? []).reduce((s, u) => s + u.used_quota, 0);
  const totalQuotaMax = (ops?.upsell_rules ?? []).reduce((s, u) => s + u.max_quota, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#043FA5]">
            Evaluasi Promo &amp; Telemetri Riil
          </h1>
          <p className="mt-0.5 text-xs font-medium text-slate-500">
            Pantau realisasi transaksi riil toko berdampingan dengan evaluasi simulasi pasca-persetujuan
          </p>
        </div>
        <button
          type="button"
          disabled={downloadingPdf}
          onClick={() => void handleDownloadPdf()}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#043FA5] px-4 text-xs font-bold text-white transition hover:bg-[#033285] disabled:opacity-60"
        >
          {downloadingPdf ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <FileDown className="h-4 w-4" />
          )}
          <span>{downloadingPdf ? 'Menyusun PDF...' : 'Unduh Laporan Eksekutif (PDF)'}</span>
        </button>
      </div>

      {/* Real-Time Closed-Loop Telemetry Strip */}
      {ops && (
        <Reveal>
          <section className="rounded-2xl border border-[#9EC1EB]/70 bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-bold text-[#043FA5]">
                <Activity className="h-4 w-4" />
                <span>Telemetri Transaksi Riil Toko (Live)</span>
              </h2>
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700">
                DATA RIIL DATABASE
              </span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-[#F4F7FC] p-3">
                <p className="text-[10px] font-medium text-slate-500">Struk Tercatat</p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-[#043FA5]">
                  {ops.recent_orders.length} struk
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-[#F4F7FC] p-3">
                <p className="text-[10px] font-medium text-slate-500">Omzet 25 Struk Terbaru</p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-slate-900">
                  {formatRp(totalLiveRev)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-[#F4F7FC] p-3">
                <p className="text-[10px] font-medium text-slate-500">Penebusan Upsell Riil</p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-[#043FA5]">
                  {totalQuotaUsed} / {totalQuotaMax}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-[#F4F7FC] p-3">
                <p className="text-[10px] font-medium text-slate-500">Aturan Promo Aktif</p>
                <p className="mt-1 text-base font-extrabold tabular-nums text-emerald-700">
                  {ops.promo_rules.filter((p) => p.status === 'ACTIVE').length +
                    ops.upsell_rules.filter((u) => u.status === 'ACTIVE').length}{' '}
                  aktif
                </p>
              </div>
            </div>
          </section>
        </Reveal>
      )}

      {listQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Skeleton className="h-32 rounded-2xl" />
          <Skeleton className="h-32 rounded-2xl" />
        </div>
      ) : evaluations.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <BarChart3 className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-base font-bold text-slate-900">
            Belum ada promo yang disetujui
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Jalankan investigasi dari Dasbor Analitik lalu setujui rekomendasi di gerbang HITL.
          </p>
          <Link
            to="/dashboard"
            className="mt-5 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#043FA5] px-4 text-xs font-semibold text-white hover:bg-[#033285]"
          >
            <span>Buka Dasbor Analitik</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ) : (
        <>
          {report && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-900">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p className="text-xs font-bold leading-relaxed">{report.banner_label}</p>
            </div>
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
                        ? 'border-[#043FA5] bg-[#043FA5] text-white'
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
                      className="card-lift rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-bold text-slate-900">{metric.label}</p>
                        <span
                          className={cn(
                            'shrink-0 rounded-full border px-2.5 py-0.5 text-[10px] font-bold',
                            isGood
                              ? 'border-green-200 bg-green-50 text-green-700'
                              : isWatch
                              ? 'border-amber-200 bg-amber-50 text-amber-800'
                              : 'border-[#9EC1EB] bg-[#E9F1FD] text-[#043FA5]'
                          )}
                        >
                          {isGood
                            ? 'Melampaui Target'
                            : isWatch
                            ? 'Perlu Pantau'
                            : 'Sesuai Target'}
                        </span>
                      </div>

                      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-[#F4F7FC] p-3">
                        <div>
                          <p className="text-[11px] font-medium text-slate-500">Proyeksi</p>
                          <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-700">
                            {metric.projected}
                          </p>
                        </div>
                        <div className="border-l border-slate-200 pl-3">
                          <p className="text-[11px] font-medium text-slate-500">
                            Realisasi Evaluasi
                          </p>
                          <p className="mt-0.5 text-sm font-bold tabular-nums text-[#043FA5]">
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
                    <p className="text-sm font-bold text-slate-900">
                      Status Anti-Kanibalisasi:{' '}
                      <span
                        className={
                          report.anti_cannibalization_status === 'AMAN'
                            ? 'text-green-700'
                            : 'text-amber-800'
                        }
                      >
                        {report.anti_cannibalization_status === 'AMAN'
                          ? 'Aman'
                          : 'Perlu Pantau'}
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
                    className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-semibold text-[#043FA5] hover:bg-[#E9F1FD]"
                  >
                    <CheckCircle2 className="h-4 w-4 text-green-700" />
                    <span>Buka Halaman Toko</span>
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
