import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Cpu,
  Pause,
  Play,
  Receipt,
  RefreshCw,
  Sliders,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import Reveal from '@/components/ui/Reveal';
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

export default function OperationsPage() {
  const { store } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [tab, setTab] = useState<OpsTab>('live');

  // What-If Simulator Controls
  const [selectedMenuCode, setSelectedMenuCode] = useState('');
  const [costShockPct, setCostShockPct] = useState(20);
  const [priceChangePct, setPriceChangePct] = useState(0);
  const [channel, setChannel] = useState<ChannelKey>('DIRECT_WEB');
  const [voucherRp, setVoucherRp] = useState(0);

  const opsQuery = useQuery({
    queryKey: ['operations-live', store?.id],
    queryFn: api.getLiveOperations,
    staleTime: 10_000,
  });

  const catalogQuery = useQuery({
    queryKey: ['catalog', store?.id],
    queryFn: api.getCatalog,
    staleTime: 30_000,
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
  }, [
    opsQuery.data?.what_if_baselines,
    selectedMenuCode,
    costShockPct,
    priceChangePct,
    channel,
    voucherRp,
  ]);

  const whatIfQuery = useQuery({
    queryKey: [
      'what-if',
      store?.id,
      selectedMenuCode,
      costShockPct,
      priceChangePct,
      channel,
      voucherRp,
    ],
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
        title: vars.status === 'ACTIVE' ? 'Aturan diaktifkan kembali' : 'Aturan dijeda',
        description: 'Perubahan langsung berlaku di halaman toko publik.',
      });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Gagal mengubah status aturan',
        description: err instanceof ApiError ? err.message : 'Coba lagi.',
      });
    },
  });

  const ops = opsQuery.data;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#043FA5]">
            Operasional Live &amp; Model ML Lokal
          </h1>
          <p className="mt-1 text-xs font-medium text-slate-500">
            Kontrol promo aktif, pantau struk masuk real-time, uji sensitivitas harga (What-If) lintas channel, dan audit output model kuantitatif lokal (Rp0 biaya LLM).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void opsQuery.refetch()}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-[#043FA5] transition hover:bg-[#E9F1FD]"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', opsQuery.isFetching && 'animate-spin')} />
          <span>Muat Ulang</span>
        </button>
      </header>

      {/* Tabs */}
      <div className="inline-flex flex-wrap rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold shadow-sm">
        {(
          [
            { key: 'live', label: 'Kontrol Promo & Struk Live', icon: Activity },
            { key: 'whatif', label: 'Simulator What-If Multi-Channel', icon: Sliders },
            { key: 'ml', label: 'Model ML Lokal (Holt-Winters & Lift)', icon: Cpu },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition',
              tab === key
                ? 'bg-[#043FA5] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50 hover:text-[#043FA5]'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {opsQuery.isLoading ? (
        <Skeleton className="h-80 w-full rounded-2xl" />
      ) : tab === 'live' && ops ? (
        <Reveal key="live">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Active & Paused Rules Control */}
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
              <div>
                <h2 className="text-sm font-bold text-[#043FA5]">
                  Kontrol Aturan Promo &amp; Smart Upsell
                </h2>
                <p className="text-[11px] text-slate-500">
                  Jeda atau aktifkan kembali aturan yang tampil di halaman `/toko/{store?.slug}`.
                </p>
              </div>

              {ops.promo_rules.length === 0 && ops.upsell_rules.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-[#F4F7FC] p-5 text-center text-xs text-slate-500">
                  Belum ada aturan promo atau upsell aktif. Jalankan Investigasi Agen lalu Approve untuk mengaktifkan.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {ops.promo_rules.map((p) => {
                    const isActive = p.status === 'ACTIVE';
                    return (
                      <div
                        key={p.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-[#F4F7FC]/70 p-3"
                      >
                        <div className="min-w-0">
                          <span
                            className={cn(
                              'inline-block rounded-full px-2 py-0.5 text-[10px] font-bold',
                              isActive
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200 text-slate-600'
                            )}
                          >
                            Promo • {formatRuleStatus(p.status)}
                          </span>
                          <p className="mt-1 text-xs font-bold text-slate-900">{p.title}</p>
                          <p className="text-[11px] tabular-nums text-slate-500">
                            Diskon {formatRp(p.discount_amount_rp)} •{' '}
                            {formatHourRange(p.active_start_hour, p.active_end_hour)}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={toggleRuleMutation.isPending}
                          onClick={() =>
                            toggleRuleMutation.mutate({
                              kind: 'promo',
                              id: p.id,
                              status: isActive ? 'PAUSED' : 'ACTIVE',
                            })
                          }
                          className={cn(
                            'inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition',
                            isActive
                              ? 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              : 'bg-[#043FA5] text-white hover:bg-[#033285]'
                          )}
                        >
                          {isActive ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                          <span>{isActive ? 'Jeda' : 'Aktifkan'}</span>
                        </button>
                      </div>
                    );
                  })}

                  {ops.upsell_rules.map((u) => {
                    const isActive = u.status === 'ACTIVE';
                    const isExhausted = u.status === 'EXHAUSTED';
                    return (
                      <div
                        key={u.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-[#F4F7FC]/70 p-3"
                      >
                        <div className="min-w-0">
                          <span
                            className={cn(
                              'inline-block rounded-full px-2 py-0.5 text-[10px] font-bold',
                              isActive
                                ? 'bg-[#E9F1FD] text-[#043FA5]'
                                : isExhausted
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-slate-200 text-slate-600'
                            )}
                          >
                            Upsell • {formatRuleStatus(u.status)}
                          </span>
                          <p className="mt-1 text-xs font-bold text-slate-900">{u.title}</p>
                          <p className="text-[11px] tabular-nums text-slate-500">
                            {formatRp(u.promo_price_rp)} • Kuota terpakai {u.used_quota}/{u.max_quota} •{' '}
                            {formatHourRange(u.active_start_hour, u.active_end_hour)}
                          </p>
                        </div>
                        {!isExhausted && (
                          <button
                            type="button"
                            disabled={toggleRuleMutation.isPending}
                            onClick={() =>
                              toggleRuleMutation.mutate({
                                kind: 'upsell',
                                id: u.id,
                                status: isActive ? 'PAUSED' : 'ACTIVE',
                              })
                            }
                            className={cn(
                              'inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-bold transition',
                              isActive
                                ? 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                : 'bg-[#043FA5] text-white hover:bg-[#033285]'
                            )}
                          >
                            {isActive ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                            <span>{isActive ? 'Jeda' : 'Aktifkan'}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Recent Real Orders Stream */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-bold text-[#043FA5]">
                    <Receipt className="h-4 w-4" />
                    <span>Riwayat Struk Masuk Terbaru (25 Terakhir)</span>
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    Mencakup transaksi real-time dari halaman toko `/toko/{store?.slug}` dan impor CSV POS.
                  </p>
                </div>
              </div>

              {ops.recent_orders.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-[#F4F7FC] p-6 text-center text-xs text-slate-500">
                  Belum ada struk transaksi tercatat.
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto">
                  <table className="w-full min-w-[560px] text-xs tabular-nums">
                    <thead className="border-b border-slate-200 text-[11px] text-slate-500">
                      <tr>
                        <th className="py-2 text-left font-semibold">Struk</th>
                        <th className="py-2 text-left font-semibold">Item</th>
                        <th className="py-2 text-left font-semibold">Kanal</th>
                        <th className="py-2 text-right font-semibold">Total Bersih</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ops.recent_orders.map((o) => (
                        <tr key={o.id}>
                          <td className="py-2.5 pr-3">
                            <p className="font-mono text-[11px] font-semibold text-[#043FA5]">
                              {o.receipt_id}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {new Date(o.ordered_at).toLocaleString('id-ID', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          </td>
                          <td className="py-2.5 pr-3 text-slate-700">
                            {o.items.map((it) => `${it.qty}x ${it.menu_name}`).join(', ')}
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className="rounded-full bg-[#F4F7FC] px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                              {formatSalesChannel(o.sales_channel)}
                            </span>
                          </td>
                          <td className="py-2.5 text-right font-bold text-slate-900">
                            {formatRp(o.total_net_rp)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </Reveal>
      ) : tab === 'whatif' ? (
        <Reveal key="whatif">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Controls */}
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
              <div>
                <h2 className="text-sm font-bold text-[#043FA5]">
                  Parameter Model Elastisitas Harga (Lokal)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Dihitung real-time di mesin ML lokal (log-linear elasticity) tanpa memanggil API Gemini.
                </p>
              </div>

              {menus.length === 0 ? (
                <p className="rounded-xl bg-[#F4F7FC] p-4 text-xs text-slate-500">
                  Tambahkan menu di Katalog terlebih dahulu untuk menjalankan simulasi What-If.
                </p>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-700">Pilih Menu</label>
                    <select
                      value={selectedMenuCode}
                      onChange={(e) => setSelectedMenuCode(e.target.value)}
                      className="mt-1 min-h-[40px] w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs font-semibold text-[#043FA5]"
                    >
                      {menus.map((m) => (
                        <option key={m.code} value={m.code}>
                          {m.name} ({formatRp(m.base_price_rp)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700">Kanal Penjualan</label>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {CHANNEL_OPTIONS.map((ch) => (
                        <button
                          key={ch.value}
                          type="button"
                          onClick={() => setChannel(ch.value)}
                          className={cn(
                            'rounded-xl border px-3 py-2 text-left text-xs transition',
                            channel === ch.value
                              ? 'border-[#043FA5] bg-[#E9F1FD] font-bold text-[#043FA5]'
                              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                          )}
                        >
                          <span className="block">{ch.label}</span>
                          <span className="text-[10px] text-slate-500">Komisi {ch.fee}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-700">Kenaikan / Penurunan HPP Bahan</span>
                      <span className="font-bold tabular-nums text-[#043FA5]">
                        {costShockPct > 0 ? `+${costShockPct}%` : `${costShockPct}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-20}
                      max={60}
                      step={5}
                      value={costShockPct}
                      onChange={(e) => setCostShockPct(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#043FA5]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-semibold text-slate-700">Penyesuaian Harga Jual</span>
                      <span className="font-bold tabular-nums text-[#043FA5]">
                        {priceChangePct > 0 ? `+${priceChangePct}%` : `${priceChangePct}%`}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-20}
                      max={40}
                      step={5}
                      value={priceChangePct}
                      onChange={(e) => setPriceChangePct(Number(e.target.value))}
                      className="mt-1.5 w-full accent-[#043FA5]"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-700">
                      Voucher Tambahan (Rp)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={500}
                      value={voucherRp}
                      onChange={(e) => setVoucherRp(Math.max(0, Number(e.target.value) || 0))}
                      className="mt-1 min-h-[38px] w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs tabular-nums"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Results & Sensitivity Curve */}
            <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
              {activeWhatIf ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-[#043FA5]">
                        Kurva Sensitivitas Laba: {activeWhatIf.menuName}
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        Elastisitas harga {activeWhatIf.elasticityUsed} • Komisi kanal{' '}
                        {activeWhatIf.commissionRatePct}% • Titik impas:{' '}
                        <strong className="text-slate-800">
                          {formatRp(activeWhatIf.simulated.breakevenPriceRp)}
                        </strong>
                      </p>
                    </div>
                    <span className="rounded-full border border-[#9EC1EB] bg-[#E9F1FD] px-2.5 py-0.5 text-[11px] font-bold text-[#043FA5]">
                      Harga Optimal: {formatRp(activeWhatIf.optimalPoint.priceRp)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-200 bg-[#F4F7FC] p-3">
                      <p className="text-[10px] font-medium text-slate-500">Harga Simulasi</p>
                      <p className="mt-1 text-sm font-extrabold tabular-nums text-[#043FA5]">
                        {formatRp(activeWhatIf.simulated.grossPriceRp)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-[#F4F7FC] p-3">
                      <p className="text-[10px] font-medium text-slate-500">Margin / Porsi</p>
                      <p
                        className={cn(
                          'mt-1 text-sm font-extrabold tabular-nums',
                          activeWhatIf.simulated.unitCmRp >= 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                        )}
                      >
                        {formatRp(activeWhatIf.simulated.unitCmRp)} (
                        {formatPct(activeWhatIf.simulated.unitCmPct)})
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-[#F4F7FC] p-3">
                      <p className="text-[10px] font-medium text-slate-500">Est. Laba / Hari</p>
                      <p className="mt-1 text-sm font-extrabold tabular-nums text-slate-900">
                        {formatRp(activeWhatIf.simulated.dailyProfitRp)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-[#F4F7FC] p-3">
                      <p className="text-[10px] font-medium text-slate-500">Selisih vs Baseline</p>
                      <p
                        className={cn(
                          'mt-1 text-sm font-extrabold tabular-nums',
                          activeWhatIf.simulated.deltaDailyProfitRp >= 0
                            ? 'text-emerald-700'
                            : 'text-red-700'
                        )}
                      >
                        {formatSignedRp(activeWhatIf.simulated.deltaDailyProfitRp)}
                      </p>
                    </div>
                  </div>

                  <div className="h-60 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={activeWhatIf.sensitivityCurve}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis
                          dataKey="priceRp"
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          tickFormatter={(v) => `${Math.round(Number(v) / 1000)}rb`}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          tickFormatter={(v) => `${Math.round(Number(v) / 1000)}rb`}
                        />
                        <Tooltip
                          formatter={(val: number) => [formatRp(val), 'Est. Laba Harian']}
                          labelFormatter={(l) => `Harga Jual: ${formatRp(Number(l))}`}
                        />
                        <Area
                          type="monotone"
                          dataKey="projectedDailyProfitRp"
                          stroke="#043FA5"
                          fill="#9EC1EB"
                          fillOpacity={0.35}
                          strokeWidth={2.5}
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </>
              ) : (
                <Skeleton className="h-64 w-full rounded-xl" />
              )}
            </section>
          </div>
        </Reveal>
      ) : (
        ops && (
          <Reveal key="ml">
            <div className="space-y-5">
              {/* Local ML Engine Summary Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#9EC1EB] bg-[#E9F1FD] px-5 py-4 text-[#043FA5]">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide">
                    {ops.ml_telemetry.engineLabel}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-700">
                    Seluruh peramalan 7 hari, deteksi anomali Z-Score/MAD, dan tambang asosiasi keranjang (Lift) dieksekusi lokal tanpa membebani kuota atau biaya token Gemini.
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-extrabold tabular-nums text-[#043FA5] shadow-sm">
                  {ops.ml_telemetry.computeMs} ms • Rp0 LLM
                </span>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                {/* Holt-Winters 7-Day Forecast Table */}
                <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-7">
                  <h2 className="text-sm font-bold text-[#043FA5]">
                    Peramalan Kebutuhan Bahan 7 Hari (Holt-Winters + Musiman Akhir Pekan)
                  </h2>
                  {ops.ml_telemetry.forecasts.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">Belum ada bahan untuk diramalkan.</p>
                  ) : (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full min-w-[520px] text-xs tabular-nums">
                        <thead className="border-b border-slate-200 text-[11px] text-slate-500">
                          <tr>
                            <th className="py-2 text-left font-semibold">Bahan</th>
                            <th className="py-2 text-right font-semibold">Prediksi 7 Hari</th>
                            <th className="py-2 text-right font-semibold">DOI Prediksi</th>
                            <th className="py-2 text-right font-semibold">Tren</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {ops.ml_telemetry.forecasts.map((f) => (
                            <tr key={f.ingredientCode}>
                              <td className="py-2.5">
                                <p className="font-semibold text-slate-900">{f.ingredientName}</p>
                                <p className="text-[10px] text-slate-400">
                                  Stok {formatQty(f.currentUsableQty, f.unit)} • Faktor weekend{' '}
                                  {f.weekendMultiplier}×
                                </p>
                              </td>
                              <td className="py-2.5 text-right font-semibold text-slate-800">
                                {formatQty(f.forecastNext7DaysTotal, f.unit)}
                              </td>
                              <td className="py-2.5 text-right font-bold text-[#043FA5]">
                                {f.forecastedDoiDays >= 90 ? '—' : `${f.forecastedDoiDays} hr`}
                              </td>
                              <td className="py-2.5 text-right">
                                <span
                                  className={cn(
                                    'rounded-full px-2 py-0.5 text-[10px] font-bold',
                                    f.trendDirection === 'NAIK'
                                      ? 'bg-emerald-50 text-emerald-700'
                                      : f.trendDirection === 'TURUN'
                                        ? 'bg-amber-50 text-amber-800'
                                        : 'bg-slate-100 text-slate-600'
                                  )}
                                >
                                  {formatStatusLabel(f.trendDirection)} ({f.trendSlopePct > 0 ? '+' : ''}
                                  {f.trendSlopePct}%)
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* Market Basket Lift & Statistical Anomalies */}
                <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-5">
                  <div>
                    <h2 className="text-sm font-bold text-[#043FA5]">
                      Market Basket Association Mining (Lift)
                    </h2>
                    <p className="text-[11px] text-slate-500">
                      Menilai kekuatan pasangan menu secara statistik untuk menyaring kandidat upsell.
                    </p>
                  </div>
                  {ops.ml_telemetry.basketRules.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Belum cukup transaksi multi-item untuk menghitung Lift keranjang.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {ops.ml_telemetry.basketRules.map((r) => (
                        <div
                          key={`${r.anchorCode}-${r.consequentCode}`}
                          className="rounded-xl border border-slate-200 bg-[#F4F7FC]/70 p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-bold text-slate-900">
                              {r.anchorName} → {r.consequentName}
                            </p>
                            <span className="shrink-0 font-mono text-[11px] font-bold text-[#043FA5]">
                              Lift {r.lift}×
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] tabular-nums text-slate-500">
                            Confidence {formatPct(r.confidencePct)} • Support {formatPct(r.supportPct)} •{' '}
                            {r.coOrders} struk bersama
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="border-t border-slate-100 pt-3">
                    <h3 className="text-xs font-bold text-[#043FA5]">
                      Detektor Anomali Statistik (Z-Score &amp; MAD)
                    </h3>
                    <div className="mt-2 space-y-2">
                      {ops.ml_telemetry.anomalies.map((a) => (
                        <div
                          key={a.metric}
                          className="flex items-center justify-between rounded-lg border border-slate-100 bg-slate-50 px-3 py-2 text-xs tabular-nums"
                        >
                          <div>
                            <p className="font-semibold text-slate-800">{a.metric}</p>
                            <p className="text-[10px] text-slate-500">
                              Z={a.zScore} • MAD={a.madScore}
                            </p>
                          </div>
                          <span
                            className={cn(
                              'rounded-full px-2 py-0.5 text-[10px] font-bold',
                              a.severity === 'ANOMALY'
                                ? 'bg-red-100 text-red-700'
                                : a.severity === 'WATCH'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-emerald-100 text-emerald-700'
                            )}
                          >
                            {formatStatusLabel(a.severity)} ({a.anomalyScore}/100)
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </Reveal>
        )
      )}
    </div>
  );
}
