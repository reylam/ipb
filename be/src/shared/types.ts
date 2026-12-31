export type BusinessType =
  | 'COFFEE_SHOP'
  | 'BAKERY_PASTRY'
  | 'FAST_CASUAL'
  | 'BEVERAGE_BAR'
  | 'CUSTOM';

export type MenuCategory = 'MAIN_DRINK' | 'FOOD_SNACK' | 'DESSERT' | 'ADD_ON';

export type ProductionMode =
  | 'MADE_TO_ORDER'
  | 'SMALL_BATCH_ON_DEMAND'
  | 'PRE_BATCHED';

export type BatchStatus = 'AVAILABLE' | 'EXPIRED_BLOCKED' | 'DEPLETED';

export type WasteReasonCode =
  | 'OVER_ORDERING'
  | 'LOW_TRAFFIC'
  | 'STORAGE_ISSUE'
  | 'SUPPLIER_DEFECT'
  | 'OVER_PREP';

export type SalesChannel = 'DIRECT_WEB' | 'GOFOOD' | 'GRABFOOD' | 'SHOPEEFOOD';

export type PromoRuleType =
  | 'VOUCHER_FLAT'
  | 'OFFPEAK_DISCOUNT'
  | 'PERCENT_DISCOUNT';

export type RuleStatus =
  | 'DRAFT_STAGED'
  | 'ACTIVE'
  | 'PAUSED'
  | 'EXHAUSTED'
  | 'REJECTED';

export type AgentMode =
  | 'MODE_1_COST_SPIKE'
  | 'MODE_2_OVERSTOCK'
  | 'MODE_3_READONLY_QUERY';

export type AgentRunStatus =
  | 'RUNNING'
  | 'PENDING_APPROVAL'
  | 'COMPLETED_APPROVED'
  | 'COMPLETED_REJECTED'
  | 'COMPLETED_READONLY'
  | 'FAILED';

export type ApprovalStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'MODIFIED_APPROVED'
  | 'REJECTED';

export type MenuQuadrant = 'STAR' | 'PLOWHORSE' | 'PUZZLE' | 'DOG';

export type PresetMode =
  | 'mode_1_cost_spike'
  | 'mode_2_overstock'
  | 'baseline_reset';

export type HitlDecision = 'APPROVE' | 'MODIFY_APPROVE' | 'REJECT';

export type AnomalyCode =
  | 'OVERSTOCK_DOI_GT_DTE'
  | 'COST_SPIKE_TRAFFIC_DRIVER'
  | 'EXPIRED_BATCH_BLOCKED';

export type RejectionReasonCode =
  | 'SAME_CATEGORY_MAIN_DRINK'
  | 'HIGH_BASELINE_ATTACH_RATE'
  | 'USES_SPIKED_INGREDIENT'
  | 'BELOW_NORMAL_FLOOR'
  | 'BELOW_EMERGENCY_FLOOR'
  | 'EXCLUDED_BY_OWNER'
  | 'EXPIRED_BLOCKED';

export interface RecipeItem {
  ingredientCode: string;
  qtyPerServing: number;
}

export interface IngredientBatchSnapshot {
  id: string;
  batchCode: string;
  remainingQty: number;
  expiresAt: Date;
  status: BatchStatus;
}

export interface FefoDeductionStep {
  batchId: string;
  batchCode: string;
  deductedQty: number;
  newRemainingQty: number;
  newStatus: BatchStatus;
}

export interface FefoDeductionResult {
  steps: FefoDeductionStep[];
  totalDeducted: number;
  shortfall: number;
}

export interface MenuEconomicsInput {
  basePriceRp: number;
  activeVoucherRp?: number;
  channel?: SalesChannel;
  commissionRateOverride?: number;
  recipes: RecipeItem[];
  ingredientUnitCosts: Record<string, number>;
  otherCostRp: number;
  packagingCostRp: number;
  packagingIncludedInHpp: boolean;
}

export interface MenuEconomicsOutput {
  ingredientCostRp: number;
  hppRp: number;
  commissionRp: number;
  netPriceRp: number;
  cmRp: number;
  cmPct: number;
}

export interface MenuRoleStatInput {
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
}

export interface MenuRoleClassified extends MenuRoleStatInput {
  mixPct: number;
  orderPenetrationRate: number;
  newCustBasketShare: number;
  coPurchaseRate: number;
  quadrant: MenuQuadrant;
  isTrafficDriver: boolean;
}

export interface PricingFloorResult {
  allowed: boolean;
  mode: 'NORMAL_DTE_GT_2' | 'EMERGENCY_DTE_LE_2' | 'EXPIRED_BLOCKED';
  floorRp: number;
  reason?: RejectionReasonCode;
}

export interface ScenarioRow {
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
}

export interface IngredientProtectionSummary {
  ingredientCode: string;
  ingredientName: string;
  unit: string;
  totalUsableQty: number;
  reservedForPriorityMenusQty: number;
  safeClearanceSurplusQty: number;
  protectedMenuNames: string[];
}

export type ChannelMarginStatus = 'SAFE' | 'CLEARANCE_ONLY' | 'LOSS_RISK';

export type InventoryVarianceStatus = 'ACCURATE' | 'WATCH' | 'LEAKAGE_ALERT';

export interface InventoryVarianceResult {
  theoreticalStockQty: number;
  physicalStockQty: number;
  varianceQty: number;
  variancePct: number;
  accuracyRatePct: number;
  status: InventoryVarianceStatus;
}

export interface FoodSafetyCutoffResult {
  allowed: boolean;
  safeCutoffAt: Date;
  remainingSafeMinutes: number;
  reason: 'SAFE' | 'PAST_CUTOFF' | 'EXPIRED';
}

export interface ConversionCalibrationResult {
  priorRatePct: number;
  calibratedRatePct: number;
  sampleCount: number;
  avgActualRatePct: number | null;
  forecastErrorMapePct: number | null;
}

export interface OutcomeCalibrationMetadata {
  applied: boolean;
  sampleEvaluations: number;
  sampleAnchorOrders: number;
  priorModeratePct: number;
  calibratedModeratePct: number;
  weightUsed: number;
  note: string;
}

export interface ChannelPromoSafetyItem {
  channel: SalesChannel;
  commissionRatePct: number;
  netPriceRp: number;
  netMarginFullHppRp: number;
  netMarginIncrementalRp: number;
  status: ChannelMarginStatus;
}

export interface Mode2ProjectionResult {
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
  productionMode: ProductionMode;
  scenarios: ScenarioRow[];
  stockProtection?: IngredientProtectionSummary;
  channelSafety?: ChannelPromoSafetyItem[];
  calibration?: OutcomeCalibrationMetadata;
}

export interface Mode1ScenarioRow {
  key: 'CONSERVATIVE' | 'MODERATE' | 'OPTIMISTIC';
  label: string;
  conversionRatePct: number;
  horizonDays: number;
  projectedNetProfitRp: number;
  deltaVsBeforeRp: number;
  deltaVsBeforePct: number;
}

export interface Mode1ProjectionResult {
  mode: 'MODE_1_COST_SPIKE';
  horizonDays: number;
  isConversionAssumption: true;
  isTrafficDriver: boolean;
  recommendedAction: string;
  beforeDailyCmRp: number;
  beforeHorizonProfitRp: number;
  anchorQtyPerDay: number;
  offpeakAnchorQtyPerDay: number;
  scenarios: Mode1ScenarioRow[];
}

export type ProjectionResult = Mode1ProjectionResult | Mode2ProjectionResult;

export interface RejectedCandidate {
  code: string;
  name: string;
  category: MenuCategory;
  reason: RejectionReasonCode;
  explanation: string;
}

export interface ApprovedUpsellCandidate {
  code: string;
  name: string;
  category: MenuCategory;
  attachRatePct: number;
  fullHppRp: number;
  incrementalNewCostRp: number;
  promoPriceRp: number;
  pricingFloorMode: 'NORMAL_DTE_GT_2' | 'EMERGENCY_DTE_LE_2';
  maxQuota: number;
  recommendedWindow: string;
  activeStartHour: number;
  activeEndHour: number;
  windowExpanded: boolean;
  productionMode: ProductionMode;
}

export interface AgentTraceStep {
  stepOrder: number;
  toolName: string;
  traceTitle: string;
  traceFacts: string[];
  traceRationale: string;
  outputTokens: number;
  durationMs: number;
  compactOutput: Record<string, unknown>;
}

export interface AnomalyItem {
  code: AnomalyCode;
  severity: 'CRITICAL' | 'WARNING';
  title: string;
  summary: string;
  suggestedMode: AgentMode;
  suggestedTriggerText: string;
  presetMode?: PresetMode;
  metrics: Record<string, number | string>;
}

export interface EvaluationMetricComparison {
  label: string;
  /** Target/pembanding (proyeksi agen atau rata-rata 7 hari sebelum keputusan). */
  projected: string;
  /** Realisasi dari transaksi nyata pada jendela evaluasi. */
  actual: string;
  status: 'ON_TRACK' | 'ABOVE_TARGET' | 'WATCH' | 'NO_DATA';
}

/** Evaluasi pasca-keputusan dari transaksi nyata (bukan simulasi). Nilai null = data belum cukup. */
export interface EvaluationReport {
  approvalId: string;
  isSimulation: false;
  bannerLabel: string;
  mode: AgentMode;
  horizonLabel: string;
  isFinal: boolean;
  windowStart: string;
  windowEnd: string;
  ordersInWindow: number;
  revenueInWindowRp: number;
  upsellConversionProjectedPct: number;
  upsellConversionActualPct: number | null;
  upsellTakenCount: number;
  wasteSavedLiters: number;
  wasteSavedRp: number;
  blendedMarginPct: number | null;
  baselineMarginPct: number | null;
  regularSalesChangePct: number | null;
  antiCannibalizationStatus: 'AMAN' | 'WASPADA' | 'BELUM_CUKUP_DATA';
  antiCannibalizationNote: string;
  metrics: EvaluationMetricComparison[];
}
