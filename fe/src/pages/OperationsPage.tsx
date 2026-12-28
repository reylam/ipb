import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  ClipboardList,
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
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = searchParams.get('tab');
  const [tab, setTab] = useState<OpsTab>(
    initialTab === 'whatif' || initialTab === 'ml' ? initialTab : 'live'
  );

  useEffect(() => {
    const t = searchParams.get('tab');
    if (t === 'whatif' || t === 'ml' || t === 'live') {
      setTab(t);
    }
  }, [searchParams]);

  const handleTabChange = (next: OpsTab) => {
    setTab(next);
    setSearchParams(next === 'live' ? {} : { tab: next }, { replace: true });
  };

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
        title: vars.status === 'ACTIVE' ? 'Rule resumed' : 'Rule paused',
        description: 'Changes apply immediately on your public storefront.',
      });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Unable to update rule status',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    },
  });

  const ops = opsQuery.data;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-[#2B211C]">
            Operasional &amp; Evaluasi
          </h1>
          <p className="mt-0.5 text-[12.5px] text-[#6B5E56]">
            Pantau promo aktif, simulasi harga multikanal, statistik lanjutan, dan evaluasi simulasi Hari+3.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void opsQuery.refetch()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4DFD3] bg-white px-3 text-[12.5px] font-medium text-[#2B211C] transition hover:border-[#7C5649] hover:text-[#7C5649]"
        >
          <RefreshCw className={cn('h-3.5 w-3.5', opsQuery.isFetching && 'animate-spin')} />
          <span>Muat ulang</span>
        </button>
      </header>

      {/* Clean Underline Tabs */}
      <div className="flex flex-wrap gap-6 border-b border-[#E4DFD3] text-[13px] font-medium">
        {(
          [
            { key: 'live', label: 'Promo Aktif & Struk', icon: Activity },
            { key: 'whatif', label: 'Simulasi Harga (What-If)', icon: Sliders },
            { key: 'ml', label: 'Statistik Lanjutan', icon: Cpu },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => handleTabChange(key)}
            className={cn(
              'relative inline-flex items-center gap-1.5 pb-3 transition',
              tab === key
                ? 'text-[#7C5649]'
                : 'text-[#6B5E56] hover:text-[#2B211C]'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
            {tab === key && (
              <span className="absolute inset-x-0 -bottom-px h-0.5 bg-[#7C5649]" />
            )}
          </button>
        ))}
        <Link
          to="/evaluations"
          className="inline-flex items-center gap-1.5 pb-3 text-[#6B5E56] transition hover:text-[#7C5649]"
        >
          <ClipboardList className="h-3.5 w-3.5" />
          <span>Evaluasi Hari+3</span>
        </Link>
      </div>

      {opsQuery.isLoading ? (
        <Skeleton className="h-80 w-full rounded-xl" />
      ) : tab === 'live' && ops ? (
        <Reveal key="live">
          <div className="space-y-5">
            {/* Single-Layer Segmented Summary Bar */}
            <section className="grid grid-cols-1 divide-y divide-slate-200/80 rounded-xl border border-slate-200/80 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              <div className="px-5 py-3.5">
                <p className="text-[12px] text-slate-500">Active Storefront Rules</p>
                <p className="mt-1 text-[22px] font-semibold tabular-nums text-[#7C5649]">
                  {ops.promo_rules.filter((p) => p.status === 'ACTIVE').length +
                    ops.upsell_rules.filter((u) => u.status === 'ACTIVE').length}{' '}
                  <span className="text-[12px] font-normal text-slate-400">live now</span>
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[12px] text-slate-500">Latest 25 Orders Revenue</p>
                <p className="mt-1 text-[22px] font-semibold tabular-nums text-slate-900">
                  {formatRp(ops.recent_orders.reduce((s, o) => s + o.total_net_rp, 0))}
                </p>
              </div>
              <div className="px-5 py-3.5">
                <p className="text-[12px] text-slate-500">Upsell Redemptions</p>
                <p className="mt-1 text-[22px] font-semibold tabular-nums text-emerald-700">
                  {ops.upsell_rules.reduce((s, u) => s + u.used_quota, 0)} /{' '}
                  {ops.upsell_rules.reduce((s, u) => s + u.max_quota, 0)}
                </p>
              </div>
            </section>

          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            {/* Active & Paused Rules Control */}
            <section className="space-y-4 rounded-[16px] border border-slate-200/80 bg-white p-5 lg:col-span-5">
              <div>
                <h2 className="text-[15px] font-semibold text-slate-900">
                  Promo &amp; Smart Upsell Rules
                </h2>
                <p className="text-[12px] text-slate-500">
                  Pause or resume live rules displayed on /toko/{store?.slug}.
                </p>
              </div>

              {ops.promo_rules.length === 0 && ops.upsell_rules.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 bg-[#FAF8F1] p-5 text-center text-[12.5px] text-slate-500">
                  No active promo or upsell rules yet. Run an AI Strategist investigation and click Approve to publish.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {ops.promo_rules.map((p) => {
                    const isActive = p.status === 'ACTIVE';
                    return (
                      <div
                        key={p.id}
                        className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-[#FAF8F1] p-3.5"
                      >
                        <div className="min-w-0">
                          <span
                            className={cn(
                              'inline-block rounded-md px-2 py-0.5 text-[10.5px] font-medium',
                              isActive
                                ? 'bg-emerald-50 text-emerald-700'
                                : 'bg-slate-200 text-slate-600'
                            )}
                          >
                            Promo · {formatRuleStatus(p.status)}
                          </span>
                          <p className="mt-1 text-xs font-semibold text-slate-900">{p.title}</p>
                          <p className="text-[11px] tabular-nums text-slate-500">
                            Discount {formatRp(p.discount_amount_rp)} ·{' '}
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
                            'inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium transition',
                            isActive
                              ? 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                              : 'bg-[#7C5649] text-white hover:bg-[#634237]'
                          )}
                        >
                          {isActive ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                          <span>{isActive ? 'Pause' : 'Resume'}</span>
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
                        className="flex items-start justify-between gap-3 rounded-xl border border-slate-200/80 bg-[#FAF8F1] p-3.5"
                      >
                        <div className="min-w-0">
                          <span
                            className={cn(
                              'inline-block rounded-md px-2 py-0.5 text-[10.5px] font-medium',
                              isActive
                                ? 'bg-[#F2ECE7] text-[#7C5649]'
                                : isExhausted
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-slate-200 text-slate-600'
                            )}
                          >
                            Upsell · {formatRuleStatus(u.status)}
                          </span>
                          <p className="mt-1 text-xs font-semibold text-slate-900">{u.title}</p>
                          <p className="text-[11px] tabular-nums text-slate-500">
                            {formatRp(u.promo_price_rp)} · Quota {u.used_quota}/{u.max_quota} ·{' '}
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
                              'inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2.5 text-[11px] font-medium transition',
                              isActive
                                ? 'border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                                : 'bg-[#7C5649] text-white hover:bg-[#634237]'
                            )}
                          >
                            {isActive ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                            <span>{isActive ? 'Pause' : 'Resume'}</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Recent Real Orders Stream */}
            <section className="rounded-[16px] border border-slate-200/80 bg-white p-5 lg:col-span-7">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
                    <Receipt className="h-4 w-4 text-[#7C5649]" />
                    <span>Recent Receipts (Latest 25)</span>
                  </h2>
                  <p className="text-[12px] text-slate-500">
                    Live checkout orders from /toko/{store?.slug} and imported POS CSV logs.
                  </p>
                </div>
              </div>

              {ops.recent_orders.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-[#FAF8F1] p-6 text-center text-[12.5px] text-slate-500">
                  No receipts recorded yet.
                </p>
              ) : (
                <div className="mt-3 max-h-[600px] overflow-auto">
                  <table className="w-full min-w-[560px] text-xs tabular-nums">
                    <thead className="sticky top-0 border-b border-slate-200 bg-white text-[11px] text-slate-500">
                      <tr>
                        <th className="py-2.5 text-left font-medium">Receipt</th>
                        <th className="py-2.5 text-left font-medium">Items</th>
                        <th className="py-2.5 text-left font-medium">Channel</th>
                        <th className="py-2.5 text-right font-medium">Net Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ops.recent_orders.map((o) => (
                        <tr key={o.id} className="hover:bg-[#FAF8F1]">
                          <td className="py-2.5 pr-3">
                            <p className="font-mono text-[11px] font-medium text-[#7C5649]">
                              {o.receipt_id}
                            </p>
                            <p className="text-[10.5px] text-slate-400">
                              {new Date(o.ordered_at).toLocaleString('en-US', {
                                day: '2-digit',
                                month: 'short',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </p>
                          </td>
                          <td className="py-2.5 pr-3 text-slate-600">
                            {o.items.map((it) => `${it.qty}× ${it.menu_name}`).join(', ')}
                          </td>
                          <td className="whitespace-nowrap py-2.5 pr-3">
                            <span className="inline-block whitespace-nowrap rounded-md border border-slate-200/80 bg-[#FAF8F1] px-2 py-0.5 text-[10.5px] font-medium text-slate-600">
                              {formatSalesChannel(o.sales_channel)}
                            </span>
                          </td>
                          <td className="whitespace-nowrap py-2.5 text-right font-semibold text-slate-900">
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
          </div>
        </Reveal>
      ) : tab === 'whatif' ? (
        <Reveal key="whatif">
          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
            {/* Controls */}
            <section className="space-y-4 rounded-[16px] border border-slate-200/80 bg-white p-5 lg:col-span-5">
              <div>
                <h2 className="text-[15px] font-semibold text-slate-900">
                  Price Elasticity Model Parameters
                </h2>
                <p className="text-[12px] text-slate-500">
                  Computed instantaneously in the local log-linear elasticity engine.
                </p>
              </div>

              {menus.length === 0 ? (
                <p className="rounded-xl bg-[#FAF8F1] p-4 text-xs text-slate-500">
                  Add a menu item in Catalog first to run What-If simulations.
                </p>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label htmlFor="whatif-menu" className="text-xs font-medium text-slate-700">
                      Select Menu
                    </label>
                    <select
                      id="whatif-menu"
                      value={selectedMenuCode}
                      onChange={(e) => setSelectedMenuCode(e.target.value)}
                      className="mt-1 h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-xs font-medium text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
                    >
                      {menus.map((m) => (
                        <option key={m.code} value={m.code}>
                          {m.name} ({formatRp(m.base_price_rp)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#2B211C]">Kanal Penjualan</span>
                      <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                        Asumsi komisi
                      </span>
                    </div>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {CHANNEL_OPTIONS.map((ch) => (
                        <button
                          key={ch.value}
                          type="button"
                          onClick={() => setChannel(ch.value)}
                          className={cn(
                            'rounded-[10px] border px-3 py-2 text-left text-xs transition',
                            channel === ch.value
                              ? 'border-[#7C5649] bg-[#F2ECE7] font-semibold text-[#7C5649]'
                              : 'border-[#E4DFD3] bg-white text-[#6B5E56] hover:bg-[#FAF8F1]'
                          )}
                        >
                          <span className="block">{ch.label}</span>
                          <span className="text-[10.5px] text-[#6B5E56]">Komisi {ch.fee}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700">Ingredient Cost Shock</span>
                      <span className="font-semibold tabular-nums text-[#7C5649]">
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
                      className="mt-1.5 w-full accent-[#7C5649]"
                    />
                  </div>

                  <div>
                    <div className="flex justify-between text-xs">
                      <span className="font-medium text-slate-700">Selling Price Adjustment</span>
                      <span className="font-semibold tabular-nums text-[#7C5649]">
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
                      className="mt-1.5 w-full accent-[#7C5649]"
                    />
                  </div>

                  <div>
                    <label htmlFor="whatif-voucher" className="text-xs font-medium text-[#2B211C]">
                      Tambahan Diskon Voucer (Rp)
                    </label>
                    <input
                      id="whatif-voucher"
                      type="text"
                      inputMode="numeric"
                      placeholder="0"
                      value={voucherInput}
                      onChange={(e) => {
                        const cleaned = e.target.value
                          .replace(/[^0-9]/g, '')
                          .replace(/^0+(?=\d)/, '');
                        setVoucherInput(cleaned);
                      }}
                      className="mt-1 h-10 w-full rounded-[10px] border border-[#E4DFD3] bg-[#FAF8F1] px-3 text-xs tabular-nums text-[#2B211C] placeholder:text-[#8A7D74] focus:border-[#7C5649] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              )}
            </section>

            {/* Results & Sensitivity Curve */}
            <section className="space-y-4 rounded-[16px] border border-slate-200/80 bg-white p-5 lg:col-span-7">
              {activeWhatIf ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-[15px] font-semibold text-slate-900">
                        Profit Sensitivity Curve: {activeWhatIf.menuName}
                      </h2>
                      <p className="text-[11.5px] text-slate-500">
                        Elasticity {activeWhatIf.elasticityUsed} · Channel fee{' '}
                        {activeWhatIf.commissionRatePct}% · Break-even:{' '}
                        <strong className="text-slate-800">
                          {formatRp(activeWhatIf.simulated.breakevenPriceRp)}
                        </strong>
                      </p>
                    </div>
                    <span className="rounded-md border border-[#DFD3C8] bg-[#F2ECE7] px-2.5 py-1 text-[11px] font-semibold text-[#7C5649]">
                      Optimal Price: {formatRp(activeWhatIf.optimalPoint.priceRp)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-slate-100 bg-[#FAF8F1] p-3">
                      <p className="text-[10.5px] font-medium text-slate-500">Simulated Price</p>
                      <p className="mt-1 text-sm font-semibold tabular-nums text-[#7C5649]">
                        {formatRp(activeWhatIf.simulated.grossPriceRp)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-[#FAF8F1] p-3">
                      <p className="text-[10.5px] font-medium text-slate-500">Margin / Serving</p>
                      <p
                        className={cn(
                          'mt-1 text-sm font-semibold tabular-nums',
                          activeWhatIf.simulated.unitCmRp >= 0
                            ? 'text-emerald-700'
                            : 'text-rose-600'
                        )}
                      >
                        {formatRp(activeWhatIf.simulated.unitCmRp)} (
                        {formatPct(activeWhatIf.simulated.unitCmPct)})
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-[#FAF8F1] p-3">
                      <p className="text-[10.5px] font-medium text-slate-500">Est. Daily Profit</p>
                      <p className="mt-1 text-sm font-semibold tabular-nums text-slate-900">
                        {formatRp(activeWhatIf.simulated.dailyProfitRp)}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-100 bg-[#FAF8F1] p-3">
                      <p className="text-[10.5px] font-medium text-slate-500">Delta vs Baseline</p>
                      <p
                        className={cn(
                          'mt-1 text-sm font-semibold tabular-nums',
                          activeWhatIf.simulated.deltaDailyProfitRp >= 0
                            ? 'text-emerald-700'
                            : 'text-rose-600'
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
                          tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                        />
                        <YAxis
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          tickFormatter={(v) => `${Math.round(Number(v) / 1000)}k`}
                        />
                        <Tooltip
                          formatter={(val: number) => [formatRp(val), 'Est. Daily Profit']}
                          labelFormatter={(l) => `Selling Price: ${formatRp(Number(l))}`}
                        />
                        <Area
                          type="monotone"
                          dataKey="projectedDailyProfitRp"
                          stroke="#7C5649"
                          fill="#D5C7BA"
                          fillOpacity={0.3}
                          strokeWidth={2}
                          isAnimationActive={false}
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
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] border border-[#DFD3C8] bg-[#F2ECE7] px-5 py-4 text-[#7C5649]">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wide">
                    {ops.ml_telemetry.engineLabel}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-700">
                    Prediksi permintaan 7 hari (validasi otomatis 80/20), deteksi anomali Z-Score/MAD, dan analisis keranjang belanja berjalan lokal tanpa biaya token LLM.
                  </p>
                </div>
                <span className="shrink-0 rounded-md bg-white px-3 py-1 text-xs font-semibold tabular-nums text-[#7C5649]">
                  {ops.ml_telemetry.computeMs} ms · Rp0 LLM
                </span>
              </div>

              {ops.ml_telemetry.forecasts.length > 0 &&
                ops.ml_telemetry.forecasts.every((f) => f.historicalAvgDaily === 0) && (
                  <div className="rounded-[14px] border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                    Belum ada riwayat transaksi yang cukup untuk kalibrasi otomatis. Unggah minimal 10 sampai 30 hari data penjualan CSV POS di halaman <b>Katalog &amp; Stok</b> agar akurasi prediksi (MAPE/RMSE) aktif optimal.
                  </div>
                )}

              <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
                {/* Auto-Tuned Holt 7-Day Forecast Table */}
                <section className="rounded-[16px] border border-slate-200/80 bg-white p-5 lg:col-span-7">
                  <h2 className="text-[15px] font-semibold text-slate-900">
                    Prediksi Permintaan Bahan 7 Hari (Auto-Tuned Holt 80/20)
                  </h2>
                  {ops.ml_telemetry.forecasts.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">Belum ada bahan baku yang dapat diprediksi.</p>
                  ) : (
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full min-w-[560px] text-xs tabular-nums">
                        <thead className="border-b border-slate-200 text-[11px] text-slate-500">
                          <tr>
                            <th className="py-2 text-left font-medium">Bahan Baku</th>
                            <th className="py-2 text-right font-medium">Prediksi 7 Hari</th>
                            <th className="py-2 text-right font-medium">DOI Prediksi</th>
                            <th className="py-2 text-right font-medium">Akurasi / Tren</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {ops.ml_telemetry.forecasts.map((f) => (
                            <tr key={f.ingredientCode}>
                              <td className="py-2.5">
                                <p className="font-medium text-slate-900">{f.ingredientName}</p>
                                <p className="text-[10.5px] text-slate-400">
                                  Stok {formatQty(f.currentUsableQty, f.unit)} · Faktor akhir pekan{' '}
                                  {f.weekendMultiplier}×
                                  {f.isAutoTuned && f.tunedAlpha !== undefined && f.tunedBeta !== undefined
                                    ? ` · α=${f.tunedAlpha} β=${f.tunedBeta} (${f.trainingDays ?? 0}h)`
                                    : ''}
                                </p>
                              </td>
                              <td className="py-2.5 text-right font-medium text-slate-800">
                                {formatQty(f.forecastNext7DaysTotal, f.unit)}
                              </td>
                              <td className="py-2.5 text-right font-semibold text-[#7C5649]">
                                {f.forecastedDoiDays >= 90 ? '90+ h' : `${f.forecastedDoiDays} h`}
                              </td>
                              <td className="py-2.5 text-right">
                                <div className="flex flex-col items-end gap-1">
                                  <span
                                    className={cn(
                                      'rounded-md px-2 py-0.5 text-[10.5px] font-medium',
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
                                  {f.validationMapePct !== null && f.validationMapePct !== undefined && (
                                    <span className="text-[10px] text-slate-500">
                                      MAPE {f.validationMapePct}%
                                      {f.naiveBaselineMapePct !== null && f.naiveBaselineMapePct !== undefined
                                        ? ` vs naive ${f.naiveBaselineMapePct}%`
                                        : ''}
                                    </span>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                {/* Market Basket Lift & Statistical Anomalies */}
                <section className="space-y-4 rounded-[16px] border border-slate-200/80 bg-white p-5 lg:col-span-5">
                  <div>
                    <h2 className="text-[15px] font-semibold text-slate-900">
                      Market Basket Association Mining (Lift)
                    </h2>
                    <p className="text-[12px] text-slate-500">
                      Statistical pairing strength used to filter smart upsell candidates.
                    </p>
                  </div>
                  {ops.ml_telemetry.basketRules.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Not enough multi-item orders yet to compute basket lift.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {ops.ml_telemetry.basketRules.map((r) => (
                        <div
                          key={`${r.anchorCode}-${r.consequentCode}`}
                          className="rounded-xl border border-slate-200/80 bg-[#FAF8F1] p-3 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="font-medium text-slate-900">
                              {r.anchorName} → {r.consequentName}
                            </p>
                            <span className="shrink-0 font-mono text-[11px] font-semibold text-[#7C5649]">
                              Lift {r.lift}×
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] tabular-nums text-slate-500">
                            Confidence {formatPct(r.confidencePct)} · Support {formatPct(r.supportPct)} ·{' '}
                            {r.coOrders} co-orders
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="border-t border-slate-100 pt-3">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Statistical Anomaly Detector (Z-Score &amp; MAD)
                    </h3>
                    <div className="mt-2 space-y-2">
                      {ops.ml_telemetry.anomalies.map((a) => (
                        <div
                          key={a.metric}
                          className="flex items-center justify-between rounded-lg border border-slate-100 bg-[#FAF8F1] px-3 py-2 text-xs tabular-nums"
                        >
                          <div>
                            <p className="font-medium text-slate-800">{a.metric}</p>
                            <p className="text-[10.5px] text-slate-500">
                              Z={a.zScore} · MAD={a.madScore}
                            </p>
                          </div>
                          <span
                            className={cn(
                              'rounded-md px-2 py-0.5 text-[10.5px] font-medium',
                              a.severity === 'ANOMALY'
                                ? 'bg-rose-50 text-rose-700'
                                : a.severity === 'WATCH'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-emerald-50 text-emerald-700'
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
