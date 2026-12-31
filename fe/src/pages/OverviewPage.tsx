import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowUpRight, Loader2, RefreshCw } from 'lucide-react';
import { Card, HeroCard, PageHeader, ProgressBar, usePageTitle } from '@/components/ds';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import { formatPct, formatPriceBand, formatQty, formatRp, QUADRANT_META, type MenuQuadrant } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import { api, ApiError, type InventoryRadarItemDto, type MenuMatrixItemDto } from '@/services/api';

/** Matrix tiles follow the axes: top = high margin, right = high popularity. */
const QUADRANT_ORDER: MenuQuadrant[] = ['STAR', 'PLOWHORSE', 'PUZZLE', 'DOG'];
const OVERVIEW_SCROLL_KEY = 'nalaris_overview_scroll_y';
const RADAR_PREVIEW_COUNT = 4;
const DECISION_PREVIEW_COUNT = 4;
const TWO_COL = 'grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,607fr)_minmax(0,477fr)]';

const FULL_AUDIT_TEXT =
  'Audit menyeluruh toko: periksa semua stok kritis, kebocoran margin menu, dan kebutuhan PO restok.';

const QUICK_PROMPTS = [
  { label: 'Audit menyeluruh', prompt: FULL_AUDIT_TEXT, triggerType: 'FULL_STORE_AUDIT' as const },
  { label: 'Harga susu naik 20%', prompt: 'Harga susu segar naik 20%, lindungi margin menu', triggerType: 'FREE_TEXT' as const },
  { label: 'Bundel stok berlebih', prompt: 'Rekomendasikan bundel hemat untuk stok yang hampir kedaluwarsa', triggerType: 'FREE_TEXT' as const },
];

function expiryLabel(days: number): string {
  if (days <= 0) return 'hari ini';
  if (days <= 1) return 'besok';
  return `${Math.round(days)} hari`;
}

function formatDays(days: number): string {
  return `${days.toLocaleString('id-ID', { maximumFractionDigits: 1 })} hari`;
}

/** Ratio of days of inventory to days to expiry, 0..100. */
function runwayRatio(ing: InventoryRadarItemDto): number {
  if (ing.dteDays > 0) return Math.min(100, Math.round((ing.doiDays / ing.dteDays) * 100));
  return ing.status === 'AMAN' ? 0 : 100;
}

type RadarKind = 'critical' | 'watch' | 'blocked' | 'safe';

function radarKind(ing: InventoryRadarItemDto): RadarKind {
  if (ing.status === 'KRITIS') return 'critical';
  if (ing.status === 'EXPIRED_BLOCKED') return 'blocked';
  if (ing.dteDays > 0 && ing.avgDailyUsage > 0 && runwayRatio(ing) >= 50) return 'watch';
  return 'safe';
}

function OverviewSkeleton({ onReload }: { onReload: () => void }) {
  const lines = (
    <div className="mt-5 space-y-[22px]">
      <Skeleton className="h-[18px] w-full rounded-full" />
      <Skeleton className="h-[18px] w-[74%] rounded-full" />
      <Skeleton className="h-[18px] w-full rounded-full" />
      <Skeleton className="h-[18px] w-[74%] rounded-full" />
    </div>
  );
  return (
    <div className={TWO_COL} aria-busy="true">
      <Card title="Memuat ringkasan…">
        {lines}
        <button type="button" onClick={onReload} className="n-btn-primary mt-[26px] w-full">
          Muat ulang ringkasan
        </button>
      </Card>
      <Card title="Radar Stok">{lines}</Card>
    </div>
  );
}

export default function OverviewPage() {
  usePageTitle('Ringkasan');
  const { store } = useAuth();
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [promptText, setPromptText] = useState('');
  const [inputError, setInputError] = useState<string | null>(null);
  const [showAllDecisions, setShowAllDecisions] = useState(false);
  const [showAllRadar, setShowAllRadar] = useState(false);
  const shouldRestoreScrollRef = useRef(false);

  const rawQuadrant = searchParams.get('quadrant');
  const detailQuadrant: MenuQuadrant | null =
    rawQuadrant && QUADRANT_ORDER.includes(rawQuadrant as MenuQuadrant)
      ? (rawQuadrant as MenuQuadrant)
      : null;

  const saveOverviewScroll = () => {
    try {
      sessionStorage.setItem(OVERVIEW_SCROLL_KEY, String(Math.max(0, Math.round(window.scrollY))));
    } catch {
      // ignore storage errors
    }
  };

  const openQuadrant = (quadrant: MenuQuadrant) => {
    saveOverviewScroll();
    setSearchParams({ quadrant });
    window.requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'auto' }));
  };

  const closeQuadrant = () => {
    shouldRestoreScrollRef.current = true;
    setSearchParams({});
  };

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
      saveOverviewScroll();
      setInputError(null);
      setPromptText('');
      await queryClient.invalidateQueries({ queryKey: ['overview'] });
      await queryClient.invalidateQueries({ queryKey: ['agent-runs'] });
      navigate(`/agent/${res.run_id}`);
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'Analisis AI belum bisa dijalankan.';
      setInputError(msg);
      pushToast({ variant: 'error', title: 'Permintaan belum diproses', description: msg });
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = promptText.trim();
    if (!trimmed) {
      setInputError('Tulis kondisi toko atau pertanyaan singkat terlebih dahulu.');
      return;
    }
    runMutation.mutate({ trigger_type: 'FREE_TEXT', trigger_text: trimmed });
  };

  const data = overviewQuery.data;
  const storeName = data?.store?.name ?? store?.name;

  const sortedRadar = useMemo(() => {
    const list = data?.inventory_radar ?? [];
    const rank = (ing: InventoryRadarItemDto) =>
      ({ critical: 0, blocked: 1, watch: 2, safe: 3 })[radarKind(ing)];
    return [...list].sort(
      (a, b) =>
        rank(a) - rank(b) ||
        (b.atRiskValueRp ?? 0) - (a.atRiskValueRp ?? 0) ||
        runwayRatio(b) - runwayRatio(a)
    );
  }, [data?.inventory_radar]);

  const matrix = data?.menu_matrix;
  const pendingRunId = data?.pending_approval_run_id ?? null;

  useEffect(() => {
    if (detailQuadrant || !data) return;
    if (!shouldRestoreScrollRef.current && navigationType !== 'POP') return;
    shouldRestoreScrollRef.current = false;
    try {
      const saved = Number(sessionStorage.getItem(OVERVIEW_SCROLL_KEY) ?? '');
      if (Number.isFinite(saved) && saved > 0) {
        const restore = () => window.scrollTo({ top: saved, behavior: 'auto' });
        const rafId = window.requestAnimationFrame(restore);
        const timerId = window.setTimeout(restore, 100);
        return () => {
          window.cancelAnimationFrame(rafId);
          window.clearTimeout(timerId);
        };
      }
    } catch {
      // ignore storage errors
    }
  }, [detailQuadrant, data, navigationType]);

  const header = (
    <PageHeader
      title="Ringkasan"
      storeName={storeName}
      actions={
        data && (
          <>
            <button
              type="button"
              onClick={() => void overviewQuery.refetch()}
              className="flex h-11 w-11 items-center justify-center rounded-full bg-n-soft text-n-royal transition-colors hover:bg-n-soft-hover"
              aria-label="Muat ulang ringkasan"
              title="Muat ulang ringkasan"
            >
              <RefreshCw className={cn('h-4 w-4', overviewQuery.isFetching && 'animate-spin')} />
            </button>
            <button
              type="button"
              disabled={runMutation.isPending}
              onClick={() => runMutation.mutate({ trigger_type: 'FULL_STORE_AUDIT', trigger_text: FULL_AUDIT_TEXT })}
              className="n-btn-soft"
            >
              {runMutation.isPending && runMutation.variables?.trigger_type === 'FULL_STORE_AUDIT' && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Audit toko
            </button>
            <button
              type="button"
              onClick={() => {
                saveOverviewScroll();
                navigate(pendingRunId ? `/agent/${pendingRunId}` : '/agent');
              }}
              className="n-btn-primary px-8"
            >
              Tinjau keputusan
            </button>
          </>
        )
      }
    />
  );

  if (overviewQuery.isLoading) {
    return (
      <div className="space-y-5">
        {header}
        <OverviewSkeleton onReload={() => void overviewQuery.refetch()} />
      </div>
    );
  }

  if (overviewQuery.isError || !data) {
    return (
      <div className="space-y-5">
        {header}
        <Card title="Gagal memuat ringkasan">
          <p className="mt-3 text-[14px] font-bold text-n-danger">
            {overviewQuery.error instanceof ApiError ? overviewQuery.error.message : 'Koneksi ke toko terputus.'}
          </p>
          <button
            type="button"
            onClick={() => void overviewQuery.refetch()}
            disabled={overviewQuery.isFetching}
            className="n-btn-primary mt-5 w-full"
          >
            {overviewQuery.isFetching && <Loader2 className="h-4 w-4 animate-spin" />}
            Muat ulang ringkasan
          </button>
        </Card>
      </div>
    );
  }

  const isEmptyStore = data.kpis.active_menu_count === 0 && data.inventory_radar.length === 0;

  /* ---------- D05: toko kosong ---------- */
  if (isEmptyStore) {
    const trends = trendsQuery.data?.trends ?? [];
    return (
      <div className="space-y-5">
        {header}
        <HeroCard
          eyebrow="Selamat datang"
          value={<span className="text-[30px] leading-[1.15] sm:text-[40px] sm:leading-[50px]">Siapkan data bisnis Anda</span>}
          caption="Tambahkan bahan, menu, dan riwayat transaksi agar agen dapat menginvestigasi margin serta meramalkan kebutuhan 7 hari ke depan."
          photo="barista"
        />
        <div className={TWO_COL}>
          <div className="space-y-5">
            <Card
              title={
                <>
                  <span className="mr-4 tabular-nums">01</span>Impor bahan &amp; batch
                </>
              }
              subtitle="Gunakan Excel, CSV, atau tautan Google Sheets."
            >
              <Link to="/catalog" className="n-btn-primary mt-6 w-full">
                Impor bahan
              </Link>
            </Card>
            <Card
              title={
                <>
                  <span className="mr-4 tabular-nums">03</span>Impor transaksi POS
                </>
              }
              subtitle="Unggah CSV Moka, Majoo, Qasir, atau Olsera agar peramalan 7 hari dan matriks 4 kuadran aktif."
            >
              <Link to="/catalog?tab=profile" className="n-btn-soft mt-6 w-full">
                Impor transaksi POS
              </Link>
            </Card>
          </div>
          <div className="space-y-5">
            <Card
              title={
                <>
                  <span className="mr-4 tabular-nums">02</span>Buat menu &amp; resep
                </>
              }
              subtitle="Susun resep dari bahan yang tersedia untuk menghitung HPP dan margin otomatis."
            >
              <Link to="/catalog?tab=menus" className="n-btn-primary mt-6 w-full">
                Tambah menu
              </Link>
            </Card>
            {trends.length > 0 && (
              <Card title="Peluang Pasar">
                <div className="mt-4">
                  {trends.slice(0, 3).map((t) => (
                    <div key={t.id} className="n-row">
                      <span className="min-w-0">
                        <span className="block truncate">{t.title}</span>
                        <span className="mt-1 block text-[12px] font-medium text-n-muted">
                          Margin {t.targetMarginPct}% · {formatPriceBand(t.priceBandRp)}
                        </span>
                      </span>
                      <Link to="/rnd" className="n-link shrink-0">
                        R&amp;D Menu Baru
                      </Link>
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </div>
        </div>
      </div>
    );
  }

  /* ---------- D04p/u/d: rincian kuadran ---------- */
  if (detailQuadrant && matrix) {
    const meta = QUADRANT_META[detailQuadrant];
    const items = matrix.items
      .filter((i) => i.quadrant === detailQuadrant)
      .sort((a, b) => b.mixPct - a.mixPct);
    return (
      <div className="space-y-5">
        {header}
        <Card
          title={`${meta.label} (${items.length})`}
          subtitle={
            <span className="tabular-nums">
              Batas populer {formatPct(matrix.popThresholdPct)} · Rata-rata margin/porsi {formatRp(matrix.weightedAvgCmRp)}
            </span>
          }
        >
          <div className="mt-4">
            {items.length === 0 ? (
              <p className="border-t border-n-divider pt-3 text-[14px] text-n-muted">Tidak ada menu di kuadran ini.</p>
            ) : (
              items.map((item) => (
                <div key={item.code} className="n-row">
                  <span className="min-w-0">
                    <span className="block truncate">
                      {item.name}
                      {item.isTrafficDriver && (
                        <span className="ml-2 text-[12px] font-bold text-n-warn">Penarik pengunjung</span>
                      )}
                    </span>
                    <span className="mt-1 block text-[13px] font-medium tabular-nums text-n-muted">
                      Porsi {formatPct(item.mixPct)} · margin {formatRp(item.cmRp)} ·{' '}
                      <span className={item.cmPct < 15 ? 'text-n-danger' : 'text-n-success'}>{formatPct(item.cmPct)}</span>
                    </span>
                  </span>
                  <span className="shrink-0 tabular-nums">{formatRp(item.netPriceRp)}</span>
                </div>
              ))
            )}
          </div>
          <button type="button" onClick={closeQuadrant} className="n-btn-primary mt-2 w-full">
            Kembali ke Ringkasan
          </button>
        </Card>
      </div>
    );
  }

  const wasteRp = data.kpis.waste_risk_value_rp ?? 0;
  const criticalCount = data.kpis.critical_inventory_count;
  const criticalRows = sortedRadar.filter((ing) => radarKind(ing) === 'critical');
  const decisionRows = showAllDecisions ? criticalRows : criticalRows.slice(0, DECISION_PREVIEW_COUNT);
  const radarList = showAllRadar ? sortedRadar : sortedRadar.slice(0, RADAR_PREVIEW_COUNT);
  const otherAnomalies = data.anomalies.filter(
    (a) => !criticalRows.some((ing) => a.title.toLowerCase().includes(ing.name.toLowerCase()))
  );

  const investigate = (ing: InventoryRadarItemDto) => {
    saveOverviewScroll();
    const match = data.anomalies.find((a) => a.title.toLowerCase().includes(ing.name.toLowerCase()));
    runMutation.mutate({
      trigger_type: 'WATCHDOG',
      trigger_text:
        match?.suggestedTriggerText ??
        `Stok ${ing.name} berisiko kedaluwarsa sebelum terpakai. Cari promo pasangan yang aman.`,
    });
  };

  const activePromos = data.active_promo_rules ?? [];
  const activeUpsells = data.active_upsell_rules ?? [];
  const totalActiveStrategies = activePromos.length + activeUpsells.length;

  return (
    <div className="space-y-5">
      {header}

      <HeroCard
        className="mt-1"
        eyebrow={pendingRunId ? 'Keputusan menunggu Anda' : 'Pusat Keputusan AI Agent'}
        value={
          pendingRunId ? (
            <span className="text-[30px] leading-[1.15] sm:text-[40px] sm:leading-[50px]">
              1 strategi siap ditinjau
            </span>
          ) : data.kpis.anomaly_count > 0 ? (
            <span className="text-[30px] leading-[1.15] sm:text-[40px] sm:leading-[50px]">
              {data.kpis.anomaly_count} temuan prioritas
            </span>
          ) : (
            <span className="text-[30px] leading-[1.15] sm:text-[40px] sm:leading-[50px]">
              Operasional terpantau aman
            </span>
          )
        }
        caption={
          criticalCount > 0
            ? `Nilai stok berisiko ${formatRp(wasteRp)} (${criticalCount} bahan).${criticalRows[0] ? ` Dahulukan ${formatQty(criticalRows[0].atRiskQty ?? criticalRows[0].usableQty, criticalRows[0].unit)} ${criticalRows[0].name.toLowerCase()} ${expiryLabel(criticalRows[0].dteDays)}.` : ''}`
            : data.kpis.anomaly_count > 0
              ? 'Ada indikasi kebocoran margin atau anomali operasional yang perlu Anda tinjau.'
              : 'Belum ada bahan berisiko terbuang pada pemindaian saat ini.'
        }
        photo="croissant"
        action={
          pendingRunId ? (
            <button
              type="button"
              onClick={() => {
                saveOverviewScroll();
                navigate(`/agent/${pendingRunId}`);
              }}
              className="n-btn-lime h-12 whitespace-nowrap px-8"
            >
              Tinjau &amp; putuskan
              <ArrowUpRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={runMutation.isPending}
              onClick={() => runMutation.mutate({ trigger_type: 'FULL_STORE_AUDIT', trigger_text: FULL_AUDIT_TEXT })}
              className="n-btn-lime h-12 whitespace-nowrap px-8"
            >
              {runMutation.isPending && runMutation.variables?.trigger_type === 'FULL_STORE_AUDIT' && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Audit bisnis saya
              <ArrowUpRight className="h-4 w-4" />
            </button>
          )
        }
      />

      <div className={TWO_COL}>
        {/* Baris 1 Kiri: Perlu keputusan */}
        <Card
          title="Perlu keputusan"
          actions={<span className="pt-1 text-[13px] font-medium text-n-muted">Nilai berisiko</span>}
        >
          {criticalRows.length === 0 && otherAnomalies.length === 0 ? (
            <p className="mt-3 n-card-sub">Belum ada stok kritis atau kebocoran margin. Toko dalam kondisi aman.</p>
          ) : (
            <div className="mt-4">
              {decisionRows.map((ing) => {
                const urgent = ing.dteDays <= 1;
                return (
                  <button
                    key={ing.code}
                    type="button"
                    disabled={runMutation.isPending}
                    onClick={() => investigate(ing)}
                    className="group grid w-full grid-cols-[minmax(0,1fr)_auto_16px] items-center gap-x-4 gap-y-1 border-t border-n-divider py-[18px] text-left disabled:opacity-60 sm:grid-cols-[minmax(0,170px)_minmax(0,1fr)_auto_16px]"
                    title={`Investigasi ${ing.name}`}
                  >
                    <span className="truncate text-[15px] font-bold text-n-navy">{ing.name}</span>
                    <span
                      className={cn(
                        'col-start-1 row-start-2 truncate text-[14px] font-medium tabular-nums sm:col-start-auto sm:row-start-auto',
                        urgent ? 'text-n-danger' : 'text-n-muted'
                      )}
                    >
                      {formatQty(ing.atRiskQty ?? ing.usableQty, ing.unit)} · {expiryLabel(ing.dteDays)}
                    </span>
                    <span className="text-[16px] font-bold tabular-nums text-n-navy">{formatRp(ing.atRiskValueRp ?? 0)}</span>
                    <ArrowUpRight className="h-4 w-4 text-n-royal transition-transform group-hover:-translate-y-0.5" />
                  </button>
                );
              })}
              {otherAnomalies.slice(0, criticalRows.length > 0 ? 2 : DECISION_PREVIEW_COUNT).map((anomaly) => (
                <button
                  key={`${anomaly.code}-${anomaly.title}`}
                  type="button"
                  disabled={runMutation.isPending}
                  onClick={() => runMutation.mutate({ trigger_type: 'WATCHDOG', trigger_text: anomaly.suggestedTriggerText })}
                  className="group flex w-full items-center gap-4 border-t border-n-divider py-[18px] text-left disabled:opacity-60"
                  title={anomaly.summary}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold text-n-navy">{anomaly.title}</span>
                    <span className="mt-1 block truncate text-[13px] font-medium text-n-muted">{anomaly.summary}</span>
                  </span>
                  <ArrowUpRight className="h-4 w-4 shrink-0 text-n-royal" />
                </button>
              ))}
              {criticalRows.length > DECISION_PREVIEW_COUNT && (
                <button
                  type="button"
                  onClick={() => setShowAllDecisions((v) => !v)}
                  className="n-link mt-1 border-t border-n-divider pt-4"
                >
                  {showAllDecisions ? 'Tampilkan lebih sedikit' : `Lihat semua (${criticalRows.length})`}
                </button>
              )}
            </div>
          )}
        </Card>

        {/* Baris 1 Kanan: Tanya Strategi AI */}
        <Card
          title="Tanya Strategi AI"
          actions={
            data.feedback_memory_count > 0 ? (
              <span className="pt-1 text-[13px] font-medium text-n-muted">{data.feedback_memory_count} catatan</span>
            ) : undefined
          }
          subtitle="Apa yang perlu diperbaiki dari bisnis Anda hari ini?"
        >
          <div className="mt-6 flex flex-wrap gap-2">
            {QUICK_PROMPTS.map((item) => (
              <button
                key={item.label}
                type="button"
                disabled={runMutation.isPending}
                onClick={() => runMutation.mutate({ trigger_type: item.triggerType, trigger_text: item.prompt })}
                className="n-chip-off"
              >
                {item.label}
              </button>
            ))}
          </div>
          <form onSubmit={handleSubmit} className="mt-8">
            <label htmlFor="dashboard-agent-prompt" className="sr-only">
              Tulis pertanyaan
            </label>
            <div className="flex h-[71px] items-center gap-3 rounded-tile bg-n-cream pl-[18px] pr-3 focus-within:ring-2 focus-within:ring-n-royal/30">
              <input
                id="dashboard-agent-prompt"
                name="agentPrompt"
                type="text"
                value={promptText}
                onChange={(e) => {
                  setPromptText(e.target.value);
                  if (inputError) setInputError(null);
                }}
                placeholder="Contoh: Harga susu naik 20%, apa solusinya?"
                className="min-w-0 flex-1 bg-transparent text-[15px] font-medium text-n-navy outline-none placeholder:text-n-muted"
                aria-invalid={Boolean(inputError)}
              />
              <button
                type="submit"
                disabled={runMutation.isPending}
                className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-n-royal text-white transition-colors hover:bg-n-royal-hover disabled:opacity-60"
                aria-label="Jalankan Strategi AI"
              >
                {runMutation.isPending && runMutation.variables?.trigger_type === 'FREE_TEXT' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowUpRight className="h-4 w-4" />
                )}
              </button>
            </div>
            {inputError && <p className="mt-2 text-[13px] font-bold text-n-danger">{inputError}</p>}
          </form>
        </Card>

        {/* Baris 2 Kiri: Strategi aktif di toko */}
        <Card
          title="Strategi aktif di toko"
          actions={
            <Link to="/operations" className="n-link pt-1">
              Kelola
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          }
          subtitle={
            totalActiveStrategies > 0
              ? `${totalActiveStrategies} aturan sudah disetujui dan berjalan di halaman toko.`
              : 'Belum ada promo atau upsell yang aktif saat ini.'
          }
        >
          {totalActiveStrategies === 0 ? (
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <p className="text-[13px] font-medium text-n-muted">
                Setujui strategi di halaman Strategi AI agar otomatis tampil di toko QR.
              </p>
              <Link to="/agent" className="n-btn-soft h-9 px-4 text-[13px]">
                Buka Strategi AI
              </Link>
            </div>
          ) : (
            <div className="mt-4 divide-y divide-n-divider">
              {activeUpsells.slice(0, 3).map((u) => (
                <div key={u.id} className="flex items-center justify-between gap-3 py-3 text-[14px]">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-n-navy">{u.upsellMenuName}</p>
                    <p className="mt-0.5 text-[12px] font-medium tabular-nums text-n-muted">
                      +{formatRp(u.promoPriceRp)} · {String(u.activeStartHour).padStart(2, '0')}.00-{String(u.activeEndHour).padStart(2, '0')}.00 WIB
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-n-success-bg px-3 py-1 text-[12px] font-bold tabular-nums text-n-success">
                    Sisa {u.remainingQuota}/{u.maxQuota}
                  </span>
                </div>
              ))}
              {activePromos.slice(0, 2).map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 py-3 text-[14px]">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-n-navy">{p.title}</p>
                    <p className="mt-0.5 text-[12px] font-medium tabular-nums text-n-muted">
                      Potongan {formatRp(p.discountAmountRp)} · {String(p.activeStartHour).padStart(2, '0')}.00-{String(p.activeEndHour).padStart(2, '0')}.00 WIB
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-n-soft px-3 py-1 text-[12px] font-bold text-n-royal">
                    Aktif
                  </span>
                </div>
              ))}
              <div className="pt-3">
                <Link to="/evaluations" className="n-link">
                  Lihat evaluasi transaksi nyata
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          )}
        </Card>

        {/* Baris 2 Kanan: Kinerja toko */}
        <Card dark title="Kinerja toko">
          <dl className="mt-8 grid grid-cols-2 gap-x-6">
            {[
              { label: 'Menu aktif', value: data.kpis.active_menu_count },
              { label: 'Pesanan (60 hari)', value: data.kpis.total_orders_60d },
              { label: 'Bahan kritis', value: criticalCount, warn: true },
              { label: 'Peringatan aktif', value: data.kpis.anomaly_count },
            ].map((kpi, idx) => (
              <div key={kpi.label} className={cn(idx >= 2 && 'mt-6 border-t border-n-rule pt-6')}>
                <dt className="text-[15px] font-medium text-n-mist">{kpi.label}</dt>
                <dd
                  className={cn(
                    'mt-1.5 text-[34px] font-bold leading-[44px] tracking-[-0.02em] tabular-nums',
                    kpi.warn && kpi.value > 0 ? 'text-n-warn-soft' : 'text-white'
                  )}
                >
                  {kpi.value.toLocaleString('id-ID')}
                </dd>
              </div>
            ))}
          </dl>
        </Card>
      </div>

      {/* Analitik pendukung: Radar stok FEFO */}
      <Card
        title="Radar stok"
        actions={
          sortedRadar.length > RADAR_PREVIEW_COUNT ? (
            <button type="button" onClick={() => setShowAllRadar((v) => !v)} className="n-link pt-1">
              {showAllRadar ? 'Ringkas' : 'Lihat semua'}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          ) : undefined
        }
      >
        <div className="mt-5 grid grid-cols-1 gap-x-8 gap-y-[18px] md:grid-cols-2">
          {radarList.map((ing) => {
            const kind = radarKind(ing);
            const ratio = kind === 'blocked' ? 100 : kind === 'safe' ? Math.max(4, runwayRatio(ing)) : Math.max(6, runwayRatio(ing));
            return (
              <div key={ing.code}>
                <div className="flex items-baseline justify-between gap-3">
                  <p className={cn('min-w-0 truncate text-[14px] font-bold', kind === 'blocked' ? 'text-n-danger' : 'text-n-navy')}>
                    {ing.name}
                  </p>
                  <span className="shrink-0 text-[13px] font-medium tabular-nums text-n-muted">
                    {kind === 'blocked'
                      ? `${ing.expiredBlockedCount} batch diblokir`
                      : ing.avgDailyUsage > 0
                        ? `${formatQty(ing.usableQty, ing.unit)} · ${formatDays(ing.doiDays)} / ${formatDays(ing.dteDays)}`
                        : `${formatQty(ing.usableQty, ing.unit)} · belum dipakai`}
                  </span>
                </div>
                <ProgressBar
                  value={ratio}
                  tone={kind === 'critical' || kind === 'blocked' ? 'risk' : kind === 'watch' ? 'warn' : 'royal'}
                  className="mt-2"
                />
              </div>
            );
          })}
        </div>
        <p className="mt-5 text-[13px] font-medium text-n-muted">
          {sortedRadar.length} bahan · {criticalCount} kritis · bar = hari stok dibanding umur simpan
        </p>
      </Card>

      {/* Matriks 4 kuadran */}
      {matrix && (
        <Card
          title="Matriks 4 kuadran menu"
          subtitle={
            <span className="tabular-nums">
              Batas popularitas {formatPct(matrix.popThresholdPct)}
              <span className="mx-3 text-n-haze">/</span>
              Rata-rata margin {formatRp(matrix.weightedAvgCmRp)}
            </span>
          }
        >
          {matrix.items.length === 0 ? (
            <p className="mt-4 n-card-sub">Belum ada data penjualan menu untuk dipetakan.</p>
          ) : (
            <div className="mt-6 grid grid-cols-2 gap-[11px] lg:grid-cols-4">
              {QUADRANT_ORDER.map((q) => {
                const meta = QUADRANT_META[q];
                const count = matrix.items.filter((i) => i.quadrant === q).length;
                return (
                  <button
                    key={q}
                    type="button"
                    onClick={() => openQuadrant(q)}
                    className={cn(
                      'group flex h-[89px] items-center justify-between rounded-tile px-[17px] text-left transition-shadow hover:shadow-[0_6px_19px_rgba(15,23,42,0.08)]',
                      meta.bgClass
                    )}
                    title={meta.shortLabel}
                  >
                    <span>
                      <span className="block text-[16px] font-bold text-n-navy">{meta.label}</span>
                      <span className="mt-2 block text-[14px] font-medium text-n-muted">{count} menu</span>
                    </span>
                    <ArrowUpRight className="h-5 w-5 text-n-royal transition-transform group-hover:-translate-y-0.5" />
                  </button>
                );
              })}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
