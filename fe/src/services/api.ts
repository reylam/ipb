import type {
  AgentMode,
  AgentRunStatus,
  ApprovalStatus,
  BusinessType,
  MenuCategory,
  MenuQuadrant,
} from '@/lib/formatters';

export const TOKEN_STORAGE_KEY = 'nalaris_token';
const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

/** Dikirim saat server menolak token (kedaluwarsa/tidak valid) agar AuthContext mengakhiri sesi. */
export const UNAUTHORIZED_EVENT = 'nalaris:unauthorized';

export const NETWORK_ERROR_MESSAGE =
  'Tidak dapat terhubung ke server. Periksa koneksi internet lalu coba lagi.';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getStoredToken();
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${url}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', NETWORK_ERROR_MESSAGE);
  }

  if (res.status === 401 && token) {
    setStoredToken(null);
    window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const body = (await res.json().catch(() => null)) as
    | { error?: { code?: string; message?: string } }
    | null;

  if (!res.ok) {
    throw new ApiError(
      res.status,
      body?.error?.code ?? 'REQUEST_FAILED',
      body?.error?.message ?? 'Permintaan gagal diproses.'
    );
  }
  return body as T;
}

export interface UserDto {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
}

export interface StoreDto {
  id: string;
  name: string;
  slug: string;
  business_type: BusinessType;
  city: string | null;
}

export interface AuthResponse {
  token: string;
  user: UserDto;
  store: StoreDto;
}

export interface AnomalyDto {
  code: string;
  severity: 'CRITICAL' | 'WARNING';
  title: string;
  summary: string;
  suggestedMode: AgentMode;
  suggestedTriggerText: string;
  metrics: Record<string, number | string>;
}

export interface InventoryRadarItemDto {
  code: string;
  name: string;
  unit: string;
  currentUnitCostRp: number;
  usableQty: number;
  avgDailyUsage: number;
  doiDays: number;
  dteDays: number;
  status: 'KRITIS' | 'EXPIRED_BLOCKED' | 'AMAN';
  expiredBlockedCount: number;
  expiredBlockedQty: number;
  /** Stock that will expire before it is used (0 unless status is KRITIS). */
  atRiskQty?: number;
  atRiskValueRp?: number;
}

export interface MenuMatrixItemDto {
  code: string;
  name: string;
  category: MenuCategory;
  qtySold: number;
  ordersWithMenu: number;
  newCustOrdersWithMenu: number;
  coPurchaseOrdersWithMenu: number;
  totalOrders: number;
  totalNewCustOrders: number;
  netPriceRp: number;
  hppRp: number;
  cmRp: number;
  cmPct: number;
  activeVoucherRp: number;
  mixPct: number;
  orderPenetrationRate: number;
  newCustBasketShare: number;
  coPurchaseRate: number;
  quadrant: MenuQuadrant;
  isTrafficDriver: boolean;
}

export interface OverviewResponse {
  store: StoreDto | null;
  kpis: {
    active_menu_count: number;
    total_orders_60d: number;
    critical_inventory_count: number;
    anomaly_count: number;
    waste_risk_value_rp?: number;
    last_tool_output_tokens: number;
    token_budget_limit: number;
  };
  anomalies: AnomalyDto[];
  inventory_radar: InventoryRadarItemDto[];
  menu_matrix: {
    popThresholdPct: number;
    weightedAvgCmRp: number;
    items: MenuMatrixItemDto[];
  };
  active_promo_rules?: {
    id: string;
    ruleType: string;
    targetMenuCode: string | null;
    title: string;
    discountAmountRp: number;
    activeStartHour: number;
    activeEndHour: number;
    status: string;
  }[];
  active_upsell_rules?: {
    id: string;
    anchorMenuCode: string;
    upsellMenuCode: string;
    upsellMenuName: string;
    title: string;
    promoPriceRp: number;
    maxQuota: number;
    usedQuota: number;
    remainingQuota: number;
    activeStartHour: number;
    activeEndHour: number;
    status: string;
  }[];
  feedback_memory_count: number;
  feedback_memory: string[];
  latest_run_id: string | null;
  pending_approval_run_id: string | null;
}

export interface CatalogIngredientDto {
  id: string;
  code: string;
  name: string;
  unit: 'ml' | 'g' | 'pcs' | 'lbr';
  current_unit_cost_rp: number;
  default_shelf_life_days: number;
  is_critical: boolean;
  usable_qty: number;
  batches: {
    id: string;
    batch_code: string;
    remaining_qty: number;
    expires_at: string;
    status: string;
  }[];
}

export interface CatalogMenuDto {
  id: string;
  code: string;
  name: string;
  category: MenuCategory;
  base_price_rp: number;
  other_cost_rp: number;
  packaging_cost_rp: number;
  packaging_included_in_hpp: boolean;
  production_mode: 'MADE_TO_ORDER' | 'SMALL_BATCH_ON_DEMAND' | 'PRE_BATCHED';
  is_active: boolean;
  hpp_rp: number;
  cm_rp: number;
  cm_pct: number;
  recipes: { ingredient_code: string; qty_per_serving: number }[];
}

export type WasteReasonCode =
  | 'OVER_ORDERING'
  | 'LOW_TRAFFIC'
  | 'STORAGE_ISSUE'
  | 'SUPPLIER_DEFECT'
  | 'OVER_PREP';

export type PosCsvPreset =
  | 'AUTO'
  | 'NALARIS'
  | 'MOKA'
  | 'MAJOO'
  | 'QASIR'
  | 'OLSERA';

export interface PosCsvPresetDto {
  id: Exclude<PosCsvPreset, 'AUTO'>;
  label: string;
  description: string;
  sampleHeaders: string[];
  dateExample: string;
}

export interface CsvMappedColumnsDto {
  receipt: string | null;
  menu: string | null;
  qty: string | null;
  date: string | null;
  time: string | null;
  channel: string | null;
  newCustomer: string | null;
}

export interface ImportOrdersCsvResponse {
  dry_run?: boolean;
  total_rows: number;
  matched_rows: number;
  imported_orders?: number;
  imported_items?: number;
  skipped_receipts?: number;
  orders_detected?: number;
  unmatched_menus: string[];
  detected_preset: Exclude<PosCsvPreset, 'AUTO'>;
  mapped_columns: CsvMappedColumnsDto;
}

export interface PosIntegrationPreviewResponse {
  supported_csv_presets: PosCsvPresetDto[];
  inbound_pos_sync: {
    endpoint: string;
    method: 'POST';
    auth_header: string;
    sample_payload: {
      source_pos: 'MOKA' | 'MAJOO' | 'QASIR' | 'OLSERA' | 'CUSTOM_POS';
      dry_run: boolean;
      orders: {
        receipt_id: string;
        ordered_at: string;
        sales_channel: 'DIRECT_WEB' | 'GOFOOD' | 'GRABFOOD' | 'SHOPEEFOOD';
        is_new_customer: boolean;
        items: { menu_code: string; qty: number }[];
      }[];
    };
  };
  outbound_hitl_webhook: {
    event: 'HITL_APPROVED';
    transport: string;
    sample_payload: Record<string, unknown>;
  };
}

export interface PosSyncResponse {
  dry_run: boolean;
  source_pos: string;
  valid_orders?: number;
  valid_items?: number;
  imported_orders?: number;
  imported_items?: number;
  skipped_receipts?: number;
  unmatched_menus: string[];
}

export interface WasteSummaryDto {
  total_waste_rp: number;
  expired_batch_count: number;
  top_reason: WasteReasonCode | null;
  top_reason_label: string | null;
  prevention_tip: string;
  by_reason: {
    reason: WasteReasonCode;
    label: string;
    batch_count: number;
    total_waste_rp: number;
    share_pct: number;
  }[];
  items: {
    batch_id: string;
    batch_code: string;
    ingredient_id: string;
    ingredient_code: string;
    ingredient_name: string;
    unit: string;
    qty: number;
    waste_value_rp: number;
    expires_at: string;
    reason: WasteReasonCode;
    reason_label: string;
    note: string | null;
    confirmed_by_owner: boolean;
  }[];
}

export interface CatalogResponse {
  store: StoreDto | null;
  ingredients: CatalogIngredientDto[];
  menus: CatalogMenuDto[];
  waste_summary?: WasteSummaryDto;
}

export interface AgentTraceStepDto {
  stepOrder: number;
  toolName: string;
  traceTitle: string;
  traceFacts: string[];
  traceRationale: string;
  outputTokens: number;
  durationMs: number;
  compactOutput: Record<string, unknown>;
}

export interface RejectedCandidateDto {
  code: string;
  name: string;
  category: MenuCategory;
  reason: string;
  explanation: string;
}

export interface Mode2ProjectionDto {
  mode: 'MODE_2_OVERSTOCK';
  horizonLabel: string;
  isConversionAssumption: true;
  anchorQtyPerDay: number;
  baselineCmTotalRp: number;
  surplusMl: number;
  wasteBeforeRp: number;
  beforeNetProfitRp: number;
  maxQuota: number;
  promoPriceRp: number;
  fullHppRp: number;
  incrementalNewCostRp: number;
  productionMode: string;
  scenarios: {
    key: 'CONSERVATIVE' | 'MODERATE' | 'OPTIMISTIC';
    label: string;
    conversionRatePct: number;
    soldPortions: number;
    ingredientSavedMl: number;
    remainingWasteMl: number;
    remainingWasteRp: number;
    upsellMarginAboveFullHppRp: number;
    unusedPreBatchPenaltyRp: number;
    totalNetProfitRp: number;
    deltaVsBeforeRp: number;
    deltaVsBeforePct: number;
    wasteReductionPct: number;
  }[];
  stockProtection?: {
    ingredientCode: string;
    ingredientName: string;
    unit: string;
    totalUsableQty: number;
    reservedForPriorityMenusQty: number;
    safeClearanceSurplusQty: number;
    protectedMenuNames: string[];
  };
  channelSafety?: {
    channel: 'DIRECT_WEB' | 'GOFOOD' | 'GRABFOOD' | 'SHOPEEFOOD';
    commissionRatePct: number;
    netPriceRp: number;
    netMarginFullHppRp: number;
    netMarginIncrementalRp: number;
    status: 'SAFE' | 'CLEARANCE_ONLY' | 'LOSS_RISK';
  }[];
  calibration?: {
    applied: boolean;
    sampleEvaluations: number;
    sampleAnchorOrders: number;
    priorModeratePct: number;
    calibratedModeratePct: number;
    weightUsed: number;
    note: string;
  };
}

export interface Mode1ProjectionDto {
  mode: 'MODE_1_COST_SPIKE';
  horizonDays: number;
  isConversionAssumption: true;
  isTrafficDriver: boolean;
  recommendedAction: string;
  beforeDailyCmRp: number;
  beforeHorizonProfitRp: number;
  anchorQtyPerDay: number;
  offpeakAnchorQtyPerDay: number;
  scenarios: {
    key: 'CONSERVATIVE' | 'MODERATE' | 'OPTIMISTIC';
    label: string;
    conversionRatePct: number;
    horizonDays: number;
    projectedNetProfitRp: number;
    deltaVsBeforeRp: number;
    deltaVsBeforePct: number;
  }[];
}

export interface PurchaseOrderDraftDto {
  ingredientCode: string;
  ingredientName: string;
  unit: string;
  currentUsableQty: number;
  avgDailyUsage: number;
  recommendedOrderQty: number;
  targetCoverageDays: number;
  estimatedCostRp: number;
  supplierNote: string;
}

export interface CriticCheckItemDto {
  code: string;
  label: string;
  passed: boolean;
  note: string;
}

export interface CriticAuditReportDto {
  agentName: string;
  score: number;
  verdict: 'PASS' | 'REVISED_AND_PASS' | 'NEEDS_REVIEW';
  checks: CriticCheckItemDto[];
  revisionsApplied: string[];
  localComputeMs: number;
  estimatedLlmTokensSaved: number;
}

export interface ProposedPayloadDto {
  headline: string;
  businessSummary: string;
  promoAction?: {
    ruleType: string;
    targetMenuCode: string;
    title: string;
    discountAmountRp: number;
    activeStartHour: number;
    activeEndHour: number;
  };
  upsellActions: {
    anchorMenuCode: string;
    upsellMenuCode: string;
    title: string;
    promoPriceRp: number;
    maxQuota: number;
    activeStartHour: number;
    activeEndHour: number;
  }[];
  purchaseOrderDraft?: PurchaseOrderDraftDto;
  criticAudit?: CriticAuditReportDto;
}

export interface AgentRunDetailResponse {
  run_id: string;
  parent_run_id: string | null;
  mode: AgentMode;
  trigger_type: string;
  trigger_text: string;
  status: AgentRunStatus;
  used_fallback: boolean;
  summary_text: string | null;
  tokens: {
    tool_output_tokens: number;
    tool_budget_limit: number;
    llm_input_tokens: number;
    llm_output_tokens: number;
  };
  trace: AgentTraceStepDto[];
  approval: {
    id: string;
    status: ApprovalStatus;
    proposed_payload: ProposedPayloadDto;
    rejected_candidates: RejectedCandidateDto[];
    projection: Mode1ProjectionDto | Mode2ProjectionDto;
    target_ingredient_code: string | null;
    physical_stock_confirmed: number | null;
    proposed_max_quota: number | null;
    modified_max_quota: number | null;
    rejection_reason: string | null;
    decided_at: string | null;
  } | null;
}

export type AgentSweepStatus =
  | 'PROPOSED'
  | 'PENDING_EXISTS'
  | 'NO_ANOMALY'
  | 'ALREADY_CHECKED'
  | 'NO_PROPOSAL'
  | 'SKIPPED_DEADLINE'
  | 'ERROR';

export interface AgentSweepResultDto {
  store_id: string;
  status: AgentSweepStatus;
  run_id: string | null;
  anomaly_title: string | null;
  notified: boolean;
}

export interface TelegramStatusDto {
  configured: boolean;
  bot_username: string | null;
  linked: boolean;
  telegram_username: string | null;
  linked_at: string | null;
}

export interface AgentRunListItemDto {
  run_id: string;
  parent_run_id: string | null;
  mode: AgentMode;
  trigger_type: string;
  trigger_text: string;
  status: AgentRunStatus;
  used_fallback: boolean;
  tool_output_tokens: number;
  started_at: string;
  approval_id: string | null;
  approval_status: ApprovalStatus | null;
  headline: string | null;
}

export interface StorefrontMenuDto {
  code: string;
  name: string;
  category: MenuCategory;
  base_price_rp: number;
  effective_price_rp: number;
  active_promo_title: string | null;
  active_discount_rp: number;
  /** Sisa porsi dari stok layak pakai; null = menu tanpa resep (stok tidak dilacak). */
  available_servings: number | null;
}

export interface StorefrontUpsellDto {
  id: string;
  anchor_menu_code: string;
  upsell_menu_code: string;
  upsell_menu_name: string;
  title: string;
  promo_price_rp: number;
  max_quota: number;
  used_quota: number;
  remaining_quota: number;
  active_start_hour: number;
  active_end_hour: number;
}

export interface PublicStorefrontConfigResponse {
  store: StoreDto;
  current_hour: number;
  menus: StorefrontMenuDto[];
  active_promos: {
    id: string;
    rule_type: string;
    target_menu_code: string | null;
    title: string;
    discount_amount_rp: number;
    active_start_hour: number;
    active_end_hour: number;
  }[];
  active_upsells: StorefrontUpsellDto[];
}

export interface CheckoutResponse {
  receipt_id: string;
  total_net_rp: number;
  total_discount_rp: number;
  upsell_remaining_quota: number | null;
  deducted_ingredients: { ingredientCode: string; deductedQty: number }[];
}

export interface EvaluationListItemDto {
  approval_id: string;
  run_id: string;
  status: ApprovalStatus;
  mode: AgentMode;
  headline: string;
  decided_at: string | null;
  proposed_max_quota: number | null;
  modified_max_quota: number | null;
}

/** Evaluasi pasca-keputusan dari transaksi nyata. Nilai null = data belum cukup. */
export interface EvaluationDetailResponse {
  approval_id: string;
  is_simulation: boolean;
  banner_label: string;
  mode: AgentMode;
  horizon_label: string;
  is_final: boolean;
  window_start: string;
  window_end: string;
  orders_in_window: number;
  revenue_in_window_rp: number;
  upsell_conversion_projected_pct: number;
  upsell_conversion_actual_pct: number | null;
  upsell_taken_count: number;
  waste_saved_liters: number;
  waste_saved_rp: number;
  blended_margin_pct: number | null;
  baseline_margin_pct: number | null;
  regular_sales_change_pct: number | null;
  anti_cannibalization_status: 'AMAN' | 'WASPADA' | 'BELUM_CUKUP_DATA';
  anti_cannibalization_note: string;
  metrics: {
    label: string;
    projected: string;
    actual: string;
    status: 'ON_TRACK' | 'ABOVE_TARGET' | 'WATCH' | 'NO_DATA';
  }[];
}

export interface ParsedIngredientImportDto {
  name: string;
  unit: 'ml' | 'g' | 'pcs' | 'lbr';
  current_unit_cost_rp: number;
  default_shelf_life_days: number;
  initial_stock_qty: number;
  initial_dte_days: number;
  is_critical: boolean;
}

export interface MarketTrendDto {
  id: string;
  title: string;
  businessTypes: BusinessType[];
  momentum: 'NAIK_PESAT' | 'STABIL_TINGGI' | 'EMERGING';
  demandSignal: string;
  priceBandRp: string;
  targetMarginPct: number;
  summary: string;
  keyIngredients: string[];
  suggestedGoal: string;
}

export interface RndIngredientSpecDto {
  name: string;
  existing_code?: string;
  is_existing: boolean;
  unit: 'ml' | 'g' | 'pcs' | 'lbr';
  unit_cost_rp: number;
  shelf_life_days: number;
  qty_per_serving: number;
  initial_stock_qty: number;
}

export interface RndProductConceptDto {
  id: string;
  name: string;
  category: MenuCategory;
  trendTag: string;
  pitch: string;
  targetCustomer: string;
  base_price_rp: number;
  other_cost_rp: number;
  packaging_cost_rp: number;
  hpp_rp: number;
  cm_rp: number;
  cm_pct: number;
  reusesExistingStockCount: number;
  ingredients: RndIngredientSpecDto[];
}

export interface RndIdeationResponse {
  used_ai: boolean;
  store_name: string;
  business_type: BusinessType;
  existing_ingredient_count: number;
  overstock_opportunity: string | null;
  selected_trend: MarketTrendDto | null;
  concepts: RndProductConceptDto[];
}

export interface WhatIfMenuBaselineDto {
  menuCode: string;
  menuName: string;
  basePriceRp: number;
  baseHppRp: number;
  avgDailyQty: number;
  isTrafficDriver: boolean;
}

export interface LiveOperationsResponse {
  what_if_baselines?: WhatIfMenuBaselineDto[];
  recent_orders: {
    id: string;
    receipt_id: string;
    sales_channel: string;
    is_new_customer: boolean;
    total_net_rp: number;
    total_discount_rp: number;
    ordered_at: string;
    items: { menu_code: string; menu_name: string; qty: number; unit_price_rp: number }[];
  }[];
  promo_rules: {
    id: string;
    rule_type: string;
    target_menu_code: string | null;
    title: string;
    discount_amount_rp: number;
    active_start_hour: number;
    active_end_hour: number;
    status: string;
  }[];
  upsell_rules: {
    id: string;
    anchor_menu_code: string;
    upsell_menu_code: string;
    upsell_menu_name: string;
    title: string;
    promo_price_rp: number;
    max_quota: number;
    used_quota: number;
    remaining_quota: number;
    active_start_hour: number;
    active_end_hour: number;
    status: string;
  }[];
  ml_telemetry: {
    computeMs: number;
    engineLabel: string;
    forecasts: {
      ingredientCode: string;
      ingredientName: string;
      unit: string;
      currentUsableQty: number;
      historicalAvgDaily: number;
      forecastNext7DaysTotal: number;
      forecastAvgDaily: number;
      forecastedDoiDays: number;
      weekendMultiplier: number;
      trendDirection: 'NAIK' | 'TURUN' | 'STABIL';
      trendSlopePct: number;
      tunedAlpha?: number;
      tunedBeta?: number;
      isAutoTuned?: boolean;
      validationMapePct?: number | null;
      validationRmse?: number | null;
      naiveBaselineMapePct?: number | null;
      validationSampleDays?: number;
      trainingDays?: number;
    }[];
    basketRules: {
      anchorCode: string;
      anchorName: string;
      consequentCode: string;
      consequentName: string;
      supportPct: number;
      confidencePct: number;
      lift: number;
      coOrders: number;
      opportunityTag: 'ORGANIC_STRONG' | 'UPSELL_OPPORTUNITY' | 'NEUTRAL';
    }[];
    anomalies: {
      metric: string;
      latestValue: number;
      mean: number;
      stdDev: number;
      zScore: number;
      madScore: number;
      severity: 'NORMAL' | 'WATCH' | 'ANOMALY';
      anomalyScore: number;
    }[];
  };
}

export interface WhatIfSimulationResponse {
  menuName: string;
  channel: 'DIRECT_WEB' | 'GOFOOD' | 'GRABFOOD' | 'SHOPEEFOOD';
  commissionRatePct: number;
  elasticityUsed: number;
  baseline: {
    netPriceRp: number;
    hppRp: number;
    unitCmRp: number;
    unitCmPct: number;
    dailyQty: number;
    dailyProfitRp: number;
  };
  simulated: {
    grossPriceRp: number;
    netPriceRp: number;
    hppRp: number;
    unitCmRp: number;
    unitCmPct: number;
    dailyQty: number;
    dailyProfitRp: number;
    deltaDailyProfitRp: number;
    breakevenPriceRp: number;
  };
  optimalPoint: {
    priceRp: number;
    priceDeltaPct: number;
    projectedDailyQty: number;
    unitCmRp: number;
    unitCmPct: number;
    projectedDailyProfitRp: number;
  };
  sensitivityCurve: {
    priceRp: number;
    priceDeltaPct: number;
    projectedDailyQty: number;
    unitCmRp: number;
    unitCmPct: number;
    projectedDailyProfitRp: number;
  }[];
}

export const api = {
  register: (payload: {
    full_name?: string;
    email: string;
    password: string;
    phone?: string;
    store_name: string;
    business_type: BusinessType;
    city?: string;
    include_starter_catalog: boolean;
  }) =>
    requestJson<AuthResponse>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    requestJson<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getMe: () => requestJson<{ user: UserDto | null; store: StoreDto | null }>('/api/auth/me'),

  updateStore: (payload: { name?: string; business_type?: BusinessType; city?: string | null }) =>
    requestJson<{ store: StoreDto }>('/api/store', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getCatalog: () => requestJson<CatalogResponse>('/api/catalog'),

  createIngredient: (payload: {
    name: string;
    unit: 'ml' | 'g' | 'pcs' | 'lbr';
    current_unit_cost_rp: number;
    default_shelf_life_days: number;
    is_critical?: boolean;
    initial_stock_qty?: number;
    initial_dte_days?: number;
  }) =>
    requestJson<{ ingredient: unknown }>('/api/catalog/ingredients', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateIngredient: (
    id: string,
    payload: { name?: string; current_unit_cost_rp?: number; default_shelf_life_days?: number }
  ) =>
    requestJson<{ ingredient: unknown }>(`/api/catalog/ingredients/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteIngredient: (id: string) =>
    requestJson<void>(`/api/catalog/ingredients/${id}`, { method: 'DELETE' }),

  createBatch: (payload: {
    ingredient_id: string;
    remaining_qty: number;
    expires_at: string;
  }) =>
    requestJson<{ batch: unknown }>('/api/catalog/batches', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logBatchWaste: (
    batchId: string,
    payload: { reason: WasteReasonCode; note?: string }
  ) =>
    requestJson<{ batch_id: string; waste_summary: WasteSummaryDto }>(
      `/api/catalog/batches/${batchId}/waste`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),

  createMenu: (payload: {
    name: string;
    category: MenuCategory;
    base_price_rp: number;
    other_cost_rp?: number;
    packaging_cost_rp?: number;
    recipes?: { ingredient_code: string; qty_per_serving: number }[];
  }) =>
    requestJson<{ menu: unknown }>('/api/catalog/menus', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteMenu: (id: string) =>
    requestJson<void>(`/api/catalog/menus/${id}`, { method: 'DELETE' }),

  importOrdersCsv: (
    csvText: string,
    options?: { preset?: PosCsvPreset; dryRun?: boolean }
  ) =>
    requestJson<ImportOrdersCsvResponse>('/api/catalog/orders/import-csv', {
      method: 'POST',
      body: JSON.stringify({
        csv_text: csvText,
        preset: options?.preset ?? 'AUTO',
        dry_run: options?.dryRun ?? false,
      }),
    }),

  getPosIntegrationPreview: () =>
    requestJson<PosIntegrationPreviewResponse>('/api/integrations/pos/preview'),

  syncPosOrders: (payload: {
    source_pos?: 'MOKA' | 'MAJOO' | 'QASIR' | 'OLSERA' | 'CUSTOM_POS';
    dry_run?: boolean;
    orders: {
      receipt_id: string;
      ordered_at: string;
      sales_channel?: 'DIRECT_WEB' | 'GOFOOD' | 'GRABFOOD' | 'SHOPEEFOOD';
      is_new_customer?: boolean;
      items: { menu_code: string; qty: number }[];
    }[];
  }) =>
    requestJson<PosSyncResponse>('/api/integrations/pos/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  fetchIngredientSheet: (sheetUrl: string) =>
    requestJson<{ source_url: string; items: ParsedIngredientImportDto[] }>(
      '/api/catalog/ingredients/fetch-sheet',
      {
        method: 'POST',
        body: JSON.stringify({ sheet_url: sheetUrl }),
      }
    ),

  batchImportIngredients: (items: ParsedIngredientImportDto[]) =>
    requestJson<{
      created_count: number;
      updated_count: number;
      total_processed: number;
    }>('/api/catalog/ingredients/import-batch', {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),

  getRndTrends: () =>
    requestJson<{ business_type: BusinessType; trends: MarketTrendDto[] }>('/api/rnd/trends'),

  ideateRnd: (payload: {
    goal_text: string;
    trend_id?: string;
    target_price_rp?: number;
    target_margin_pct?: number;
  }) =>
    requestJson<RndIdeationResponse>('/api/rnd/ideate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  applyRndProduct: (payload: {
    name: string;
    category: MenuCategory;
    base_price_rp: number;
    other_cost_rp: number;
    packaging_cost_rp: number;
    ingredients: {
      name: string;
      existing_code?: string;
      unit: 'ml' | 'g' | 'pcs' | 'lbr';
      unit_cost_rp: number;
      shelf_life_days: number;
      qty_per_serving: number;
      initial_stock_qty?: number;
    }[];
  }) =>
    requestJson<{ menu: { code: string; name: string }; created_ingredients: string[] }>(
      '/api/rnd/apply',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  getOverview: () => requestJson<OverviewResponse>('/api/dashboard/overview'),

  createAgentRun: (payload: {
    trigger_type: 'FREE_TEXT' | 'WATCHDOG' | 'FULL_STORE_AUDIT';
    trigger_text: string;
    excluded_menu_codes?: string[];
  }) =>
    requestJson<{
      run_id: string;
      mode: AgentMode;
      status: AgentRunStatus;
      poll_after_ms: number;
    }>('/api/agent/runs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listAgentRuns: () =>
    requestJson<{
      runs: AgentRunListItemDto[];
      latest_run_detail?: AgentRunDetailResponse | null;
    }>('/api/agent/runs'),

  getAgentRun: (runId: string) =>
    requestJson<AgentRunDetailResponse>(`/api/agent/runs/${encodeURIComponent(runId)}`),

  /** Watchdog memeriksa toko; bila ada masalah, agen menyusun saran yang menunggu keputusan. */
  runAgentSweep: () =>
    requestJson<AgentSweepResultDto>('/api/agent/sweep', { method: 'POST', body: '{}' }),

  getTelegramStatus: () => requestJson<TelegramStatusDto>('/api/notifications/telegram'),

  createTelegramLink: () =>
    requestJson<{ deep_link: string; expires_at: string }>('/api/notifications/telegram/link', {
      method: 'POST',
      body: '{}',
    }),

  sendTelegramTest: () =>
    requestJson<{ sent: boolean }>('/api/notifications/telegram/test', { method: 'POST', body: '{}' }),

  unlinkTelegram: () =>
    requestJson<{ linked: boolean }>('/api/notifications/telegram', { method: 'DELETE' }),

  submitDecision: (
    runId: string,
    payload: {
      decision: 'APPROVE' | 'MODIFY_APPROVE' | 'REJECT';
      physical_stock_confirmed?: number;
      modified_max_quota?: number;
      rejection_reason?: string;
      trigger_replan?: boolean;
      excluded_menu_codes?: string[];
      webhook_url?: string;
    }
  ) =>
    requestJson<{
      approval_id: string;
      status: ApprovalStatus;
      proposed_max_quota: number | null;
      modified_max_quota: number | null;
      rejection_reason: string | null;
      replan_run_id: string | null;
      webhook_dispatch: {
        attempted: boolean;
        sent: boolean;
        status_code: number | null;
        target_host: string | null;
        error: string | null;
      } | null;
    }>(`/api/agent/runs/${encodeURIComponent(runId)}/decision`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listEvaluations: () =>
    requestJson<{ evaluations: EvaluationListItemDto[] }>('/api/evaluations'),

  getEvaluation: (approvalId: string) =>
    requestJson<EvaluationDetailResponse>(`/api/evaluations/${encodeURIComponent(approvalId)}`),

  downloadExecutivePdf: async (approvalId?: string): Promise<{ blob: Blob; filename: string }> => {
    const token = getStoredToken();
    const qs = approvalId ? `?approvalId=${encodeURIComponent(approvalId)}` : '';
    const res = await fetch(`${API_BASE_URL}/api/evaluations/export/pdf${qs}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
    if (!res.ok) {
      throw new ApiError(res.status, 'PDF_EXPORT_FAILED', 'Gagal mengunduh laporan PDF.');
    }
    const disposition = res.headers.get('Content-Disposition') ?? '';
    const match = disposition.match(/filename="([^"]+)"/i);
    const filename = match?.[1] ?? 'Laporan-Eksekutif-NALARIS.pdf';
    return { blob: await res.blob(), filename };
  },

  getPublicStorefront: (slug: string) =>
    requestJson<PublicStorefrontConfigResponse>(`/api/toko/${encodeURIComponent(slug)}/config`),

  getLiveOperations: () => requestJson<LiveOperationsResponse>('/api/operations/live'),

  toggleOperationRule: (
    kind: 'promo' | 'upsell',
    id: string,
    status: 'ACTIVE' | 'PAUSED'
  ) =>
    requestJson<{ rule: unknown }>(`/api/operations/rules/${kind}/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  runWhatIfSimulation: (payload: {
    menu_code: string;
    cost_shock_pct: number;
    price_change_pct: number;
    channel: 'DIRECT_WEB' | 'GOFOOD' | 'GRABFOOD' | 'SHOPEEFOOD';
    voucher_rp?: number;
  }) =>
    requestJson<WhatIfSimulationResponse>('/api/analytics/what-if', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  checkoutPublicStorefront: (
    slug: string,
    payload: {
      items: { menu_code: string; qty: number }[];
      accepted_upsell_rule_id?: string;
    }
  ) =>
    requestJson<CheckoutResponse>(`/api/toko/${encodeURIComponent(slug)}/checkout`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
