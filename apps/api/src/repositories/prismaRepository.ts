import { PrismaClient } from '@prisma/client';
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

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000);
}

/**
 * Production PostgreSQL / Supabase repository powered by Prisma ORM.
 * Uses atomic SQL UPDATE for upsell quota concurrency safety and FEFO batch deduction.
 */
export class PrismaStoreRepository implements StoreRepository {
  readonly kind = 'prisma' as const;
  private activePreset: PresetMode = 'baseline_reset';

  constructor(private readonly prisma: PrismaClient) {}

  async ping(): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return true;
    } catch {
      return false;
    }
  }

  async getActivePreset(): Promise<PresetMode> {
    return this.activePreset;
  }

  async loadPreset(
    mode: PresetMode,
    options?: { clearFeedbackMemory?: boolean }
  ): Promise<{ preset: PresetMode; activeMilkCostRp: number; activeMilkStockMl: number }> {
    const now = new Date();
    const milk = await this.prisma.ingredient.findUniqueOrThrow({
      where: { code: 'ING-01' },
    });
    const m01 = await this.prisma.menu.findUniqueOrThrow({
      where: { code: 'M01' },
    });

    await this.prisma.$transaction(async (tx) => {
      if (options?.clearFeedbackMemory) {
        await tx.promoRule.deleteMany({});
        await tx.upsellRule.deleteMany({});
        await tx.approvalRequest.deleteMany({});
        await tx.agentToolLog.deleteMany({});
        await tx.agentRun.deleteMany({});
      } else {
        await tx.promoRule.updateMany({
          where: { status: 'ACTIVE' },
          data: { status: 'PAUSED' },
        });
        await tx.upsellRule.updateMany({
          where: { status: 'ACTIVE' },
          data: { status: 'PAUSED' },
        });
      }

      if (mode === 'mode_1_cost_spike') {
        await tx.ingredient.update({
          where: { id: milk.id },
          data: { currentUnitCostRp: 24 },
        });
        await tx.ingredientPriceHistory.create({
          data: {
            ingredientId: milk.id,
            unitCostRp: 24,
            sourceLabel: 'PRESET_MODE_1',
          },
        });
        await tx.ingredientBatch.upsert({
          where: { batchCode: 'MILK-A-101' },
          update: {
            remainingQty: 16000,
            expiresAt: addDays(now, 3),
            status: 'AVAILABLE',
          },
          create: {
            ingredientId: milk.id,
            batchCode: 'MILK-A-101',
            remainingQty: 16000,
            expiresAt: addDays(now, 3),
            status: 'AVAILABLE',
          },
        });
        await tx.promoRule.create({
          data: {
            ruleType: 'VOUCHER_FLAT',
            targetMenuId: m01.id,
            title: 'Voucher All-Day Es Kopi Susu Aren',
            discountAmountRp: 4800,
            activeStartHour: 0,
            activeEndHour: 24,
            status: 'ACTIVE',
          },
        });
      } else if (mode === 'mode_2_overstock') {
        // Dynamic preset per requirements.md v1.3: usable milk stock = daily milk usage + 6,000 ml (6.0 L)
        const usageRows = await tx.$queryRaw<{ avg_daily_ml: number }[]>`
          SELECT COALESCE(ROUND(SUM(oi.qty * mr.qty_per_serving) / 60.0), 16000)::int AS avg_daily_ml
          FROM order_items oi
          JOIN menu_recipes mr ON mr.menu_id = oi.menu_id
          WHERE mr.ingredient_id = ${milk.id}
        `;
        const targetMilkStockMl = (usageRows[0]?.avg_daily_ml ?? 16000) + 6000;
        await tx.ingredient.update({
          where: { id: milk.id },
          data: { currentUnitCostRp: 20 },
        });
        await tx.ingredientBatch.upsert({
          where: { batchCode: 'MILK-A-101' },
          update: {
            remainingQty: targetMilkStockMl,
            expiresAt: addDays(now, 1),
            status: 'AVAILABLE',
          },
          create: {
            ingredientId: milk.id,
            batchCode: 'MILK-A-101',
            remainingQty: targetMilkStockMl,
            expiresAt: addDays(now, 1),
            status: 'AVAILABLE',
          },
        });
      } else {
        await tx.ingredient.update({
          where: { id: milk.id },
          data: { currentUnitCostRp: 20 },
        });
        await tx.ingredientBatch.upsert({
          where: { batchCode: 'MILK-A-101' },
          update: {
            remainingQty: 16000,
            expiresAt: addDays(now, 2),
            status: 'AVAILABLE',
          },
          create: {
            ingredientId: milk.id,
            batchCode: 'MILK-A-101',
            remainingQty: 16000,
            expiresAt: addDays(now, 2),
            status: 'AVAILABLE',
          },
        });
      }
    });

    this.activePreset = mode;
    return {
      preset: mode,
      activeMilkCostRp: mode === 'mode_1_cost_spike' ? 24000 : 20000,
      activeMilkStockMl:
        (
          await this.prisma.ingredientBatch.findUnique({
            where: { batchCode: 'MILK-A-101' },
            select: { remainingQty: true },
          })
        )?.remainingQty ?? 16000,
    };
  }

  async getIngredients(): Promise<IngredientRecord[]> {
    return this.prisma.ingredient.findMany({ orderBy: { code: 'asc' } });
  }

  async getBatches(ingredientCode?: string): Promise<BatchRecord[]> {
    const rows = await this.prisma.ingredientBatch.findMany({
      where: ingredientCode ? { ingredient: { code: ingredientCode } } : undefined,
      include: { ingredient: { select: { code: true } } },
      orderBy: { expiresAt: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      ingredientId: r.ingredientId,
      ingredientCode: r.ingredient.code,
      batchCode: r.batchCode,
      remainingQty: r.remainingQty,
      expiresAt: r.expiresAt,
      status: r.status,
      verifiedAt: r.verifiedAt,
    }));
  }

  async getMenus(): Promise<MenuRecord[]> {
    const rows = await this.prisma.menu.findMany({
      include: {
        recipes: { include: { ingredient: { select: { code: true } } } },
      },
      orderBy: { code: 'asc' },
    });
    return rows.map((m) => ({
      id: m.id,
      code: m.code,
      name: m.name,
      category: m.category,
      basePriceRp: m.basePriceRp,
      otherCostRp: m.otherCostRp,
      packagingCostRp: m.packagingCostRp,
      packagingIncludedInHpp: m.packagingIncludedInHpp,
      productionMode: m.productionMode,
      prepTimeMinutes: m.prepTimeMinutes,
      isActive: m.isActive,
      recipes: m.recipes.map((r) => ({
        ingredientId: r.ingredientId,
        ingredientCode: r.ingredient.code,
        qtyPerServing: r.qtyPerServing,
      })),
    }));
  }

  async getOrders(): Promise<OrderRecord[]> {
    const rows = await this.prisma.order.findMany({
      include: { items: { include: { menu: { select: { code: true } } } } },
      orderBy: { orderedAt: 'desc' },
    });
    return rows.map((o) => ({
      id: o.id,
      receiptId: o.receiptId,
      salesChannel: o.salesChannel,
      channelCommissionRate: o.channelCommissionRate,
      isNewCustomer: o.isNewCustomer,
      totalNetRp: o.totalNetRp,
      totalDiscountRp: o.totalDiscountRp,
      orderedAt: o.orderedAt,
      items: o.items.map((it) => ({
        menuId: it.menuId,
        menuCode: it.menu.code,
        qty: it.qty,
        unitPriceRp: it.unitPriceRp,
        unitDiscountRp: it.unitDiscountRp,
        unitHppSnapshotRp: it.unitHppSnapshotRp,
      })),
    }));
  }

  async getPromoRules(statuses?: RuleStatus[]): Promise<PromoRuleRecord[]> {
    const rows = await this.prisma.promoRule.findMany({
      where: statuses ? { status: { in: statuses } } : undefined,
      include: { targetMenu: { select: { code: true } } },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      approvalId: r.approvalId,
      ruleType: r.ruleType,
      targetMenuId: r.targetMenuId,
      targetMenuCode: r.targetMenu?.code ?? null,
      title: r.title,
      discountAmountRp: r.discountAmountRp,
      activeStartHour: r.activeStartHour,
      activeEndHour: r.activeEndHour,
      status: r.status,
      createdAt: r.createdAt,
    }));
  }

  async getUpsellRules(statuses?: RuleStatus[]): Promise<UpsellRuleRecord[]> {
    const rows = await this.prisma.upsellRule.findMany({
      where: statuses ? { status: { in: statuses } } : undefined,
      include: {
        anchorMenu: { select: { code: true } },
        upsellMenu: { select: { code: true, name: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      approvalId: r.approvalId,
      anchorMenuId: r.anchorMenuId,
      anchorMenuCode: r.anchorMenu.code,
      upsellMenuId: r.upsellMenuId,
      upsellMenuCode: r.upsellMenu.code,
      upsellMenuName: r.upsellMenu.name,
      title: r.title,
      promoPriceRp: r.promoPriceRp,
      maxQuota: r.maxQuota,
      usedQuota: r.usedQuota,
      activeStartHour: r.activeStartHour,
      activeEndHour: r.activeEndHour,
      status: r.status,
      createdAt: r.createdAt,
    }));
  }

  async getRecentRejectionReasons(limit = 5): Promise<string[]> {
    const rows = await this.prisma.approvalRequest.findMany({
      where: { status: 'REJECTED', rejectionReason: { not: null } },
      orderBy: { decidedAt: 'desc' },
      take: limit,
      select: { rejectionReason: true },
    });
    return rows
      .map((r) => r.rejectionReason)
      .filter((r): r is string => Boolean(r));
  }

  async createAgentRun(input: {
    parentRunId?: string | null;
    mode: AgentMode;
    triggerType: string;
    triggerText: string;
  }): Promise<AgentRunRecord> {
    const row = await this.prisma.agentRun.create({
      data: {
        parentRunId: input.parentRunId ?? null,
        mode: input.mode,
        triggerType: input.triggerType,
        triggerText: input.triggerText,
        status: 'RUNNING',
      },
    });
    return { ...row, summaryText: null, toolLogs: [] };
  }

  async appendToolLog(
    runId: string,
    step: Omit<AgentTraceStep, 'stepOrder'> & { rawInput: Record<string, unknown> }
  ): Promise<AgentTraceStep> {
    const count = await this.prisma.agentToolLog.count({ where: { runId } });
    const row = await this.prisma.agentToolLog.create({
      data: {
        runId,
        stepOrder: count + 1,
        toolName: step.toolName,
        traceTitle: step.traceTitle,
        traceFactsJson: step.traceFacts,
        traceRationale: step.traceRationale,
        rawInputJson: step.rawInput as object,
        compactOutputJson: step.compactOutput as object,
        outputTokens: step.outputTokens,
        durationMs: step.durationMs,
      },
    });
    await this.prisma.agentRun.update({
      where: { id: runId },
      data: { toolOutputTokens: { increment: step.outputTokens } },
    });
    return {
      stepOrder: row.stepOrder,
      toolName: row.toolName,
      traceTitle: row.traceTitle,
      traceFacts: row.traceFactsJson as string[],
      traceRationale: row.traceRationale,
      outputTokens: row.outputTokens,
      durationMs: row.durationMs,
      compactOutput: row.compactOutputJson as Record<string, unknown>,
    };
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
    const { summaryText: _ignored, ...dbPatch } = patch;
    await this.prisma.agentRun.update({ where: { id: runId }, data: dbPatch });
    const refreshed = await this.getAgentRun(runId);
    if (!refreshed) throw new StoreNotFoundError('RUN_NOT_FOUND', runId);
    return { ...refreshed, summaryText: patch.summaryText ?? null };
  }

  async getAgentRun(runId: string): Promise<AgentRunRecord | null> {
    const row = await this.prisma.agentRun.findUnique({
      where: { id: runId },
      include: { toolLogs: { orderBy: { stepOrder: 'asc' } } },
    });
    if (!row) return null;
    return {
      id: row.id,
      parentRunId: row.parentRunId,
      mode: row.mode,
      triggerType: row.triggerType,
      triggerText: row.triggerText,
      status: row.status,
      usedFallback: row.usedFallback,
      toolOutputTokens: row.toolOutputTokens,
      llmInputTokens: row.llmInputTokens,
      llmOutputTokens: row.llmOutputTokens,
      summaryText: null,
      startedAt: row.startedAt,
      finishedAt: row.finishedAt,
      toolLogs: row.toolLogs.map((t) => ({
        stepOrder: t.stepOrder,
        toolName: t.toolName,
        traceTitle: t.traceTitle,
        traceFacts: t.traceFactsJson as string[],
        traceRationale: t.traceRationale,
        outputTokens: t.outputTokens,
        durationMs: t.durationMs,
        compactOutput: t.compactOutputJson as Record<string, unknown>,
      })),
    };
  }

  async getLatestAgentRun(): Promise<AgentRunRecord | null> {
    const row = await this.prisma.agentRun.findFirst({
      orderBy: { startedAt: 'desc' },
    });
    return row ? this.getAgentRun(row.id) : null;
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
      ? await this.prisma.ingredient.findUnique({
          where: { code: input.targetIngredientCode },
        })
      : null;

    const approval = await this.prisma.approvalRequest.create({
      data: {
        runId: input.runId,
        status: 'PENDING_APPROVAL',
        proposedPayloadJson: input.proposedPayload as unknown as object,
        rejectedCandidatesJson: input.rejectedCandidates as unknown as object,
        projectionJson: input.projection as unknown as object,
        targetIngredientId: targetIng?.id ?? null,
        proposedMaxQuota: input.proposedMaxQuota ?? null,
      },
    });

    if (input.proposedPayload.promoAction) {
      const p = input.proposedPayload.promoAction;
      const targetMenu = await this.prisma.menu.findUnique({
        where: { code: p.targetMenuCode },
      });
      await this.prisma.promoRule.create({
        data: {
          approvalId: approval.id,
          ruleType: p.ruleType,
          targetMenuId: targetMenu?.id ?? null,
          title: p.title,
          discountAmountRp: p.discountAmountRp,
          activeStartHour: p.activeStartHour,
          activeEndHour: p.activeEndHour,
          status: 'DRAFT_STAGED',
        },
      });
    }

    for (const u of input.proposedPayload.upsellActions) {
      const anchor = await this.prisma.menu.findUnique({
        where: { code: u.anchorMenuCode },
      });
      const upsell = await this.prisma.menu.findUnique({
        where: { code: u.upsellMenuCode },
      });
      if (!anchor || !upsell) continue;
      await this.prisma.upsellRule.create({
        data: {
          approvalId: approval.id,
          anchorMenuId: anchor.id,
          upsellMenuId: upsell.id,
          title: u.title,
          promoPriceRp: u.promoPriceRp,
          maxQuota: u.maxQuota,
          usedQuota: 0,
          activeStartHour: u.activeStartHour,
          activeEndHour: u.activeEndHour,
          status: 'DRAFT_STAGED',
        },
      });
    }

    return {
      id: approval.id,
      runId: approval.runId,
      status: approval.status,
      proposedPayload: approval.proposedPayloadJson as unknown as StagedProposedPayload,
      rejectedCandidates: approval.rejectedCandidatesJson as unknown as RejectedCandidate[],
      projection: approval.projectionJson as unknown as ProjectionResult,
      targetIngredientId: approval.targetIngredientId,
      targetIngredientCode: targetIng?.code ?? null,
      physicalStockConfirmed: approval.physicalStockConfirmed,
      proposedMaxQuota: approval.proposedMaxQuota,
      modifiedMaxQuota: approval.modifiedMaxQuota,
      rejectionReason: approval.rejectionReason,
      evaluationSnapshot: approval.evaluationSnapshotJson as Record<string, unknown> | null,
      decidedAt: approval.decidedAt,
    };
  }

  private mapApproval(row: {
    id: string;
    runId: string;
    status: ApprovalRecord['status'];
    proposedPayloadJson: unknown;
    rejectedCandidatesJson: unknown;
    projectionJson: unknown;
    targetIngredientId: string | null;
    targetIngredient: { code: string } | null;
    physicalStockConfirmed: number | null;
    proposedMaxQuota: number | null;
    modifiedMaxQuota: number | null;
    rejectionReason: string | null;
    evaluationSnapshotJson: unknown;
    decidedAt: Date | null;
  }): ApprovalRecord {
    return {
      id: row.id,
      runId: row.runId,
      status: row.status,
      proposedPayload: row.proposedPayloadJson as StagedProposedPayload,
      rejectedCandidates: row.rejectedCandidatesJson as RejectedCandidate[],
      projection: row.projectionJson as ProjectionResult,
      targetIngredientId: row.targetIngredientId,
      targetIngredientCode: row.targetIngredient?.code ?? null,
      physicalStockConfirmed: row.physicalStockConfirmed,
      proposedMaxQuota: row.proposedMaxQuota,
      modifiedMaxQuota: row.modifiedMaxQuota,
      rejectionReason: row.rejectionReason,
      evaluationSnapshot: row.evaluationSnapshotJson as Record<string, unknown> | null,
      decidedAt: row.decidedAt,
    };
  }

  async getApprovalByRunId(runId: string): Promise<ApprovalRecord | null> {
    const row = await this.prisma.approvalRequest.findUnique({
      where: { runId },
      include: { targetIngredient: { select: { code: true } } },
    });
    return row ? this.mapApproval(row) : null;
  }

  async getApprovalById(approvalId: string): Promise<ApprovalRecord | null> {
    const row = await this.prisma.approvalRequest.findUnique({
      where: { id: approvalId },
      include: { targetIngredient: { select: { code: true } } },
    });
    return row ? this.mapApproval(row) : null;
  }

  async saveEvaluationSnapshot(
    approvalId: string,
    snapshot: Record<string, unknown>
  ): Promise<void> {
    await this.prisma.approvalRequest.update({
      where: { id: approvalId },
      data: { evaluationSnapshotJson: snapshot as object },
    });
  }

  async applyHitlDecision(input: {
    runId: string;
    decision: 'APPROVE' | 'MODIFY_APPROVE' | 'REJECT';
    physicalStockConfirmed?: number;
    modifiedMaxQuota?: number;
    rejectionReason?: string;
  }): Promise<ApprovalRecord> {
    const run = await this.prisma.agentRun.findUnique({
      where: { id: input.runId },
    });
    if (!run) throw new StoreNotFoundError('RUN_NOT_FOUND', input.runId);
    const existing = await this.prisma.approvalRequest.findUnique({
      where: { runId: input.runId },
      include: { targetIngredient: { select: { code: true } } },
    });
    if (!existing) throw new StoreNotFoundError('APPROVAL_NOT_FOUND', input.runId);
    if (existing.status !== 'PENDING_APPROVAL') {
      throw new StoreConflictError(
        'ALREADY_DECIDED',
        'Rekomendasi ini sudah diputuskan sebelumnya.'
      );
    }

    if (input.decision === 'REJECT') {
      const updated = await this.prisma.$transaction(async (tx) => {
        await tx.promoRule.updateMany({
          where: { approvalId: existing.id, status: 'DRAFT_STAGED' },
          data: { status: 'REJECTED' },
        });
        await tx.upsellRule.updateMany({
          where: { approvalId: existing.id, status: 'DRAFT_STAGED' },
          data: { status: 'REJECTED' },
        });
        await tx.agentRun.update({
          where: { id: run.id },
          data: { status: 'COMPLETED_REJECTED' },
        });
        return tx.approvalRequest.update({
          where: { id: existing.id },
          data: {
            status: 'REJECTED',
            rejectionReason: input.rejectionReason ?? 'Ditolak oleh pemilik.',
            decidedAt: new Date(),
          },
          include: { targetIngredient: { select: { code: true } } },
        });
      });
      return this.mapApproval(updated);
    }

    if (
      run.mode === 'MODE_2_OVERSTOCK' &&
      input.physicalStockConfirmed !== undefined &&
      input.physicalStockConfirmed <= 16.0
    ) {
      throw new StoreConflictError(
        'INSUFFICIENT_PHYSICAL_STOCK',
        'Stok fisik tidak mencukupi untuk promo overstock (DOI <= DTE).'
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const stagedPromos = await tx.promoRule.findMany({
        where: { approvalId: existing.id, status: 'DRAFT_STAGED' },
      });
      for (const sp of stagedPromos) {
        if (sp.ruleType === 'OFFPEAK_DISCOUNT' && sp.targetMenuId) {
          await tx.promoRule.updateMany({
            where: {
              id: { not: sp.id },
              status: 'ACTIVE',
              targetMenuId: sp.targetMenuId,
              ruleType: 'VOUCHER_FLAT',
            },
            data: { status: 'PAUSED' },
          });
        }
        await tx.promoRule.update({
          where: { id: sp.id },
          data: { status: 'ACTIVE' },
        });
      }

      await tx.upsellRule.updateMany({
        where: { approvalId: existing.id, status: 'DRAFT_STAGED' },
        data: {
          status: 'ACTIVE',
          ...(input.decision === 'MODIFY_APPROVE' && input.modifiedMaxQuota
            ? { maxQuota: input.modifiedMaxQuota }
            : {}),
        },
      });

      await tx.agentRun.update({
        where: { id: run.id },
        data: { status: 'COMPLETED_APPROVED' },
      });

      return tx.approvalRequest.update({
        where: { id: existing.id },
        data: {
          status:
            input.decision === 'MODIFY_APPROVE'
              ? 'MODIFIED_APPROVED'
              : 'APPROVED',
          physicalStockConfirmed: input.physicalStockConfirmed ?? null,
          modifiedMaxQuota:
            input.decision === 'MODIFY_APPROVE'
              ? input.modifiedMaxQuota ?? null
              : null,
          decidedAt: new Date(),
        },
        include: { targetIngredient: { select: { code: true } } },
      });
    });

    return this.mapApproval(updated);
  }

  async executeAtomicCheckout(
    input: AtomicCheckoutInput
  ): Promise<AtomicCheckoutOutput> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      let upsellRemainingQuota: number | null = null;
      let acceptedRule: {
        id: string;
        upsellMenuId: string;
        promoPriceRp: number;
      } | null = null;

      if (input.acceptedUpsellRuleId) {
        // Atomic conditional UPDATE prevents overselling under concurrent requests
        const updatedRows = await tx.$queryRaw<
          { id: string; upsell_menu_id: string; promo_price_rp: number; used_quota: number; max_quota: number }[]
        >`
          UPDATE upsell_rules
          SET used_quota = used_quota + 1
          WHERE id = ${input.acceptedUpsellRuleId}
            AND status = 'ACTIVE'
            AND active_start_hour <= ${input.simHour}
            AND active_end_hour > ${input.simHour}
            AND used_quota < max_quota
          RETURNING id, upsell_menu_id, promo_price_rp, used_quota, max_quota
        `;
        const row = updatedRows[0];
        if (!row) {
          throw new StoreConflictError(
            'QUOTA_EXHAUSTED',
            'Kuota promo upsell baru saja habis atau di luar jam aktif.'
          );
        }
        if (row.used_quota >= row.max_quota) {
          await tx.upsellRule.update({
            where: { id: row.id },
            data: { status: 'EXHAUSTED' },
          });
        }
        upsellRemainingQuota = Math.max(0, row.max_quota - row.used_quota);
        acceptedRule = {
          id: row.id,
          upsellMenuId: row.upsell_menu_id,
          promoPriceRp: row.promo_price_rp,
        };
      }

      const ingredients = await tx.ingredient.findMany();
      const unitCosts = Object.fromEntries(
        ingredients.map((i) => [i.code, i.currentUnitCostRp])
      );
      const activePromos = await tx.promoRule.findMany({
        where: {
          status: 'ACTIVE',
          activeStartHour: { lte: input.simHour },
          activeEndHour: { gt: input.simHour },
        },
      });

      const orderItemsData: {
        menuId: string;
        qty: number;
        unitPriceRp: number;
        unitDiscountRp: number;
        unitHppSnapshotRp: number;
      }[] = [];
      const requiredByIng = new Map<string, number>();

      for (const reqItem of input.items) {
        const menu = await tx.menu.findUnique({
          where: { code: reqItem.menuCode },
          include: { recipes: { include: { ingredient: true } } },
        });
        if (!menu) {
          throw new StoreNotFoundError('MENU_NOT_FOUND', reqItem.menuCode);
        }
        const promo = activePromos.find((p) => p.targetMenuId === menu.id);
        const { hppRp } = computeMenuHppRp({
          recipes: menu.recipes.map((r) => ({
            ingredientCode: r.ingredient.code,
            qtyPerServing: r.qtyPerServing,
          })),
          ingredientUnitCosts: unitCosts,
          otherCostRp: menu.otherCostRp,
          packagingCostRp: menu.packagingCostRp,
          packagingIncludedInHpp: menu.packagingIncludedInHpp,
        });
        orderItemsData.push({
          menuId: menu.id,
          qty: reqItem.qty,
          unitPriceRp: menu.basePriceRp,
          unitDiscountRp: promo?.discountAmountRp ?? 0,
          unitHppSnapshotRp: hppRp,
        });
        for (const r of menu.recipes) {
          requiredByIng.set(
            r.ingredient.code,
            (requiredByIng.get(r.ingredient.code) ?? 0) +
              r.qtyPerServing * reqItem.qty
          );
        }
      }

      if (acceptedRule) {
        const upsellMenu = await tx.menu.findUnique({
          where: { id: acceptedRule.upsellMenuId },
          include: { recipes: { include: { ingredient: true } } },
        });
        if (upsellMenu) {
          const { hppRp } = computeMenuHppRp({
            recipes: upsellMenu.recipes.map((r) => ({
              ingredientCode: r.ingredient.code,
              qtyPerServing: r.qtyPerServing,
            })),
            ingredientUnitCosts: unitCosts,
            otherCostRp: upsellMenu.otherCostRp,
            packagingCostRp: upsellMenu.packagingCostRp,
            packagingIncludedInHpp: upsellMenu.packagingIncludedInHpp,
          });
          orderItemsData.push({
            menuId: upsellMenu.id,
            qty: 1,
            unitPriceRp: acceptedRule.promoPriceRp,
            unitDiscountRp: 0,
            unitHppSnapshotRp: hppRp,
          });
          for (const r of upsellMenu.recipes) {
            requiredByIng.set(
              r.ingredient.code,
              (requiredByIng.get(r.ingredient.code) ?? 0) + r.qtyPerServing
            );
          }
        }
      }

      const deductedIngredients: { ingredientCode: string; deductedQty: number }[] = [];
      for (const [ingCode, qtyNeeded] of requiredByIng.entries()) {
        const batches = await tx.ingredientBatch.findMany({
          where: {
            ingredient: { code: ingCode },
            status: 'AVAILABLE',
            expiresAt: { gt: now },
          },
          orderBy: { expiresAt: 'asc' },
        });
        const plan = computeFefoDeductionPlan(batches, qtyNeeded, now);
        for (const step of plan.steps) {
          await tx.ingredientBatch.update({
            where: { id: step.batchId },
            data: {
              remainingQty: step.newRemainingQty,
              status: step.newStatus as BatchStatus,
            },
          });
        }
        if (plan.totalDeducted > 0) {
          deductedIngredients.push({
            ingredientCode: ingCode,
            deductedQty: plan.totalDeducted,
          });
        }
      }

      const totalDiscountRp = orderItemsData.reduce(
        (acc, it) => acc + it.unitDiscountRp * it.qty,
        0
      );
      const totalNetRp = orderItemsData.reduce(
        (acc, it) =>
          acc + Math.max(0, it.unitPriceRp - it.unitDiscountRp) * it.qty,
        0
      );
      const receiptId = `KRR-LIVE-${Date.now()}`;

      await tx.order.create({
        data: {
          receiptId,
          salesChannel: input.salesChannel,
          channelCommissionRate: SALES_CHANNEL_COMMISSIONS[input.salesChannel],
          isNewCustomer: input.isNewCustomer,
          totalNetRp,
          totalDiscountRp,
          orderedAt: now,
          items: { create: orderItemsData },
        },
      });

      return {
        receiptId,
        totalNetRp,
        totalDiscountRp,
        upsellRemainingQuota,
        deductedIngredients,
      };
    });
  }
}
