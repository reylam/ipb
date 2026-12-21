import type {
  AgentMode,
  AgentRunStatus,
  AgentTraceStep,
  ApprovalStatus,
  BatchStatus,
  MenuCategory,
  PresetMode,
  ProductionMode,
  PromoRuleType,
  ProjectionResult,
  RejectedCandidate,
  RuleStatus,
  SalesChannel,
} from '@app/shared';

export interface IngredientRecord {
  id: string;
  code: string;
  name: string;
  unit: string;
  currentUnitCostRp: number;
  defaultShelfLifeDay: number;
  isCritical: boolean;
}

export interface BatchRecord {
  id: string;
  ingredientId: string;
  ingredientCode: string;
  batchCode: string;
  remainingQty: number;
  expiresAt: Date;
  status: BatchStatus;
  verifiedAt: Date | null;
}

export interface MenuRecord {
  id: string;
  code: string;
  name: string;
  category: MenuCategory;
  basePriceRp: number;
  otherCostRp: number;
  packagingCostRp: number;
  packagingIncludedInHpp: boolean;
  productionMode: ProductionMode;
  prepTimeMinutes: number;
  isActive: boolean;
  recipes: {
    ingredientId: string;
    ingredientCode: string;
    qtyPerServing: number;
  }[];
}

export interface OrderRecord {
  id: string;
  receiptId: string;
  salesChannel: SalesChannel;
  channelCommissionRate: number;
  isNewCustomer: boolean;
  totalNetRp: number;
  totalDiscountRp: number;
  orderedAt: Date;
  items: {
    menuId: string;
    menuCode: string;
    qty: number;
    unitPriceRp: number;
    unitDiscountRp: number;
    unitHppSnapshotRp: number;
  }[];
}

export interface PromoRuleRecord {
  id: string;
  approvalId: string | null;
  ruleType: PromoRuleType;
  targetMenuId: string | null;
  targetMenuCode: string | null;
  title: string;
  discountAmountRp: number;
  activeStartHour: number;
  activeEndHour: number;
  status: RuleStatus;
  createdAt: Date;
}

export interface UpsellRuleRecord {
  id: string;
  approvalId: string | null;
  anchorMenuId: string;
  anchorMenuCode: string;
  upsellMenuId: string;
  upsellMenuCode: string;
  upsellMenuName: string;
  title: string;
  promoPriceRp: number;
  maxQuota: number;
  usedQuota: number;
  activeStartHour: number;
  activeEndHour: number;
  status: RuleStatus;
  createdAt: Date;
}

export interface AgentRunRecord {
  id: string;
  parentRunId: string | null;
  mode: AgentMode;
  triggerType: string;
  triggerText: string;
  status: AgentRunStatus;
  usedFallback: boolean;
  toolOutputTokens: number;
  llmInputTokens: number;
  llmOutputTokens: number;
  summaryText: string | null;
  startedAt: Date;
  finishedAt: Date | null;
  toolLogs: AgentTraceStep[];
}

export interface StagedProposedPayload {
  headline: string;
  businessSummary: string;
  promoAction?: {
    ruleType: PromoRuleType;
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
}

export interface ApprovalRecord {
  id: string;
  runId: string;
  status: ApprovalStatus;
  proposedPayload: StagedProposedPayload;
  rejectedCandidates: RejectedCandidate[];
  projection: ProjectionResult;
  targetIngredientId: string | null;
  targetIngredientCode: string | null;
  physicalStockConfirmed: number | null;
  proposedMaxQuota: number | null;
  modifiedMaxQuota: number | null;
  rejectionReason: string | null;
  evaluationSnapshot: Record<string, unknown> | null;
  decidedAt: Date | null;
}

export interface AtomicCheckoutInput {
  simHour: number;
  salesChannel: SalesChannel;
  isNewCustomer: boolean;
  items: { menuCode: string; qty: number }[];
  acceptedUpsellRuleId?: string;
}

export interface AtomicCheckoutOutput {
  receiptId: string;
  totalNetRp: number;
  totalDiscountRp: number;
  upsellRemainingQuota: number | null;
  deductedIngredients: { ingredientCode: string; deductedQty: number }[];
}

export interface StoreRepository {
  readonly kind: 'in_memory' | 'prisma';
  ping(): Promise<boolean>;
  getActivePreset(): Promise<PresetMode>;
  loadPreset(
    mode: PresetMode,
    options?: { clearFeedbackMemory?: boolean }
  ): Promise<{ preset: PresetMode; activeMilkCostRp: number; activeMilkStockMl: number }>;
  getIngredients(): Promise<IngredientRecord[]>;
  getBatches(ingredientCode?: string): Promise<BatchRecord[]>;
  getMenus(): Promise<MenuRecord[]>;
  getOrders(): Promise<OrderRecord[]>;
  getPromoRules(statuses?: RuleStatus[]): Promise<PromoRuleRecord[]>;
  getUpsellRules(statuses?: RuleStatus[]): Promise<UpsellRuleRecord[]>;
  getRecentRejectionReasons(limit?: number): Promise<string[]>;
  createAgentRun(input: {
    parentRunId?: string | null;
    mode: AgentMode;
    triggerType: string;
    triggerText: string;
  }): Promise<AgentRunRecord>;
  appendToolLog(
    runId: string,
    step: Omit<AgentTraceStep, 'stepOrder'> & {
      rawInput: Record<string, unknown>;
    }
  ): Promise<AgentTraceStep>;
  updateAgentRun(
    runId: string,
    patch: Partial<{
      mode: AgentMode;
      status: AgentRunStatus;
      usedFallback: boolean;
      toolOutputTokens: number;
      llmInputTokens: number;
      llmOutputTokens: number;
      summaryText: string | null;
      finishedAt: Date;
    }>
  ): Promise<AgentRunRecord>;
  getAgentRun(runId: string): Promise<AgentRunRecord | null>;
  getLatestAgentRun(): Promise<AgentRunRecord | null>;
  createStagedApproval(input: {
    runId: string;
    proposedPayload: StagedProposedPayload;
    rejectedCandidates: RejectedCandidate[];
    projection: ProjectionResult;
    targetIngredientCode?: string | null;
    proposedMaxQuota?: number | null;
  }): Promise<ApprovalRecord>;
  getApprovalByRunId(runId: string): Promise<ApprovalRecord | null>;
  getApprovalById(approvalId: string): Promise<ApprovalRecord | null>;
  saveEvaluationSnapshot(
    approvalId: string,
    snapshot: Record<string, unknown>
  ): Promise<void>;
  applyHitlDecision(input: {
    runId: string;
    decision: 'APPROVE' | 'MODIFY_APPROVE' | 'REJECT';
    physicalStockConfirmed?: number;
    modifiedMaxQuota?: number;
    rejectionReason?: string;
  }): Promise<ApprovalRecord>;
  executeAtomicCheckout(
    input: AtomicCheckoutInput
  ): Promise<AtomicCheckoutOutput>;
}

export class StoreConflictError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'StoreConflictError';
  }
}

export class StoreNotFoundError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'StoreNotFoundError';
  }
}
