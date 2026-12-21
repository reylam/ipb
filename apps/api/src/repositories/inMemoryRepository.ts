import {
  computeFefoDeductionPlan,
  computeMenuHppRp,
  SALES_CHANNEL_COMMISSIONS,
  type AgentMode,
  type AgentRunStatus,
  type AgentTraceStep,
  type BatchStatus,
  type PresetMode,
  type ProjectionResult,
  type RejectedCandidate,
  type RuleStatus,
} from '@app/shared';
import { generateGoldenDataset } from '../data/goldenDataset.js';
import {
  StoreConflictError,
  StoreNotFoundError,
  type AgentRunRecord,
  type ApprovalRecord,
  type AtomicCheckoutInput,
  type AtomicCheckoutOutput,
  type BatchRecord,
  type IngredientRecord,
  type MenuRecord,
  type OrderRecord,
  type PromoRuleRecord,
  type StagedProposedPayload,
  type StoreRepository,
  type UpsellRuleRecord,
} from './types.js';

let seq = 1;
function nextId(prefix: string): string {
  seq += 1;
  return `${prefix}_${String(seq).padStart(5, '0')}`;
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * Fully deterministic in-memory implementation of the 12-table store.
 * Used for automated unit/integration tests and local development without PostgreSQL.
 */
export class InMemoryStoreRepository implements StoreRepository {
  readonly kind = 'in_memory' as const;
  private activePreset: PresetMode = 'baseline_reset';
  private ingredients: IngredientRecord[] = [];
  private batches: BatchRecord[] = [];
  private menus: MenuRecord[] = [];
  private orders: OrderRecord[] = [];
  private promoRules: PromoRuleRecord[] = [];
  private upsellRules: UpsellRuleRecord[] = [];
  private agentRuns = new Map<string, AgentRunRecord>();
  private approvals = new Map<string, ApprovalRecord>();
  private approvalsByRun = new Map<string, string>();
  private receiptCounter = 1;
  private readonly referenceNow: Date;

  constructor(referenceNow: Date = new Date()) {
    this.referenceNow = referenceNow;
    this.resetToGoldenDataset();
  }

  private resetToGoldenDataset(): void {
    const ds = generateGoldenDataset(this.referenceNow);
    this.ingredients = ds.ingredients.map((i) => ({ ...i }));
    this.batches = ds.batches.map((b) => ({ ...b, verifiedAt: null }));
    this.menus = ds.menus.map((m) => ({
      ...m,
      recipes: ds.recipes
        .filter((r) => r.menuCode === m.code)
        .map((r) => ({
          ingredientId: r.ingredientId,
          ingredientCode: r.ingredientCode,
          qtyPerServing: r.qtyPerServing,
        })),
    }));
    this.orders = ds.orders.map((o) => ({
      ...o,
      items: o.items.map((it) => ({
        menuId: it.menuId,
        menuCode: it.menuCode,
        qty: it.qty,
        unitPriceRp: it.unitPriceRp,
        unitDiscountRp: it.unitDiscountRp,
        unitHppSnapshotRp: it.unitHppSnapshotRp,
      })),
    }));
    this.promoRules = [];
    this.upsellRules = [];
    this.activePreset = 'baseline_reset';
  }

  async ping(): Promise<boolean> {
    return true;
  }

  async getActivePreset(): Promise<PresetMode> {
    return this.activePreset;
  }

  async loadPreset(
    mode: PresetMode,
    options?: { clearFeedbackMemory?: boolean }
  ): Promise<{ preset: PresetMode; activeMilkCostRp: number; activeMilkStockMl: number }> {
    const clearFeedback = options?.clearFeedbackMemory ?? false;
    this.resetToGoldenDataset();
    if (clearFeedback) {
      this.agentRuns.clear();
      this.approvals.clear();
      this.approvalsByRun.clear();
    }

    const milk = this.ingredients.find((i) => i.code === 'ING-01')!;
    const milkBatchA = this.batches.find((b) => b.batchCode === 'MILK-A-101')!;
    const m01 = this.menus.find((m) => m.code === 'M01')!;

    if (mode === 'mode_1_cost_spike') {
      // Milk spikes Rp20 -> Rp24/ml (Rp24.000/L) + active Rp4.800 voucher on Es Kopi Susu Aren
      milk.currentUnitCostRp = 24;
      milkBatchA.remainingQty = 16000;
      milkBatchA.expiresAt = addDays(this.referenceNow, 3);
      milkBatchA.status = 'AVAILABLE';
      this.promoRules.push({
        id: nextId('prm'),
        approvalId: null,
        ruleType: 'VOUCHER_FLAT',
        targetMenuId: m01.id,
        targetMenuCode: m01.code,
        title: 'Voucher All-Day Es Kopi Susu Aren',
        discountAmountRp: 4800,
        activeStartHour: 0,
        activeEndHour: 24,
        status: 'ACTIVE',
        createdAt: new Date(),
      });
      this.activePreset = 'mode_1_cost_spike';
    } else if (mode === 'mode_2_overstock') {
      // Dynamic preset per requirements.md v1.3: usable milk stock = actual daily milk usage + 6,000 ml (6.0 L)
      let dailyMilkMl = 0;
      const milkMenus = new Map<string, number>();
      for (const m of this.menus) {
        const rec = m.recipes.find((r) => r.ingredientCode === 'ING-01');
        if (rec) milkMenus.set(m.code, rec.qtyPerServing);
      }
      for (const o of this.orders) {
        for (const it of o.items) {
          const ml = milkMenus.get(it.menuCode);
          if (ml) dailyMilkMl += it.qty * ml;
        }
      }
      const avgDailyMilkMl = Math.round(dailyMilkMl / 60);
      milk.currentUnitCostRp = 20;
      milkBatchA.remainingQty = avgDailyMilkMl + 6000;
      milkBatchA.expiresAt = addDays(this.referenceNow, 1);
      milkBatchA.status = 'AVAILABLE';
      this.activePreset = 'mode_2_overstock';
    } else {
      milk.currentUnitCostRp = 20;
      milkBatchA.remainingQty = 16000;
      milkBatchA.expiresAt = addDays(this.referenceNow, 2);
      milkBatchA.status = 'AVAILABLE';
      this.activePreset = 'baseline_reset';
    }

    return {
      preset: this.activePreset,
      activeMilkCostRp: milk.currentUnitCostRp * 1000,
      activeMilkStockMl: milkBatchA.remainingQty,
    };
  }

  async getIngredients(): Promise<IngredientRecord[]> {
    return this.ingredients.map((i) => ({ ...i }));
  }

  async getBatches(ingredientCode?: string): Promise<BatchRecord[]> {
    const filtered = ingredientCode
      ? this.batches.filter((b) => b.ingredientCode === ingredientCode)
      : this.batches;
    return filtered.map((b) => ({ ...b }));
  }

  async getMenus(): Promise<MenuRecord[]> {
    return this.menus.map((m) => ({
      ...m,
      recipes: m.recipes.map((r) => ({ ...r })),
    }));
  }

  async getOrders(): Promise<OrderRecord[]> {
    return this.orders;
  }

  async getPromoRules(statuses?: RuleStatus[]): Promise<PromoRuleRecord[]> {
    const list = statuses
      ? this.promoRules.filter((r) => statuses.includes(r.status))
      : this.promoRules;
    return list.map((r) => ({ ...r }));
  }

  async getUpsellRules(statuses?: RuleStatus[]): Promise<UpsellRuleRecord[]> {
    const list = statuses
      ? this.upsellRules.filter((r) => statuses.includes(r.status))
      : this.upsellRules;
    return list.map((r) => ({ ...r }));
  }

  async getRecentRejectionReasons(limit = 5): Promise<string[]> {
    return Array.from(this.approvals.values())
      .filter((a) => a.status === 'REJECTED' && a.rejectionReason)
      .sort(
        (a, b) =>
          (b.decidedAt?.getTime() ?? 0) - (a.decidedAt?.getTime() ?? 0)
      )
      .slice(0, limit)
      .map((a) => a.rejectionReason as string);
  }

  async createAgentRun(input: {
    parentRunId?: string | null;
    mode: AgentMode;
    triggerType: string;
    triggerText: string;
  }): Promise<AgentRunRecord> {
    const run: AgentRunRecord = {
      id: nextId('run'),
      parentRunId: input.parentRunId ?? null,
      mode: input.mode,
      triggerType: input.triggerType,
      triggerText: input.triggerText,
      status: 'RUNNING',
      usedFallback: false,
      toolOutputTokens: 0,
      llmInputTokens: 0,
      llmOutputTokens: 0,
      summaryText: null,
      startedAt: new Date(),
      finishedAt: null,
      toolLogs: [],
    };
    this.agentRuns.set(run.id, run);
    return { ...run, toolLogs: [] };
  }

  async appendToolLog(
    runId: string,
    step: Omit<AgentTraceStep, 'stepOrder'> & { rawInput: Record<string, unknown> }
  ): Promise<AgentTraceStep> {
    const run = this.agentRuns.get(runId);
    if (!run) throw new StoreNotFoundError('RUN_NOT_FOUND', `Run ${runId} tidak ditemukan.`);
    const record: AgentTraceStep = {
      stepOrder: run.toolLogs.length + 1,
      toolName: step.toolName,
      traceTitle: step.traceTitle,
      traceFacts: step.traceFacts,
      traceRationale: step.traceRationale,
      outputTokens: step.outputTokens,
      durationMs: step.durationMs,
      compactOutput: step.compactOutput,
    };
    run.toolLogs.push(record);
    run.toolOutputTokens += step.outputTokens;
    return record;
  }

  async updateAgentRun(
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
  ): Promise<AgentRunRecord> {
    const run = this.agentRuns.get(runId);
    if (!run) throw new StoreNotFoundError('RUN_NOT_FOUND', `Run ${runId} tidak ditemukan.`);
    Object.assign(run, patch);
    return { ...run, toolLogs: [...run.toolLogs] };
  }

  async getAgentRun(runId: string): Promise<AgentRunRecord | null> {
    const run = this.agentRuns.get(runId);
    return run ? { ...run, toolLogs: [...run.toolLogs] } : null;
  }

  async getLatestAgentRun(): Promise<AgentRunRecord | null> {
    const all = Array.from(this.agentRuns.values()).sort(
      (a, b) => b.startedAt.getTime() - a.startedAt.getTime()
    );
    const first = all[0];
    return first ? { ...first, toolLogs: [...first.toolLogs] } : null;
  }

  async createStagedApproval(input: {
    runId: string;
    proposedPayload: StagedProposedPayload;
    rejectedCandidates: RejectedCandidate[];
    projection: ProjectionResult;
    targetIngredientCode?: string | null;
    proposedMaxQuota?: number | null;
  }): Promise<ApprovalRecord> {
    const targetIng = input.targetIngredientCode
      ? this.ingredients.find((i) => i.code === input.targetIngredientCode) ?? null
      : null;

    const approval: ApprovalRecord = {
      id: nextId('apr'),
      runId: input.runId,
      status: 'PENDING_APPROVAL',
      proposedPayload: input.proposedPayload,
      rejectedCandidates: input.rejectedCandidates,
      projection: input.projection,
      targetIngredientId: targetIng?.id ?? null,
      targetIngredientCode: targetIng?.code ?? null,
      physicalStockConfirmed: null,
      proposedMaxQuota: input.proposedMaxQuota ?? null,
      modifiedMaxQuota: null,
      rejectionReason: null,
      evaluationSnapshot: null,
      decidedAt: null,
    };

    // Stage promo & upsell rules in DRAFT_STAGED (NEVER ACTIVE before HITL approval)
    if (input.proposedPayload.promoAction) {
      const p = input.proposedPayload.promoAction;
      const targetMenu = this.menus.find((m) => m.code === p.targetMenuCode) ?? null;
      this.promoRules.push({
        id: nextId('prm'),
        approvalId: approval.id,
        ruleType: p.ruleType,
        targetMenuId: targetMenu?.id ?? null,
        targetMenuCode: targetMenu?.code ?? null,
        title: p.title,
        discountAmountRp: p.discountAmountRp,
        activeStartHour: p.activeStartHour,
        activeEndHour: p.activeEndHour,
        status: 'DRAFT_STAGED',
        createdAt: new Date(),
      });
    }

    for (const u of input.proposedPayload.upsellActions) {
      const anchor = this.menus.find((m) => m.code === u.anchorMenuCode);
      const upsell = this.menus.find((m) => m.code === u.upsellMenuCode);
      if (!anchor || !upsell) continue;
      this.upsellRules.push({
        id: nextId('ups'),
        approvalId: approval.id,
        anchorMenuId: anchor.id,
        anchorMenuCode: anchor.code,
        upsellMenuId: upsell.id,
        upsellMenuCode: upsell.code,
        upsellMenuName: upsell.name,
        title: u.title,
        promoPriceRp: u.promoPriceRp,
        maxQuota: u.maxQuota,
        usedQuota: 0,
        activeStartHour: u.activeStartHour,
        activeEndHour: u.activeEndHour,
        status: 'DRAFT_STAGED',
        createdAt: new Date(),
      });
    }

    this.approvals.set(approval.id, approval);
    this.approvalsByRun.set(input.runId, approval.id);
    return { ...approval };
  }

  async getApprovalByRunId(runId: string): Promise<ApprovalRecord | null> {
    const id = this.approvalsByRun.get(runId);
    if (!id) return null;
    const apr = this.approvals.get(id);
    return apr ? { ...apr } : null;
  }

  async getApprovalById(approvalId: string): Promise<ApprovalRecord | null> {
    const apr = this.approvals.get(approvalId);
    return apr ? { ...apr } : null;
  }

  async saveEvaluationSnapshot(
    approvalId: string,
    snapshot: Record<string, unknown>
  ): Promise<void> {
    const apr = this.approvals.get(approvalId);
    if (apr) apr.evaluationSnapshot = snapshot;
  }

  async applyHitlDecision(input: {
    runId: string;
    decision: 'APPROVE' | 'MODIFY_APPROVE' | 'REJECT';
    physicalStockConfirmed?: number;
    modifiedMaxQuota?: number;
    rejectionReason?: string;
  }): Promise<ApprovalRecord> {
    const run = this.agentRuns.get(input.runId);
    if (!run) {
      throw new StoreNotFoundError('RUN_NOT_FOUND', `Run ${input.runId} tidak ditemukan.`);
    }
    const apr = await this.getApprovalByRunId(input.runId);
    if (!apr) {
      throw new StoreNotFoundError(
        'APPROVAL_NOT_FOUND',
        `Approval request untuk run ${input.runId} tidak ditemukan.`
      );
    }
    const stored = this.approvals.get(apr.id)!;
    if (stored.status !== 'PENDING_APPROVAL') {
      throw new StoreConflictError(
        'ALREADY_DECIDED',
        'Rekomendasi ini sudah diputuskan sebelumnya.'
      );
    }

    if (input.decision === 'REJECT') {
      stored.status = 'REJECTED';
      stored.rejectionReason = input.rejectionReason ?? 'Ditolak oleh pemilik.';
      stored.decidedAt = new Date();
      run.status = 'COMPLETED_REJECTED';

      // Only mark THIS approval's DRAFT_STAGED rules as REJECTED; active rules stay untouched.
      for (const p of this.promoRules) {
        if (p.approvalId === stored.id && p.status === 'DRAFT_STAGED') {
          p.status = 'REJECTED';
        }
      }
      for (const u of this.upsellRules) {
        if (u.approvalId === stored.id && u.status === 'DRAFT_STAGED') {
          u.status = 'REJECTED';
        }
      }
      return { ...stored };
    }

    // Physical stock safety check for Mode 2 overstock clearance
    if (
      run.mode === 'MODE_2_OVERSTOCK' &&
      input.physicalStockConfirmed !== undefined
    ) {
      let dailyMilkMl = 0;
      const milkMenus = new Map<string, number>();
      for (const m of this.menus) {
        const rec = m.recipes.find((r) => r.ingredientCode === 'ING-01');
        if (rec) milkMenus.set(m.code, rec.qtyPerServing);
      }
      for (const o of this.orders) {
        for (const it of o.items) {
          const ml = milkMenus.get(it.menuCode);
          if (ml) dailyMilkMl += it.qty * ml;
        }
      }
      const targetDailyLiters = dailyMilkMl / 60 / 1000;
      if (
        input.physicalStockConfirmed <= 0 ||
        input.physicalStockConfirmed <= targetDailyLiters
      ) {
        throw new StoreConflictError(
          'INSUFFICIENT_PHYSICAL_STOCK',
          'Stok fisik yang dikonfirmasi tidak mencukupi untuk promo overstock (DOI <= DTE). Batalkan atau jalankan ulang agen dengan stok aktual.'
        );
      }
    }

    // If Mode 1 approves an OFFPEAK_DISCOUNT on a menu, pause its previous all-day voucher
    const stagedPromos = this.promoRules.filter(
      (p) => p.approvalId === stored.id && p.status === 'DRAFT_STAGED'
    );
    for (const sp of stagedPromos) {
      if (sp.ruleType === 'OFFPEAK_DISCOUNT' && sp.targetMenuCode) {
        for (const old of this.promoRules) {
          if (
            old.id !== sp.id &&
            old.status === 'ACTIVE' &&
            old.targetMenuCode === sp.targetMenuCode &&
            old.ruleType === 'VOUCHER_FLAT'
          ) {
            old.status = 'PAUSED';
          }
        }
      }
      sp.status = 'ACTIVE';
    }

    const stagedUpsells = this.upsellRules.filter(
      (u) => u.approvalId === stored.id && u.status === 'DRAFT_STAGED'
    );
    for (const su of stagedUpsells) {
      if (
        input.decision === 'MODIFY_APPROVE' &&
        input.modifiedMaxQuota !== undefined
      ) {
        su.maxQuota = input.modifiedMaxQuota;
      }
      su.status = 'ACTIVE';
    }

    stored.status =
      input.decision === 'MODIFY_APPROVE' ? 'MODIFIED_APPROVED' : 'APPROVED';
    stored.physicalStockConfirmed = input.physicalStockConfirmed ?? null;
    stored.modifiedMaxQuota =
      input.decision === 'MODIFY_APPROVE'
        ? input.modifiedMaxQuota ?? null
        : null;
    stored.decidedAt = new Date();
    run.status = 'COMPLETED_APPROVED';

    return { ...stored };
  }

  /**
   * Synchronous critical section prevents quota overselling under Promise.all concurrency
   * and atomically executes FEFO ingredient auto-deduction.
   */
  async executeAtomicCheckout(
    input: AtomicCheckoutInput
  ): Promise<AtomicCheckoutOutput> {
    const unitCosts = Object.fromEntries(
      this.ingredients.map((i) => [i.code, i.currentUnitCostRp])
    );
    const commissionRate = SALES_CHANNEL_COMMISSIONS[input.salesChannel];

    // 1. Validate & atomically increment upsell quota BEFORE mutating inventory
    let upsellRule: UpsellRuleRecord | undefined;
    let upsellRemainingQuota: number | null = null;
    if (input.acceptedUpsellRuleId) {
      upsellRule = this.upsellRules.find(
        (u) => u.id === input.acceptedUpsellRuleId
      );
      if (
        !upsellRule ||
        upsellRule.status !== 'ACTIVE' ||
        input.simHour < upsellRule.activeStartHour ||
        input.simHour >= upsellRule.activeEndHour ||
        upsellRule.usedQuota >= upsellRule.maxQuota
      ) {
        throw new StoreConflictError(
          'QUOTA_EXHAUSTED',
          'Kuota promo upsell baru saja habis atau di luar jam aktif.'
        );
      }
      upsellRule.usedQuota += 1;
      if (upsellRule.usedQuota >= upsellRule.maxQuota) {
        upsellRule.status = 'EXHAUSTED';
      }
      upsellRemainingQuota = Math.max(
        0,
        upsellRule.maxQuota - upsellRule.usedQuota
      );
    }

    // 2. Build order items + apply active promo rules matching simHour
    const activePromos = this.promoRules.filter(
      (p) =>
        p.status === 'ACTIVE' &&
        input.simHour >= p.activeStartHour &&
        input.simHour < p.activeEndHour
    );

    const orderItems: OrderRecord['items'] = [];
    const requiredByIngredient = new Map<string, number>();

    const addRequirement = (menu: MenuRecord, qty: number) => {
      for (const rec of menu.recipes) {
        requiredByIngredient.set(
          rec.ingredientCode,
          (requiredByIngredient.get(rec.ingredientCode) ?? 0) +
            rec.qtyPerServing * qty
        );
      }
    };

    for (const reqItem of input.items) {
      const menu = this.menus.find((m) => m.code === reqItem.menuCode);
      if (!menu) {
        throw new StoreNotFoundError(
          'MENU_NOT_FOUND',
          `Menu ${reqItem.menuCode} tidak ditemukan.`
        );
      }
      const promo = activePromos.find((p) => p.targetMenuCode === menu.code);
      const unitDiscountRp = promo ? promo.discountAmountRp : 0;
      const { hppRp } = computeMenuHppRp({
        recipes: menu.recipes.map((r) => ({
          ingredientCode: r.ingredientCode,
          qtyPerServing: r.qtyPerServing,
        })),
        ingredientUnitCosts: unitCosts,
        otherCostRp: menu.otherCostRp,
        packagingCostRp: menu.packagingCostRp,
        packagingIncludedInHpp: menu.packagingIncludedInHpp,
      });

      orderItems.push({
        menuId: menu.id,
        menuCode: menu.code,
        qty: reqItem.qty,
        unitPriceRp: menu.basePriceRp,
        unitDiscountRp,
        unitHppSnapshotRp: hppRp,
      });
      addRequirement(menu, reqItem.qty);
    }

    if (upsellRule) {
      const upsellMenu = this.menus.find(
        (m) => m.code === upsellRule!.upsellMenuCode
      );
      if (upsellMenu) {
        const { hppRp } = computeMenuHppRp({
          recipes: upsellMenu.recipes.map((r) => ({
            ingredientCode: r.ingredientCode,
            qtyPerServing: r.qtyPerServing,
          })),
          ingredientUnitCosts: unitCosts,
          otherCostRp: upsellMenu.otherCostRp,
          packagingCostRp: upsellMenu.packagingCostRp,
          packagingIncludedInHpp: upsellMenu.packagingIncludedInHpp,
        });
        orderItems.push({
          menuId: upsellMenu.id,
          menuCode: upsellMenu.code,
          qty: 1,
          unitPriceRp: upsellRule.promoPriceRp,
          unitDiscountRp: 0,
          unitHppSnapshotRp: hppRp,
        });
        addRequirement(upsellMenu, 1);
      }
    }

    // 3. FEFO auto-deduction strictly ignoring EXPIRED_BLOCKED batches
    const deductedIngredients: { ingredientCode: string; deductedQty: number }[] = [];
    const now = new Date();
    for (const [ingCode, qtyNeeded] of requiredByIngredient.entries()) {
      const ingBatches = this.batches.filter(
        (b) => b.ingredientCode === ingCode
      );
      const plan = computeFefoDeductionPlan(ingBatches, qtyNeeded, now);
      for (const step of plan.steps) {
        const target = this.batches.find((b) => b.id === step.batchId);
        if (target) {
          target.remainingQty = step.newRemainingQty;
          target.status = step.newStatus as BatchStatus;
        }
      }
      if (plan.totalDeducted > 0) {
        deductedIngredients.push({
          ingredientCode: ingCode,
          deductedQty: plan.totalDeducted,
        });
      }
    }

    const totalDiscountRp = orderItems.reduce(
      (acc, it) => acc + it.unitDiscountRp * it.qty,
      0
    );
    const totalNetRp = orderItems.reduce(
      (acc, it) => acc + Math.max(0, it.unitPriceRp - it.unitDiscountRp) * it.qty,
      0
    );

    const receiptId = `KRR-DEMO-${String(this.receiptCounter++).padStart(4, '0')}`;
    this.orders.push({
      id: nextId('ord'),
      receiptId,
      salesChannel: input.salesChannel,
      channelCommissionRate: commissionRate,
      isNewCustomer: input.isNewCustomer,
      totalNetRp,
      totalDiscountRp,
      orderedAt: now,
      items: orderItems,
    });

    return {
      receiptId,
      totalNetRp,
      totalDiscountRp,
      upsellRemainingQuota,
      deductedIngredients,
    };
  }

  /** Helper used exclusively by TC-EDGE-06 & unit tests to inject controlled batches */
  replaceBatchesForIngredient(
    ingredientCode: string,
    nextBatches: Omit<BatchRecord, 'verifiedAt'>[]
  ): void {
    this.batches = this.batches
      .filter((b) => b.ingredientCode !== ingredientCode)
      .concat(nextBatches.map((b) => ({ ...b, verifiedAt: null })));
  }

  /** Helper used exclusively by TC-EDGE-01 to jump quota to near exhaustion */
  setUpsellUsedQuota(ruleId: string, usedQuota: number): void {
    const rule = this.upsellRules.find((u) => u.id === ruleId);
    if (rule) {
      rule.usedQuota = usedQuota;
      rule.status = usedQuota >= rule.maxQuota ? 'EXHAUSTED' : 'ACTIVE';
    }
  }
}
