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
import { api, ApiError, type EvaluationDetailResponse } from '@/services/api';

type MetricStatus = EvaluationDetailResponse['metrics'][number]['status'];

const METRIC_STATUS: Record<MetricStatus, { label: string; cls: string }> = {
  ABOVE_TARGET: { label: 'Di atas target', cls: 'text-n-success' },
  ON_TRACK: { label: 'Sesuai target', cls: 'text-n-success' },
  WATCH: { label: 'Pantau', cls: 'text-n-warn' },
  NO_DATA: { label: 'Belum cukup data', cls: 'text-n-muted' },
};

const HEALTH_META: Record<
  EvaluationDetailResponse['anti_cannibalization_status'],
  { word: string; title: string; caption: string }
> = {
  AMAN: {
    word: 'Stabil',
    title: 'Penjualan menu reguler stabil',
    caption: 'Penjualan menu reguler tidak turun lebih dari 5%',
  },
  WASPADA: {
    word: 'Pantau',
    title: 'Penjualan menu reguler perlu dipantau',
    caption: 'Penjualan menu reguler turun lebih dari 5%',
  },
  BELUM_CUKUP_DATA: {
    word: 'Menunggu data',
    title: 'Menunggu transaksi baru',
    caption: 'Belum cukup transaksi sejak keputusan disetujui',
  },
};

const TWO_COL = 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,607fr)_minmax(0,477fr)]';

function formatSignedPct(n: number): string {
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
    <Card title="Transaksi" className="lg:sticky lg:top-6">
      {ops ? (
        <div className="mt-5">
          {report && (
            <>
              <Row label="Pesanan sejak keputusan" value={report.orders_in_window} valueClassName="tabular-nums" />
              <Row label="Omzet sejak keputusan" value={formatRp(report.revenue_in_window_rp)} valueClassName="tabular-nums" />
            </>
          )}
          <Row label="Promo terpakai" value={`${totalQuotaUsed} / ${totalQuotaMax}`} valueClassName="tabular-nums" />
          <Row label="Promo aktif" value={activeRules} valueClassName="tabular-nums" />
          {activeRules === 0 && (
            <p className="mt-1 text-[13px] leading-[17px] text-n-muted">
              Belum ada promo aktif di toko, jadi belum ada pesanan promo baru yang bisa diukur.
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

  const health = report ? HEALTH_META[report.anti_cannibalization_status] : null;
  const conversionPct = report?.upsell_conversion_actual_pct ?? null;
  const conversionAbove =
    report !== null && conversionPct !== null && conversionPct >= report.upsell_conversion_projected_pct;
  const savedMetric = report?.metrics.find((m) => m.label.endsWith('terselamatkan')) ?? null;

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
            eyebrow={<span className="font-bold text-white">Evaluasi Hari+3 · {report.horizon_label}</span>}
            value={
              <span className="tabular-nums [word-break:normal]">
                {report.regular_sales_change_pct !== null && (
                  <>
                    {formatSignedPct(report.regular_sales_change_pct)}
                    <span className="mx-3 sm:mx-7">/</span>
                  </>
                )}
                <span>{health?.word}</span>
              </span>
            }
            caption={
              report.anti_cannibalization_status === 'BELUM_CUKUP_DATA'
                ? report.banner_label.replace('Data transaksi nyata ', 'Transaksi ')
                : `${health?.caption ?? ''} · ${report.banner_label.replace('Data transaksi nyata ', 'Transaksi ')}`
            }
            photo="barista"
          />

          <div className={TWO_COL}>
            <div className="space-y-5">
              <Card title="Konversi promo">
                {conversionPct === null ? (
                  <p className="mt-4 text-[14px] font-bold text-n-muted">
                    {report.orders_in_window === 0
                      ? 'Belum ada pesanan sejak keputusan disetujui. Hasil muncul otomatis begitu ada transaksi di halaman toko.'
                      : 'Belum ada pesanan menu pasangan'}
                  </p>
                ) : (
                  <>
                    <p className={cn('mt-4 text-[14px] font-bold', conversionAbove ? 'text-n-success' : 'text-n-warn')}>
                      {conversionAbove ? 'Di atas target' : 'Di bawah target'}
                    </p>
                    <p className="mt-4 text-[13px] font-bold tabular-nums text-n-navy">
                      Konversi<span className="ml-2.5">{formatPct(conversionPct)}</span>
                    </p>
                    <ProgressBar value={conversionPct} className="mt-3 bg-n-soft" />
                  </>
                )}
                <p className="mt-4 text-[14px] tabular-nums text-n-muted">
                  Target {formatPct(report.upsell_conversion_projected_pct)}
                  <span className="mx-2">·</span>
                  {report.upsell_taken_count} porsi promo terjual
                  {report.blended_margin_pct !== null && (
                    <>
                      <span className="mx-2">·</span>
                      Margin gabungan {formatPct(report.blended_margin_pct)}
                    </>
                  )}
                </p>
                {savedMetric && (
                  <>
                    <p className="mt-4 text-[14px] font-bold text-n-success">Stok terselamatkan</p>
                    <p className="mt-3 text-[26px] font-bold leading-8 tracking-[-0.02em] tabular-nums text-n-royal sm:text-[30px] sm:leading-9">
                      {savedMetric.actual}
                    </p>
                  </>
                )}
              </Card>

              {report.orders_in_window > 0 && (
              <Card title={health?.title ?? 'Penjualan menu reguler'}>
                <p
                  className={cn(
                    'mt-4 text-[13px] leading-[18px]',
                    report.anti_cannibalization_status === 'WASPADA' ? 'font-bold text-n-warn' : 'text-n-muted'
                  )}
                >
                  {report.anti_cannibalization_note}
                </p>
                {store && (
                  <a href={`/toko/${store.slug}`} target="_blank" rel="noreferrer" className="n-link mt-4">
                    Buka halaman toko
                  </a>
                )}
              </Card>
              )}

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
                              Target {formatPriceBand(metric.projected).replace('<=', '≤')}
                              <span className="mx-1.5">·</span>
                              <span className={st.cls}>{st.label}</span>
                            </span>
                          </span>
                          <span
                            className={cn(
                              'max-w-[50%] shrink-0 text-right tabular-nums',
                              metric.status === 'NO_DATA' ? 'text-n-muted' : 'text-n-royal'
                            )}
                          >
                            {metric.actual}
                          </span>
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
