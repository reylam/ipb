import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Card, ChoiceChips, HeroCard, ProgressBar, Row, usePageTitle } from '@/components/ds';
import { OpsHeader, useExecutivePdf } from '@/components/layout/OpsHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { useAuth } from '@/context/AuthContext';
import { formatPct, formatPriceBand, formatRp } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { api, ApiError } from '@/services/api';

const METRIC_STATUS: Record<'ON_TRACK' | 'ABOVE_TARGET' | 'WATCH', { label: string; cls: string }> = {
  ABOVE_TARGET: { label: 'Di atas target', cls: 'text-n-success' },
  ON_TRACK: { label: 'Sesuai target', cls: 'text-n-success' },
  WATCH: { label: 'Pantau', cls: 'text-n-warn' },
};

const TWO_COL = 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,607fr)_minmax(0,477fr)]';

/** Picks the first signed percentage mentioned in the backend note, e.g. "(-1.2%, ...)". */
function extractDeltaPct(note: string): string | null {
  const m = note.match(/([+-]?\d+(?:[.,]\d+)?)\s*%/);
  if (!m?.[1]) return null;
  const n = Number(m[1].replace(',', '.'));
  if (!Number.isFinite(n)) return null;
  const txt = Math.abs(n).toLocaleString('id-ID', { maximumFractionDigits: 1 });
  return `${n < 0 ? '−' : n > 0 ? '+' : ''}${txt}%`;
}

export default function EvaluationsPage() {
  usePageTitle('Evaluasi promo');
  const { store } = useAuth();
  const [searchParams] = useSearchParams();
  const initialId = searchParams.get('approvalId') ?? '';
  const [selectedId, setSelectedId] = useState(initialId);
  const { downloading: downloadingPdf, download } = useExecutivePdf();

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
  const activeRules = ops
    ? ops.promo_rules.filter((p) => p.status === 'ACTIVE').length + ops.upsell_rules.filter((u) => u.status === 'ACTIVE').length
    : 0;
  const orderCount = ops?.recent_orders.length ?? 0;

  const header = <OpsHeader active="eval" approvalId={selectedId} />;

  const receiptsCard = (
    <Card title="Transaksi tercatat" className="lg:sticky lg:top-6">
      {ops ? (
        <div className="mt-5">
          <Row label="Transaksi tercatat" value={orderCount} valueClassName="tabular-nums" />
          <Row label={`Omzet ${orderCount} pesanan`} value={formatRp(totalLiveRev)} valueClassName="tabular-nums" />
          <Row label="Promo terpakai" value={`${totalQuotaUsed} / ${totalQuotaMax}`} valueClassName="tabular-nums" />
          <Row label="Promo aktif" value={activeRules} valueClassName="tabular-nums" />
          {activeRules === 0 && (
            <p className="mt-1 text-[13px] leading-[17px] text-n-muted">
              Belum ada promo aktif di toko. Angka Hari+3 adalah proyeksi dari keputusan terakhir.
            </p>
          )}
        </div>
      ) : (
        <Skeleton className="mt-5 h-40 w-full rounded-tile" />
      )}
      <button
        type="button"
        disabled={downloadingPdf}
        onClick={() => void download(selectedId)}
        className="n-btn-primary mt-4 w-full"
      >
        {downloadingPdf && <Loader2 className="h-4 w-4 animate-spin" />}
        {downloadingPdf ? 'Menyiapkan PDF…' : 'Laporan PDF'}
      </button>
      <Link to="/dashboard" className="n-btn-soft mt-3 w-full">
        Evaluasi baru
      </Link>
    </Card>
  );

  if (listQuery.isLoading) {
    return (
      <div className="space-y-5">
        {header}
        <Skeleton className="h-[191px] w-full rounded-hero" />
        <div className={TWO_COL}>
          <Skeleton className="h-72 rounded-card" />
          <Skeleton className="h-72 rounded-card" />
        </div>
      </div>
    );
  }

  if (listQuery.isError) {
    return (
      <div className="space-y-5">
        {header}
        <Card title="Gagal memuat evaluasi">
          <p className="mt-3 text-[14px] font-bold text-n-danger">
            {listQuery.error instanceof ApiError ? listQuery.error.message : 'Koneksi ke toko terputus.'}
          </p>
          <button type="button" onClick={() => void listQuery.refetch()} className="n-btn-primary mt-5 w-full">
            Coba Lagi
          </button>
        </Card>
      </div>
    );
  }

  /* ---------- D24: belum ada evaluasi ---------- */
  if (evaluations.length === 0) {
    return (
      <div className="space-y-5">
        {header}
        <div className={TWO_COL}>
          <Card title="Belum ada evaluasi promo" subtitle="Setujui rekomendasi agar hasilnya dapat diukur.">
            <Link to="/agent" className="n-btn-primary mt-4 w-full">
              Strategi AI
            </Link>
          </Card>
          <Card title="Transaksi tercatat">
            {ops ? (
              <p className="mt-4 text-[30px] font-bold leading-9 tabular-nums text-n-royal">{orderCount}</p>
            ) : (
              <Skeleton className="mt-4 h-9 w-20 rounded-field" />
            )}
            {orderCount > 0 && (
              <p className="mt-1 text-[14px] font-medium tabular-nums text-n-muted">Omzet {formatRp(totalLiveRev)}</p>
            )}
          </Card>
        </div>
      </div>
    );
  }

  const isHealthy = report?.anti_cannibalization_status === 'AMAN';
  const deltaPct = report ? extractDeltaPct(report.anti_cannibalization_note) : null;
  const upsellAbove = report ? report.upsell_conversion_actual_pct >= report.upsell_conversion_projected_pct : false;

  return (
    <div className="space-y-5">
      {header}

      {evaluations.length > 1 && (
        <div>
          <p className="n-label mb-2.5">Pilih keputusan</p>
          <ChoiceChips
            items={evaluations.map((ev) => ({
              key: ev.approval_id,
              label: <span className="max-w-[220px] truncate">{ev.headline}</span>,
              active: ev.approval_id === selectedId,
              onClick: () => setSelectedId(ev.approval_id),
            }))}
          />
        </div>
      )}

      {detailQuery.isLoading || !report ? (
        <>
          <Skeleton className="h-[191px] w-full rounded-hero" />
          <div className={TWO_COL}>
            <Skeleton className="h-72 rounded-card" />
            {receiptsCard}
          </div>
        </>
      ) : (
        <>
          <HeroCard
            eyebrow={<span className="font-bold text-white">Evaluasi Hari+3</span>}
            value={
              <span className="tabular-nums [word-break:normal]">
                {deltaPct && (
                  <>
                    {deltaPct}
                    <span className="mx-3 sm:mx-7">/</span>
                  </>
                )}
                <span className="whitespace-nowrap">{isHealthy ? 'Stabil' : 'Pantau'}</span>
              </span>
            }
            caption={isHealthy ? 'Penurunan penjualan masih di bawah 5%' : 'Penurunan penjualan menu utama perlu dipantau'}
            photo="barista"
          />

          <div className={TWO_COL}>
            <div className="space-y-5">
              <Card title="Konversi promo">
                <p className={cn('mt-4 text-[14px] font-bold', upsellAbove ? 'text-n-success' : 'text-n-warn')}>
                  {upsellAbove ? 'Di atas target' : 'Di bawah proyeksi'}
                </p>
                <p className="mt-4 text-[13px] font-bold tabular-nums text-n-navy">
                  Konversi Hari+3<span className="ml-2.5">{formatPct(report.upsell_conversion_actual_pct)}</span>
                </p>
                <ProgressBar value={report.upsell_conversion_actual_pct} className="mt-3 bg-n-soft" />
                <p className="mt-4 text-[14px] tabular-nums text-n-muted">
                  Proyeksi {formatPct(report.upsell_conversion_projected_pct)}
                  <span className="mx-2">·</span>
                  Margin gabungan {formatPct(report.blended_margin_pct)}
                </p>
                <p className="mt-4 text-[14px] font-bold text-n-success">Stok terselamatkan</p>
                <p className="mt-3 text-[30px] font-bold leading-9 tracking-[-0.02em] tabular-nums text-n-royal">
                  {report.waste_saved_liters.toLocaleString('id-ID', { maximumFractionDigits: 1 })} L
                  <span className="mx-3 sm:mx-4">/</span>
                  {formatRp(report.waste_saved_rp)}
                </p>
              </Card>

              <Card title={isHealthy ? 'Penjualan menu utama stabil' : 'Penjualan menu utama perlu dipantau'}>
                <p className={cn('mt-4 text-[13px] leading-[18px]', isHealthy ? 'text-n-muted' : 'font-bold text-n-warn')}>
                  {report.anti_cannibalization_note}
                </p>
                {store && (
                  <a href={`/toko/${store.slug}`} target="_blank" rel="noreferrer" className="n-link mt-4">
                    Buka halaman toko
                  </a>
                )}
              </Card>

              {report.metrics.length > 0 && (
                <Card title="Ringkasan metrik evaluasi">
                  <div className="mt-4">
                    {report.metrics.map((metric) => {
                      const st = METRIC_STATUS[metric.status];
                      return (
                        <div key={metric.label} className="n-row">
                          <span className="min-w-0">
                            <span className="block">{metric.label}</span>
                            <span className="mt-1 block text-[12px] font-normal tabular-nums text-n-muted">
                              Proyeksi {formatPriceBand(metric.projected).replace('<=', '≤')}
                              <span className="mx-1.5">·</span>
                              <span className={st.cls}>{st.label}</span>
                            </span>
                          </span>
                          <span className="shrink-0 tabular-nums text-n-royal">{metric.actualSimulated}</span>
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}
            </div>
            {receiptsCard}
          </div>
        </>
      )}
    </div>
  );
}
