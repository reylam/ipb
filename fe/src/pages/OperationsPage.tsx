import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Card, HeroCard, ProgressBar, Row, usePageTitle } from '@/components/ds';
import { OpsHeader } from '@/components/layout/OpsHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import {
  formatHourRange,
  formatPct,
  formatQty,
  formatRp,
  formatRuleStatus,
  formatSalesChannel,
  formatSignedRp,
  formatStatusLabel,
} from '@/lib/formatters';
import { simulateWhatIfMarginLocal } from '@/lib/whatIfEngine';
import { cn } from '@/lib/utils';
import { api, ApiError } from '@/services/api';

type OpsTab = 'live' | 'whatif' | 'ml';
type ChannelKey = 'DIRECT_WEB' | 'GOFOOD' | 'GRABFOOD' | 'SHOPEEFOOD';

const CHANNEL_OPTIONS: { value: ChannelKey; label: string; fee: string }[] = [
  { value: 'DIRECT_WEB', label: 'Direct / Web', fee: '0%' },
  { value: 'GOFOOD', label: 'GoFood', fee: '20%' },
  { value: 'GRABFOOD', label: 'GrabFood', fee: '20%' },
  { value: 'SHOPEEFOOD', label: 'ShopeeFood', fee: '15%' },
];

const PRICE_MIN = -20;
const PRICE_MAX = 40;

function Field({ label, htmlFor, aside, children }: { label: string; htmlFor: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={htmlFor} className="n-label">
          {label}
        </label>
        {aside}
      </div>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function signedPct(v: number): string {
  return v > 0 ? `+${v}%` : `${v}%`;
}

export default function OperationsPage() {
  usePageTitle('Operasional & Evaluasi');
  const { store } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: OpsTab = tabParam === 'whatif' || tabParam === 'ml' ? tabParam : 'live';
  const setTab = (next: OpsTab) => setSearchParams(next === 'live' ? {} : { tab: next }, { replace: true });

  // What-If Simulator Controls
  const [selectedMenuCode, setSelectedMenuCode] = useState('');
  const [costShockPct, setCostShockPct] = useState(20);
  const [priceChangePct, setPriceChangePct] = useState(0);
  const [channel, setChannel] = useState<ChannelKey>('DIRECT_WEB');
  const [voucherInput, setVoucherInput] = useState('');
  const voucherRp = Math.max(0, Math.min(100000, Number(voucherInput) || 0));

  const opsQuery = useQuery({
    queryKey: ['operations-live', store?.id],
    queryFn: api.getLiveOperations,
    staleTime: 60_000,
  });

  const catalogQuery = useQuery({
    queryKey: ['catalog', store?.id],
    queryFn: api.getCatalog,
    staleTime: 60_000,
  });

  const menus = catalogQuery.data?.menus ?? [];

  useEffect(() => {
    if (!selectedMenuCode && menus.length > 0) {
      setSelectedMenuCode(menus[0]!.code);
    }
  }, [menus, selectedMenuCode]);

  const localWhatIf = useMemo(() => {
    const baselines = opsQuery.data?.what_if_baselines;
    if (!baselines || !selectedMenuCode) return null;
    const base = baselines.find((b) => b.menuCode === selectedMenuCode);
    if (!base) return null;
    return simulateWhatIfMarginLocal({
      menuName: base.menuName,
      basePriceRp: base.basePriceRp,
      baseHppRp: base.baseHppRp,
      avgDailyQty: base.avgDailyQty,
      isTrafficDriver: base.isTrafficDriver,
      costShockPct,
      priceChangePct,
      channel,
      voucherRp,
    });
  }, [opsQuery.data?.what_if_baselines, selectedMenuCode, costShockPct, priceChangePct, channel, voucherRp]);

  const whatIfQuery = useQuery({
    queryKey: ['what-if', store?.id, selectedMenuCode, costShockPct, priceChangePct, channel, voucherRp],
    queryFn: () =>
      api.runWhatIfSimulation({
        menu_code: selectedMenuCode,
        cost_shock_pct: costShockPct,
        price_change_pct: priceChangePct,
        channel,
        voucher_rp: voucherRp,
      }),
    enabled: tab === 'whatif' && Boolean(selectedMenuCode) && !localWhatIf,
    staleTime: 5_000,
  });

  const activeWhatIf = localWhatIf ?? whatIfQuery.data ?? null;

  const toggleRuleMutation = useMutation({
    mutationFn: (p: { kind: 'promo' | 'upsell'; id: string; status: 'ACTIVE' | 'PAUSED' }) =>
      api.toggleOperationRule(p.kind, p.id, p.status),
    onSuccess: async (_res, vars) => {
      await queryClient.invalidateQueries({ queryKey: ['operations-live'] });
      await queryClient.invalidateQueries({ queryKey: ['overview'] });
      pushToast({
        variant: 'success',
        title: vars.status === 'ACTIVE' ? 'Promo dilanjutkan' : 'Promo dijeda',
        description: 'Perubahan langsung berlaku di halaman toko.',
      });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Status promo belum bisa diubah',
        description: err instanceof ApiError ? err.message : 'Coba lagi.',
      });
    },
  });

  const ops = opsQuery.data;
  const selectedMenu = menus.find((m) => m.code === selectedMenuCode);

  const applyOptimalPrice = () => {
    if (!activeWhatIf || !selectedMenu || selectedMenu.base_price_rp <= 0) return;
    const raw = (activeWhatIf.optimalPoint.priceRp / selectedMenu.base_price_rp - 1) * 100;
    const stepped = Math.round(raw / 5) * 5;
    setPriceChangePct(Math.max(PRICE_MIN, Math.min(PRICE_MAX, stepped)));
  };

  const header = <OpsHeader active={tab} onSelect={setTab} />;

  if (opsQuery.isLoading) {
    return (
      <div className="space-y-5">
        {header}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,609fr)_minmax(0,479fr)]">
          <Skeleton className="h-80 rounded-card" />
          <Skeleton className="h-64 rounded-card" />
        </div>
      </div>
    );
  }

  if (opsQuery.isError || !ops) {
    return (
      <div className="space-y-5">
        {header}
        <Card title="Gagal memuat operasional">
          <p className="mt-3 text-[14px] font-bold text-n-danger">
            {opsQuery.error instanceof ApiError ? opsQuery.error.message : 'Koneksi ke toko terputus.'}
          </p>
          <button type="button" onClick={() => void opsQuery.refetch()} className="n-btn-primary mt-5 w-full">
            Coba Lagi
          </button>
        </Card>
      </div>
    );
  }

  /* ---------- Live rules & receipts (D20) ---------- */
  if (tab === 'live') {
    const activeRules =
      ops.promo_rules.filter((p) => p.status === 'ACTIVE').length + ops.upsell_rules.filter((u) => u.status === 'ACTIVE').length;
    const revenue = ops.recent_orders.reduce((s, o) => s + o.total_net_rp, 0);
    const hasRules = ops.promo_rules.length > 0 || ops.upsell_rules.length > 0;

    const ruleRow = (opts: {
      key: string;
      kind: 'promo' | 'upsell';
      id: string;
      title: string;
      status: string;
      detail: string;
      canToggle: boolean;
    }) => {
      const isActive = opts.status === 'ACTIVE';
      return (
        <div key={opts.key} className="n-row">
          <span className="min-w-0">
            <span className="block truncate">{opts.title}</span>
            <span className="mt-1 block text-[12px] font-normal tabular-nums text-n-muted">
              <span
                className={cn(
                  'font-bold',
                  isActive ? 'text-n-success' : opts.status === 'EXHAUSTED' ? 'text-n-danger' : 'text-n-muted'
                )}
              >
                {opts.kind === 'promo' ? 'Promo' : 'Upsell'} · {formatRuleStatus(opts.status)}
              </span>
              <span className="mx-1.5">·</span>
              {opts.detail}
            </span>
          </span>
          {opts.canToggle && (
            <button
              type="button"
              disabled={toggleRuleMutation.isPending}
              onClick={() =>
                toggleRuleMutation.mutate({ kind: opts.kind, id: opts.id, status: isActive ? 'PAUSED' : 'ACTIVE' })
              }
              className={cn(isActive ? 'n-chip bg-n-warn-bg text-n-warn hover:bg-[#FBE5C2]' : 'n-chip-off', 'h-8 px-4')}
            >
              {isActive ? 'Jeda' : 'Lanjutkan'}
            </button>
          )}
        </div>
      );
    };

    return (
      <div className="space-y-5">
        {header}
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,609fr)_minmax(0,479fr)]">
          <div className="space-y-5">
            <Card title="Promo aktif">
              {!hasRules ? (
                <>
                  <p className="mt-4 n-card-sub">
                    Belum ada promo aktif. Tinjau dan setujui usulan di Strategi AI untuk mulai.
                  </p>
                  <Link to="/agent" className="n-btn-primary mt-5 w-full">
                    Strategi AI
                  </Link>
                </>
              ) : (
                <>
                  <p className="mt-3 n-card-sub">Jeda atau lanjutkan promo yang tampil di /toko/{store?.slug}.</p>
                  <div className="mt-4">
                    {ops.promo_rules.map((p) =>
                      ruleRow({
                        key: `promo-${p.id}`,
                        kind: 'promo',
                        id: p.id,
                        title: p.title,
                        status: p.status,
                        detail: `Diskon ${formatRp(p.discount_amount_rp)} · ${formatHourRange(p.active_start_hour, p.active_end_hour)}`,
                        canToggle: true,
                      })
                    )}
                    {ops.upsell_rules.map((u) =>
                      ruleRow({
                        key: `upsell-${u.id}`,
                        kind: 'upsell',
                        id: u.id,
                        title: u.title,
                        status: u.status,
                        detail: `${formatRp(u.promo_price_rp)} · Kuota ${u.used_quota}/${u.max_quota} · ${formatHourRange(u.active_start_hour, u.active_end_hour)}`,
                        canToggle: u.status !== 'EXHAUSTED',
                      })
                    )}
                  </div>
                </>
              )}
            </Card>

            <Card
              title="Transaksi terbaru"
              subtitle="Pesanan dari halaman toko dan transaksi impor kasir."
            >
              {ops.recent_orders.length === 0 ? (
                <p className="mt-4 n-card-sub">Belum ada transaksi tercatat.</p>
              ) : (
                <div className="mt-5 max-h-[640px] overflow-y-auto pr-1">
                  {ops.recent_orders.map((o) => (
                    <div key={o.id} className="border-t border-n-line py-4">
                      <div className="flex items-baseline justify-between gap-3 text-[13px] font-bold text-n-navy">
                        <span className="truncate">{o.receipt_id}</span>
                        <span className="shrink-0 tabular-nums">{formatRp(o.total_net_rp)}</span>
                      </div>
                      <p className="mt-2.5 text-[14px] text-n-muted">
                        {new Date(o.ordered_at).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        <span className="mx-2.5">·</span>
                        {formatSalesChannel(o.sales_channel)}
                      </p>
                      <p className="mt-2 text-[14px] leading-[18px] text-n-muted">
                        {o.items.map((it) => `${it.qty}× ${it.menu_name}`).join(', ')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <Card dark title="Omzet 25 pesanan terakhir" className="lg:sticky lg:top-6">
            <p className="mt-5 text-[30px] font-extrabold leading-9 tracking-[-0.03em] tabular-nums text-n-mint">
              {formatRp(revenue)}
            </p>
            <div className="mt-5">
              <div className="flex items-center justify-between border-t border-white/80 py-[13px] text-[13px] font-bold">
                <span>Promo aktif</span>
                <span className="tabular-nums">{activeRules}</span>
              </div>
              <div className="flex items-center justify-between border-t border-white/80 py-[13px] text-[13px] font-bold">
                <span>Promo terpakai</span>
                <span className="tabular-nums">
                  {ops.upsell_rules.reduce((s, u) => s + u.used_quota, 0)} / {ops.upsell_rules.reduce((s, u) => s + u.max_quota, 0)}
                </span>
              </div>
            </div>
            <Link to="/evaluations" className="n-btn mt-1 w-full bg-n-mint text-n-navy hover:bg-white">
              Lihat Evaluasi
            </Link>
          </Card>
        </div>
      </div>
    );
  }

  /* ---------- What-If simulator (D21) ---------- */
  if (tab === 'whatif') {
    const curve = activeWhatIf?.sensitivityCurve ?? [];
    const profits = curve.map((p) => p.projectedDailyProfitRp);
    const maxProfit = Math.max(1, ...profits);
    const minProfit = Math.min(0, ...profits);
    const optimalPrice = activeWhatIf?.optimalPoint.priceRp;
    const prices = curve.map((p) => p.priceRp);
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    const simulatedPrice = activeWhatIf?.simulated.grossPriceRp ?? 0;
    const simulatedPos = maxPrice > minPrice ? ((simulatedPrice - minPrice) / (maxPrice - minPrice)) * 100 : 50;

    return (
      <div className="space-y-5">
        {header}
        {menus.length === 0 && !catalogQuery.isLoading ? (
          <Card title="Simulasi harga" subtitle="Tambahkan menu di Katalog terlebih dahulu untuk menjalankan simulasi.">
            <Link to="/catalog?tab=menus" className="n-btn-primary mt-5 w-full">
              Katalog &amp; Stok
            </Link>
          </Card>
        ) : (
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,609fr)_minmax(0,479fr)]">
            <Card title={activeWhatIf ? `Laba per harga jual · ${activeWhatIf.menuName}` : 'Laba per harga jual'}>
              {activeWhatIf ? (
                <>
                  <p className="mt-4 n-card-sub tabular-nums">
                    Elastisitas {activeWhatIf.elasticityUsed} · Biaya {activeWhatIf.commissionRatePct}% · Titik impas{' '}
                    {formatRp(activeWhatIf.simulated.breakevenPriceRp)}
                  </p>
                  <div className="mt-5 flex h-[120px] items-end gap-1.5" role="img" aria-label="Kurva laba harian per harga jual">
                    {curve.map((p) => {
                      const isOptimal = p.priceRp === optimalPrice;
                      const h = ((p.projectedDailyProfitRp - minProfit) / (maxProfit - minProfit || 1)) * 100;
                      return (
                        <div
                          key={p.priceRp}
                          className={cn(
                            'flex-1 rounded-t-[4px] transition-[height] duration-300',
                            isOptimal ? 'bg-n-royal' : p.projectedDailyProfitRp < 0 ? 'bg-n-danger-bg' : 'bg-[#AFC2FF]'
                          )}
                          style={{ height: `${Math.max(6, h)}%` }}
                          title={`${formatRp(p.priceRp)} · laba harian ${formatRp(p.projectedDailyProfitRp)}`}
                        />
                      );
                    })}
                  </div>
                  <p className="mt-5 text-[14px] font-bold tabular-nums text-n-success">
                    Harga optimal {formatRp(activeWhatIf.optimalPoint.priceRp)}
                  </p>
                  <p className="mt-5 text-[13px] font-bold tabular-nums text-n-navy">
                    Harga uji<span className="ml-2.5">{formatRp(simulatedPrice)}</span>
                  </p>
                  <ProgressBar value={simulatedPos} className="mt-3 bg-n-soft" />
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPriceChangePct(0)}
                      className="n-btn-soft tabular-nums"
                      title="Kembali ke harga jual saat ini"
                    >
                      {formatRp(selectedMenu?.base_price_rp ?? simulatedPrice)}
                    </button>
                    <button
                      type="button"
                      onClick={applyOptimalPrice}
                      className="n-btn-primary tabular-nums"
                      title="Simulasikan dengan harga optimal"
                    >
                      {formatRp(activeWhatIf.optimalPoint.priceRp)}
                    </button>
                  </div>
                </>
              ) : whatIfQuery.isError ? (
                <p className="mt-4 text-[14px] font-bold text-n-danger">Simulasi belum bisa dihitung. Coba pilih menu lain.</p>
              ) : (
                <Skeleton className="mt-5 h-56 w-full rounded-tile" />
              )}
            </Card>

            <Card title="Simulasi harga">
              <div className="mt-5 space-y-4">
                <Field label="Menu" htmlFor="whatif-menu">
                  <select
                    id="whatif-menu"
                    value={selectedMenuCode}
                    onChange={(e) => setSelectedMenuCode(e.target.value)}
                    className="n-input"
                  >
                    {menus.map((m) => (
                      <option key={m.code} value={m.code}>
                        {m.name} ({formatRp(m.base_price_rp)})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Kanal" htmlFor="whatif-channel">
                  <select
                    id="whatif-channel"
                    value={channel}
                    onChange={(e) => setChannel(e.target.value as ChannelKey)}
                    className="n-input"
                  >
                    {CHANNEL_OPTIONS.map((ch) => (
                      <option key={ch.value} value={ch.value}>
                        {ch.label} (biaya {ch.fee})
                      </option>
                    ))}
                  </select>
                </Field>
                <Field
                  label="Kenaikan biaya bahan"
                  htmlFor="whatif-cost"
                  aside={<span className="text-[13px] font-bold tabular-nums text-n-royal">{signedPct(costShockPct)}</span>}
                >
                  <input
                    id="whatif-cost"
                    type="range"
                    min={-20}
                    max={60}
                    step={5}
                    value={costShockPct}
                    onChange={(e) => setCostShockPct(Number(e.target.value))}
                    className="w-full accent-n-royal"
                  />
                </Field>
                <Field
                  label="Penyesuaian harga jual"
                  htmlFor="whatif-price"
                  aside={<span className="text-[13px] font-bold tabular-nums text-n-royal">{signedPct(priceChangePct)}</span>}
                >
                  <input
                    id="whatif-price"
                    type="range"
                    min={PRICE_MIN}
                    max={PRICE_MAX}
                    step={5}
                    value={priceChangePct}
                    onChange={(e) => setPriceChangePct(Number(e.target.value))}
                    className="w-full accent-n-royal"
                  />
                </Field>
                <Field label="Voucher tambahan (Rp)" htmlFor="whatif-voucher">
                  <input
                    id="whatif-voucher"
                    type="text"
                    inputMode="numeric"
                    placeholder="0"
                    value={voucherInput}
                    onChange={(e) => setVoucherInput(e.target.value.replace(/[^0-9]/g, '').replace(/^0+(?=\d)/, ''))}
                    className="n-input tabular-nums"
                  />
                </Field>
              </div>
              {activeWhatIf && (
                <div className="mt-5">
                  <Row
                    label="Margin per porsi"
                    value={`${formatRp(activeWhatIf.simulated.unitCmRp)} (${formatPct(activeWhatIf.simulated.unitCmPct)})`}
                    valueClassName={cn('tabular-nums', activeWhatIf.simulated.unitCmRp < 0 && 'text-n-danger')}
                  />
                  <Row
                    label="Estimasi laba harian"
                    value={formatRp(activeWhatIf.simulated.dailyProfitRp)}
                    valueClassName="tabular-nums"
                  />
                  <p
                    className={cn(
                      'mt-1 text-[14px] font-bold tabular-nums',
                      activeWhatIf.simulated.deltaDailyProfitRp >= 0 ? 'text-n-success' : 'text-n-danger'
                    )}
                  >
                    Selisih dari kondisi awal<span className="ml-3.5">{formatSignedRp(activeWhatIf.simulated.deltaDailyProfitRp)}</span>
                  </p>
                </div>
              )}
            </Card>
          </div>
        )}
      </div>
    );
  }

  /* ---------- Local ML models (D22) ---------- */
  const ml = ops.ml_telemetry;
  const [topRule, ...otherRules] = ml.basketRules;

  return (
    <div className="space-y-5">
      {header}
      <HeroCard
        eyebrow="Model ML lokal"
        value={
          <span className="tabular-nums">
            {ml.computeMs} ms<span className="mx-3 sm:mx-6">·</span>Rp0 LLM
          </span>
        }
        caption={
          <>
            Auto-Tuned Holt 80/20<span className="mx-3">/</span>Basket lift<span className="mx-3">/</span>Z-Score
          </>
        }
        photo="barista"
      />

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,609fr)_minmax(0,479fr)]">
        <div className="space-y-5">
          <Card title="Prakiraan 7 hari" subtitle="Auto-Tuned Holt dengan validasi otomatis 80/20, dihitung lokal tanpa biaya token LLM.">
            {ml.forecasts.length > 0 && ml.forecasts.every((fc) => fc.historicalAvgDaily === 0) && (
              <p className="mt-4 rounded-tile bg-n-warn-bg px-4 py-3 text-[13px] font-medium text-n-warn">
                Riwayat transaksi belum cukup untuk kalibrasi otomatis. Unggah 10 sampai 30 hari data penjualan lewat Impor transaksi POS di Katalog &amp; Stok agar prakiraan lebih akurat.
              </p>
            )}
            {ml.forecasts.length === 0 ? (
              <p className="mt-4 n-card-sub">Belum ada bahan untuk diprakirakan.</p>
            ) : (
              <div className="mt-5">
                {ml.forecasts.map((f) => (
                  <div key={f.ingredientCode} className="n-row">
                    <span className="min-w-0">
                      <span className="block truncate">{f.ingredientName}</span>
                      <span className="mt-1 block text-[12px] font-normal tabular-nums text-n-muted">
                        Stok {formatQty(f.currentUsableQty, f.unit)} · Faktor akhir pekan {f.weekendMultiplier}× ·{' '}
                        <span
                          className={
                            f.trendDirection === 'NAIK' ? 'text-n-success' : f.trendDirection === 'TURUN' ? 'text-n-warn' : undefined
                          }
                        >
                          {formatStatusLabel(f.trendDirection)} ({f.trendSlopePct > 0 ? '+' : ''}
                          {f.trendSlopePct}%)
                        </span>
                        {f.isAutoTuned && f.tunedAlpha !== undefined && f.tunedBeta !== undefined && (
                          <> · α={f.tunedAlpha} β={f.tunedBeta} ({f.trainingDays ?? 0} hari)</>
                        )}
                      </span>
                    </span>
                    <span className="shrink-0 text-right tabular-nums">
                      <span className="block">{formatQty(f.forecastNext7DaysTotal, f.unit)}</span>
                      <span className="mt-1 block text-[12px] font-normal text-n-muted">
                        Sisa {f.forecastedDoiDays >= 90 ? '90+ hari' : `${f.forecastedDoiDays} hari`}
                      </span>
                      {f.validationMapePct !== null && f.validationMapePct !== undefined && (
                        <span className="mt-0.5 block text-[12px] font-normal text-n-muted">
                          MAPE {f.validationMapePct}%
                          {f.naiveBaselineMapePct !== null && f.naiveBaselineMapePct !== undefined ? ` vs naif ${f.naiveBaselineMapePct}%` : ''}
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card dark title="Pola belanja">
            {!topRule ? (
              <p className="mt-4 text-[14px] text-n-mist">Belum cukup pesanan multi-item untuk menghitung pola belanja.</p>
            ) : (
              <>
                <p className="mt-4 text-[14px]">
                  {topRule.anchorName} → {topRule.consequentName}
                </p>
                <p className="mt-4 text-[30px] font-extrabold leading-9 tracking-[-0.03em] tabular-nums text-n-mint">
                  {topRule.lift}×
                </p>
                <p className="mt-3 text-[14px] tabular-nums">
                  Keyakinan {formatPct(topRule.confidencePct)} · Dukungan {formatPct(topRule.supportPct)} · {topRule.coOrders}{' '}
                  pesanan bersama
                </p>
                {otherRules.length > 0 && (
                  <div className="mt-5">
                    {otherRules.map((r) => (
                      <div
                        key={`${r.anchorCode}-${r.consequentCode}`}
                        className="flex items-center justify-between gap-3 border-t border-n-rule py-3 text-[13px]"
                      >
                        <span className="min-w-0 truncate text-n-mist">
                          {r.anchorName} → {r.consequentName}
                        </span>
                        <span className="shrink-0 font-bold tabular-nums text-n-mint">{r.lift}×</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </Card>
        </div>

        <Card title="Deteksi anomali">
          {ml.anomalies.length === 0 ? (
            <p className="mt-4 n-card-sub">Belum ada metrik yang dipantau.</p>
          ) : (
            <div className="mt-2">
              {ml.anomalies.map((a, idx) => {
                const tone = a.severity === 'ANOMALY' ? 'danger' : a.severity === 'WATCH' ? 'warn' : 'success';
                const maxVal = Math.max(Math.abs(a.latestValue), Math.abs(a.mean), 1);
                return (
                  <div key={a.metric} className={cn('py-4', idx > 0 && 'border-t border-n-line')}>
                    <p
                      className={cn(
                        'text-[14px] font-bold tabular-nums',
                        tone === 'danger' ? 'text-n-danger' : tone === 'warn' ? 'text-n-warn' : 'text-n-success'
                      )}
                    >
                      {formatStatusLabel(a.severity)} ({a.anomalyScore}/100)
                    </p>
                    <p className="mt-2 text-[14px] text-n-muted">{a.metric}</p>
                    <div className="mt-3 space-y-2 text-[12px] tabular-nums text-n-muted">
                      <div className="grid grid-cols-[72px_1fr] items-center gap-3">
                        <span>Rata-rata</span>
                        <div className="h-5 rounded-[4px] bg-[#AFC2FF]" style={{ width: `${Math.max(4, (Math.abs(a.mean) / maxVal) * 100)}%` }} />
                      </div>
                      <div className="grid grid-cols-[72px_1fr] items-center gap-3">
                        <span>Terbaru</span>
                        <div className="h-5 rounded-[4px] bg-n-royal" style={{ width: `${Math.max(4, (Math.abs(a.latestValue) / maxVal) * 100)}%` }} />
                      </div>
                    </div>
                    <p className="mt-2.5 text-[12px] tabular-nums text-n-faint">
                      Z={a.zScore} · MAD={a.madScore}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
