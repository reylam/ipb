import cors from 'cors';
import express, { type Request, type Response } from 'express';
import {
  checkoutSchema,
  classifyMenusKasavanaSmith,
  computeMenuEconomics,
  createAgentRunSchema,
  decisionSchema,
  presetLoadBodySchema,
  presetModeSchema,
  round2,
  storefrontConfigQuerySchema,
} from '@app/shared';
import {
  runAgentInvestigation,
  type OrchestratorOptions,
} from './agent/orchestrator.js';
import {
  StoreConflictError,
  StoreNotFoundError,
  type StoreRepository,
} from './repositories/types.js';
import { buildDay3Simulation } from './services/evaluationService.js';
import { detectStoreAnomalies } from './services/watchdogService.js';

export interface AppDependencies {
  repo: StoreRepository;
  orchestratorOptions?: OrchestratorOptions;
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: unknown
) {
  res.status(status).json({ error: { code, message, details } });
}

export function createApp({ repo, orchestratorOptions }: AppDependencies) {
  const app = express();
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN?.split(',') ?? true,
    })
  );
  app.use(express.json());

  // 1. Health Check
  app.get('/api/health', async (_req: Request, res: Response) => {
    const ok = await repo.ping();
    if (!ok) {
      sendError(res, 503, 'DB_UNAVAILABLE', 'Database tidak merespons.');
      return;
    }
    res.json({
      status: 'ok',
      repository: repo.kind,
      model: process.env.GEMINI_MODEL ?? 'gemini-4-hydrogen',
      timestamp: new Date().toISOString(),
    });
  });

  // 2. Scenario Preset Loader (isolates Mode 1 vs Mode 2 state cleanly)
  app.post('/api/presets/:mode/load', async (req: Request, res: Response) => {
    const modeParsed = presetModeSchema.safeParse(req.params.mode);
    if (!modeParsed.success) {
      sendError(
        res,
        400,
        'INVALID_PRESET_MODE',
        'Mode preset harus mode_1_cost_spike, mode_2_overstock, atau baseline_reset.'
      );
      return;
    }
    const bodyParsed = presetLoadBodySchema.safeParse(req.body ?? {});
    const clearMemory = bodyParsed.success
      ? bodyParsed.data.clear_feedback_memory
      : false;

    const result = await repo.loadPreset(modeParsed.data, {
      clearFeedbackMemory: clearMemory,
    });
    res.json({
      ...result,
      clear_feedback_memory: clearMemory,
    });
  });

  // 3. Dashboard Overview (KPIs, Proactive Anomaly Watchdog, Radar DOI/DTE, 4 Quadrants)
  app.get('/api/dashboard/overview', async (_req: Request, res: Response) => {
    const now = new Date();
    const [
      activePreset,
      ingredients,
      batches,
      menus,
      orders,
      activePromos,
      activeUpsells,
      anomalies,
      latestRun,
      rejectionMemory,
    ] = await Promise.all([
      repo.getActivePreset(),
      repo.getIngredients(),
      repo.getBatches(),
      repo.getMenus(),
      repo.getOrders(),
      repo.getPromoRules(['ACTIVE']),
      repo.getUpsellRules(['ACTIVE']),
      detectStoreAnomalies(repo),
      repo.getLatestAgentRun(),
      repo.getRecentRejectionReasons(5),
    ]);

    const unitCosts = Object.fromEntries(
      ingredients.map((i) => [i.code, i.currentUnitCostRp])
    );

    const qtyByMenu = new Map<string, number>();
    const ordersByMenu = new Map<string, number>();
    const newCustByMenu = new Map<string, number>();
    const coPurchaseByMenu = new Map<string, number>();
    for (const o of orders) {
      const distinct = new Set(o.items.map((it) => it.menuCode));
      for (const it of o.items) {
        qtyByMenu.set(it.menuCode, (qtyByMenu.get(it.menuCode) ?? 0) + it.qty);
      }
      for (const c of distinct) {
        ordersByMenu.set(c, (ordersByMenu.get(c) ?? 0) + 1);
        if (o.isNewCustomer) newCustByMenu.set(c, (newCustByMenu.get(c) ?? 0) + 1);
        if (distinct.size > 1) {
          coPurchaseByMenu.set(c, (coPurchaseByMenu.get(c) ?? 0) + 1);
        }
      }
    }

    const totalOrders = orders.length;
    const totalNewCust = orders.filter((o) => o.isNewCustomer).length;

    const menuMatrix = classifyMenusKasavanaSmith(
      menus.map((m) => {
        const voucher = activePromos.find(
          (p) => p.targetMenuCode === m.code && p.ruleType === 'VOUCHER_FLAT'
        );
        const econ = computeMenuEconomics({
          basePriceRp: m.basePriceRp,
          activeVoucherRp: voucher?.discountAmountRp ?? 0,
          channel: 'DIRECT_WEB',
          recipes: m.recipes.map((r) => ({
            ingredientCode: r.ingredientCode,
            qtyPerServing: r.qtyPerServing,
          })),
          ingredientUnitCosts: unitCosts,
          otherCostRp: m.otherCostRp,
          packagingCostRp: m.packagingCostRp,
          packagingIncludedInHpp: m.packagingIncludedInHpp,
        });
        return {
          code: m.code,
          name: m.name,
          category: m.category,
          qtySold: qtyByMenu.get(m.code) ?? 0,
          ordersWithMenu: ordersByMenu.get(m.code) ?? 0,
          newCustOrdersWithMenu: newCustByMenu.get(m.code) ?? 0,
          coPurchaseOrdersWithMenu: coPurchaseByMenu.get(m.code) ?? 0,
          totalOrders,
          totalNewCustOrders: totalNewCust,
          netPriceRp: econ.netPriceRp,
          hppRp: econ.hppRp,
          cmRp: econ.cmRp,
          cmPct: econ.cmPct,
          activeVoucherRp: voucher?.discountAmountRp ?? 0,
        };
      })
    );

    const inventoryRadar = ingredients.map((ing) => {
      const ingBatches = batches.filter((b) => b.ingredientCode === ing.code);
      const usable = ingBatches.filter(
        (b) =>
          b.status === 'AVAILABLE' &&
          b.remainingQty > 0 &&
          b.expiresAt.getTime() > now.getTime()
      );
      const expired = ingBatches.filter(
        (b) =>
          b.status === 'EXPIRED_BLOCKED' || b.expiresAt.getTime() <= now.getTime()
      );
      const usableQty = usable.reduce((acc, b) => acc + b.remainingQty, 0);
      const earliest = usable.sort(
        (a, b) => a.expiresAt.getTime() - b.expiresAt.getTime()
      )[0];
      const dteDays = earliest
        ? Math.max(
            0,
            Math.round(
              (earliest.expiresAt.getTime() - now.getTime()) /
                (24 * 60 * 60 * 1000)
            )
          )
        : 0;
      let dailyUsage = 0;
      for (const m of menus) {
        const rec = m.recipes.find((r) => r.ingredientCode === ing.code);
        if (rec) {
          dailyUsage += ((qtyByMenu.get(m.code) ?? 0) / 60) * rec.qtyPerServing;
        }
      }
      const doiDays = dailyUsage > 0 ? round2(usableQty / dailyUsage) : 0;
      const isOverstock = dteDays > 0 && doiDays > dteDays;
      return {
        code: ing.code,
        name: ing.name,
        unit: ing.unit,
        currentUnitCostRp: ing.currentUnitCostRp,
        usableQty: Math.round(usableQty),
        avgDailyUsage: Math.round(dailyUsage),
        doiDays,
        dteDays,
        status: isOverstock
          ? 'KRITIS'
          : expired.length > 0 && usableQty === 0
          ? 'EXPIRED_BLOCKED'
          : 'AMAN',
        expiredBlockedCount: expired.length,
        expiredBlockedQty: expired.reduce((acc, b) => acc + b.remainingQty, 0),
      };
    });

    res.json({
      active_preset: activePreset,
      kpis: {
        active_menu_count: menus.filter((m) => m.isActive).length,
        total_orders_60d: totalOrders,
        critical_inventory_count: inventoryRadar.filter(
          (r) => r.status === 'KRITIS'
        ).length,
        anomaly_count: anomalies.length,
        last_tool_output_tokens: latestRun?.toolOutputTokens ?? 0,
        token_budget_limit: 2500,
      },
      anomalies,
      inventory_radar: inventoryRadar,
      menu_matrix: menuMatrix,
      active_promo_rules: activePromos,
      active_upsell_rules: activeUpsells.map((u) => ({
        ...u,
        remainingQuota: Math.max(0, u.maxQuota - u.usedQuota),
      })),
      feedback_memory_count: rejectionMemory.length,
      feedback_memory: rejectionMemory,
    });
  });

  // 4. Trigger Agent Investigation (Validates input before touching Gemini)
  app.post('/api/agent/runs', async (req: Request, res: Response) => {
    const parsed = createAgentRunSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Input pemicu tidak valid.',
        parsed.error.issues
      );
      return;
    }

    const run = await runAgentInvestigation(
      repo,
      {
        triggerType: parsed.data.trigger_type,
        triggerText: parsed.data.trigger_text,
        excludedMenuCodes: parsed.data.excluded_menu_codes,
      },
      orchestratorOptions
    );

    res.status(202).json({
      run_id: run.id,
      mode: run.mode,
      status: run.status,
      poll_after_ms: 800,
    });
  });

  // 5. Polling Agent Trace + HITL Proposal
  app.get('/api/agent/runs/:runId', async (req: Request, res: Response) => {
    const runId = String(req.params.runId ?? '');
    const run = await repo.getAgentRun(runId);
    if (!run) {
      sendError(res, 404, 'RUN_NOT_FOUND', 'Siklus agen tidak ditemukan.');
      return;
    }
    const approval = await repo.getApprovalByRunId(run.id);

    res.json({
      run_id: run.id,
      parent_run_id: run.parentRunId,
      mode: run.mode,
      trigger_type: run.triggerType,
      trigger_text: run.triggerText,
      status: run.status,
      used_fallback: run.usedFallback,
      summary_text: run.summaryText,
      tokens: {
        tool_output_tokens: run.toolOutputTokens,
        tool_budget_limit: 2500,
        llm_input_tokens: run.llmInputTokens,
        llm_output_tokens: run.llmOutputTokens,
      },
      trace: run.toolLogs,
      approval: approval
        ? {
            id: approval.id,
            status: approval.status,
            proposed_payload: approval.proposedPayload,
            rejected_candidates: approval.rejectedCandidates,
            projection: approval.projection,
            target_ingredient_code: approval.targetIngredientCode,
            physical_stock_confirmed: approval.physicalStockConfirmed,
            proposed_max_quota: approval.proposedMaxQuota,
            modified_max_quota: approval.modifiedMaxQuota,
            rejection_reason: approval.rejectionReason,
            decided_at: approval.decidedAt,
          }
        : null,
    });
  });

  // 6. Human-in-the-Loop Decision Gate (Approve / Modify & Approve / Reject + Re-plan)
  app.post(
    '/api/agent/runs/:runId/decision',
    async (req: Request, res: Response) => {
      const runId = String(req.params.runId ?? '');
      const parsed = decisionSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Payload keputusan tidak valid.',
          parsed.error.issues
        );
        return;
      }

      try {
        const approval = await repo.applyHitlDecision({
          runId,
          decision: parsed.data.decision,
          physicalStockConfirmed: parsed.data.physical_stock_confirmed,
          modifiedMaxQuota: parsed.data.modified_max_quota,
          rejectionReason: parsed.data.rejection_reason,
        });

        let replanRunId: string | null = null;
        if (parsed.data.decision === 'REJECT' && parsed.data.trigger_replan) {
          const prevRun = await repo.getAgentRun(runId);
          if (prevRun) {
            const replanRun = await runAgentInvestigation(
              repo,
              {
                triggerType: prevRun.triggerType,
                triggerText: `${prevRun.triggerText} (Re-plan: ${parsed.data.rejection_reason})`,
                parentRunId: prevRun.id,
                excludedMenuCodes: parsed.data.excluded_menu_codes,
              },
              orchestratorOptions
            );
            replanRunId = replanRun.id;
          }
        }

        res.json({
          approval_id: approval.id,
          status: approval.status,
          proposed_max_quota: approval.proposedMaxQuota,
          modified_max_quota: approval.modifiedMaxQuota,
          rejection_reason: approval.rejectionReason,
          replan_run_id: replanRunId,
        });
      } catch (err) {
        if (err instanceof StoreNotFoundError) {
          sendError(res, 404, err.code, err.message);
          return;
        }
        if (err instanceof StoreConflictError) {
          sendError(res, 409, err.code, err.message);
          return;
        }
        throw err;
      }
    }
  );

  // 7. Storefront Config (respects simHour & active remaining_quota > 0)
  app.get('/api/storefront/config', async (req: Request, res: Response) => {
    const parsed = storefrontConfigQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Parameter simHour harus 0-23.');
      return;
    }
    const simHour = parsed.data.simHour;
    const [menus, activePromos, activeUpsells] = await Promise.all([
      repo.getMenus(),
      repo.getPromoRules(['ACTIVE']),
      repo.getUpsellRules(['ACTIVE']),
    ]);

    const currentPromos = activePromos.filter(
      (p) => simHour >= p.activeStartHour && simHour < p.activeEndHour
    );
    const currentUpsells = activeUpsells
      .filter(
        (u) =>
          simHour >= u.activeStartHour &&
          simHour < u.activeEndHour &&
          u.usedQuota < u.maxQuota
      )
      .map((u) => ({
        id: u.id,
        anchor_menu_code: u.anchorMenuCode,
        upsell_menu_code: u.upsellMenuCode,
        upsell_menu_name: u.upsellMenuName,
        title: u.title,
        promo_price_rp: u.promoPriceRp,
        max_quota: u.maxQuota,
        used_quota: u.usedQuota,
        remaining_quota: Math.max(0, u.maxQuota - u.usedQuota),
        active_start_hour: u.activeStartHour,
        active_end_hour: u.activeEndHour,
      }));

    res.json({
      sim_hour: simHour,
      menus: menus.map((m) => {
        const promo = currentPromos.find((p) => p.targetMenuCode === m.code);
        const discountRp = promo?.discountAmountRp ?? 0;
        return {
          code: m.code,
          name: m.name,
          category: m.category,
          base_price_rp: m.basePriceRp,
          effective_price_rp: Math.max(0, m.basePriceRp - discountRp),
          active_promo_title: promo?.title ?? null,
          active_discount_rp: discountRp,
        };
      }),
      active_promos: currentPromos.map((p) => ({
        id: p.id,
        rule_type: p.ruleType,
        target_menu_code: p.targetMenuCode,
        title: p.title,
        discount_amount_rp: p.discountAmountRp,
        active_start_hour: p.activeStartHour,
        active_end_hour: p.activeEndHour,
      })),
      active_upsells: currentUpsells,
    });
  });

  // 8. Atomic Storefront Checkout (Quota Concurrency Safe + FEFO Auto-Deduction)
  app.post('/api/storefront/checkout', async (req: Request, res: Response) => {
    const parsed = checkoutSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Payload checkout tidak valid.',
        parsed.error.issues
      );
      return;
    }

    try {
      const result = await repo.executeAtomicCheckout({
        simHour: parsed.data.sim_hour,
        salesChannel: parsed.data.sales_channel,
        isNewCustomer: parsed.data.is_new_customer,
        items: parsed.data.items.map((it) => ({
          menuCode: it.menu_code,
          qty: it.qty,
        })),
        acceptedUpsellRuleId: parsed.data.accepted_upsell_rule_id,
      });

      res.status(201).json({
        receipt_id: result.receiptId,
        total_net_rp: result.totalNetRp,
        total_discount_rp: result.totalDiscountRp,
        upsell_remaining_quota: result.upsellRemainingQuota,
        deducted_ingredients: result.deductedIngredients,
      });
    } catch (err) {
      if (err instanceof StoreConflictError) {
        sendError(res, 409, err.code, err.message);
        return;
      }
      if (err instanceof StoreNotFoundError) {
        sendError(res, 404, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  // 9. Post-Execution Evaluation (Day+3 Simulation)
  app.get(
    '/api/evaluations/:approvalId',
    async (req: Request, res: Response) => {
      const approvalId = String(req.params.approvalId ?? '');
      const approval = await repo.getApprovalById(approvalId);
      if (!approval) {
        sendError(res, 404, 'APPROVAL_NOT_FOUND', 'Data approval tidak ditemukan.');
        return;
      }
      const report = buildDay3Simulation(approval);
      await repo.saveEvaluationSnapshot(
        approval.id,
        report as unknown as Record<string, unknown>
      );
      res.json({
        approval_id: report.approvalId,
        is_simulation: report.isSimulation,
        banner_label: report.bannerLabel,
        mode: report.mode,
        horizon_label: report.horizonLabel,
        upsell_conversion_projected_pct: report.upsellConversionProjectedPct,
        upsell_conversion_actual_pct: report.upsellConversionActualPct,
        waste_saved_liters: report.wasteSavedLiters,
        waste_saved_rp: report.wasteSavedRp,
        blended_margin_pct: report.blendedMarginPct,
        anti_cannibalization_status: report.antiCannibalizationStatus,
        anti_cannibalization_note: report.antiCannibalizationNote,
        metrics: report.metrics,
      });
    }
  );

  // Generic error handler
  app.use((err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    console.error('[API Error]', err);
    sendError(
      res,
      500,
      'INTERNAL_ERROR',
      'Terjadi kesalahan internal pada server.'
    );
  });

  return app;
}
