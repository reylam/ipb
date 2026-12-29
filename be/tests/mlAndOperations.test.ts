import request from 'supertest';
import { describe, expect, it } from 'vitest';
import {
  detectMetricAnomaly,
  forecastIngredientDemand,
  mineBasketAssociations,
  simulateWhatIfMargin,
} from '../src/shared/index.js';
import { createApp } from '../src/app.js';
import { runCriticAuditAndRevise } from '../src/agent/criticAgent.js';
import { signToken } from '../src/lib/auth.js';
import { buildPostApprovalEvaluation } from '../src/services/evaluationService.js';
import { InMemoryStoreRepository } from '../src/repositories/inMemoryRepository.js';
import { buildSafeDatabaseUrl, CachedStoreRepository } from '../src/repositories/index.js';
import {
  getWhatIfBaselinesForStore,
  invalidateWhatIfBaselineCache,
  runWhatIfForMenu,
} from '../src/services/localMlService.js';
import { simulateWhatIfMarginLocal } from '../../fe/src/lib/whatIfEngine.js';

describe('Local ML Engine, Multi-Agent Critic & Live Operations Control Center', () => {
  it('Local ML #1..#4 compute Holt-Winters forecast, Z-Score/MAD anomaly, Basket Lift & What-If elasticity', () => {
    const forecast = forecastIngredientDemand({
      ingredientCode: 'ING-01',
      ingredientName: 'Susu Segar',
      unit: 'ml',
      currentUsableQty: 18000,
      dailySeries: Array.from({ length: 14 }, (_, i) => ({
        dayIndex: i,
        qty: (1000 + i * 50) * (i % 7 >= 5 ? 1.3 : 1),
        isWeekend: i % 7 >= 5,
      })),
    });
    expect(forecast.forecastNext7DaysTotal).toBeGreaterThan(7000);
    expect(forecast.weekendMultiplier).toBeGreaterThan(1.1);
    expect(forecast.trendDirection).toBe('NAIK');

    const anomaly = detectMetricAnomaly('Omzet Harian', [
      1000000, 1020000, 980000, 1010000, 995000, 1005000, 420000,
    ]);
    expect(anomaly.severity).toBe('ANOMALY');
    expect(Math.abs(anomaly.zScore)).toBeGreaterThan(2.2);

    const rules = mineBasketAssociations({
      orders: [
        { items: [{ menuCode: 'M01' }, { menuCode: 'M04' }] },
        { items: [{ menuCode: 'M01' }, { menuCode: 'M04' }] },
        { items: [{ menuCode: 'M01' }, { menuCode: 'M03' }] },
        { items: [{ menuCode: 'M08' }] },
      ],
      menuNames: { M01: 'Kopi Aren', M04: 'Croissant', M03: 'Pudding', M08: 'Americano' },
      minCoOrders: 2,
    });
    expect(rules).toHaveLength(1);
    expect(rules[0]!.lift).toBeGreaterThan(1);

    const whatIf = simulateWhatIfMargin({
      menuName: 'Es Kopi Susu Aren',
      basePriceRp: 20000,
      baseHppRp: 11000,
      avgDailyQty: 80,
      isTrafficDriver: true,
      costShockPct: 20,
      priceChangePct: 10,
      channel: 'GOFOOD',
    });
    expect(whatIf.commissionRatePct).toBe(20);
    expect(whatIf.sensitivityCurve.length).toBeGreaterThan(5);
    expect(whatIf.simulated.breakevenPriceRp).toBeGreaterThan(whatIf.simulated.hppRp);
  });

  it('Finance & Risk Critic Agent detects & auto-revises cannibalization, margin floor & window capacity', async () => {
    const repo = new InMemoryStoreRepository();
    const { revisedPayload, audit } = await runCriticAuditAndRevise(
      repo,
      {
        headline: 'Test Critic Auto-Revision',
        businessSummary: 'Menguji revisi otomatis oleh Critic Agent.',
        upsellActions: [
          // Violation 1: MAIN_DRINK paired with MAIN_DRINK (should be removed)
          {
            anchorMenuCode: 'M01',
            upsellMenuCode: 'M02',
            title: 'Invalid Same-Category Upsell',
            promoPriceRp: 15000,
            maxQuota: 20,
            activeStartHour: 8,
            activeEndHour: 21,
          },
          // Violation 2 & 3: Below margin floor + narrow window for high quota
          {
            anchorMenuCode: 'M01',
            upsellMenuCode: 'M04',
            title: 'Underpriced Croissant',
            promoPriceRp: 2000,
            maxQuota: 40,
            activeStartHour: 14,
            activeEndHour: 17,
          },
        ],
      },
      {
        lastHourly: {
          anchorMenuCode: 'M01',
          avgDailyAnchorQty: 80,
          offpeakAnchorQtyDay: 12,
          windows: [],
        },
      }
    );

    expect(audit.verdict).toBe('REVISED_AND_PASS');
    expect(audit.revisionsApplied.length).toBeGreaterThanOrEqual(3);
    expect(revisedPayload.upsellActions).toHaveLength(1);
    expect(revisedPayload.upsellActions[0]!.upsellMenuCode).toBe('M04');
    expect(revisedPayload.upsellActions[0]!.promoPriceRp).toBeGreaterThan(2000);
    expect(revisedPayload.upsellActions[0]!.activeStartHour).toBe(8);
    expect(revisedPayload.upsellActions[0]!.activeEndHour).toBe(21);
  });

  it('Live Operations API lists ML telemetry, pauses/resumes live upsell rules, and runs What-If endpoint', async () => {
    const repo = new InMemoryStoreRepository();
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });

    await request(app).post('/api/presets/mode_2_overstock/load').expect(200);
    const trigger = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari',
      })
      .expect(202);

    const run = await request(app).get(`/api/agent/runs/${trigger.body.run_id}`).expect(200);
    // Critic audit step is logged in Agent Trace and attached to proposed_payload
    expect(run.body.trace.some((t: { toolName: string }) => t.toolName === 'critic_risk_audit')).toBe(
      true
    );
    expect(run.body.approval.proposed_payload.criticAudit.score).toBeGreaterThanOrEqual(80);

    await request(app)
      .post(`/api/agent/runs/${trigger.body.run_id}/decision`)
      .send({ decision: 'APPROVE', physical_stock_confirmed: 22 })
      .expect(200);

    const liveBefore = await request(app).get('/api/operations/live').expect(200);
    expect(liveBefore.body.ml_telemetry.forecasts.length).toBeGreaterThan(0);
    expect(liveBefore.body.upsell_rules.length).toBe(1);
    const upsellId = liveBefore.body.upsell_rules[0].id as string;

    // Pause upsell rule -> immediately hidden from storefront
    await request(app)
      .patch(`/api/operations/rules/upsell/${upsellId}`)
      .send({ status: 'PAUSED' })
      .expect(200);
    const shopPaused = await request(app).get('/api/storefront/config?simHour=15').expect(200);
    expect(shopPaused.body.active_upsells).toHaveLength(0);

    // Resume upsell rule -> visible again on storefront
    await request(app)
      .patch(`/api/operations/rules/upsell/${upsellId}`)
      .send({ status: 'ACTIVE' })
      .expect(200);
    const shopResumed = await request(app).get('/api/storefront/config?simHour=15').expect(200);
    expect(shopResumed.body.active_upsells).toHaveLength(1);

    // What-If multi-channel simulation endpoint
    const whatIfRes = await request(app)
      .post('/api/analytics/what-if')
      .send({
        menu_code: 'M01',
        cost_shock_pct: 20,
        price_change_pct: 10,
        channel: 'SHOPEEFOOD',
      })
      .expect(200);
    expect(whatIfRes.body.commissionRatePct).toBe(15);
    expect(whatIfRes.body.optimalPoint.priceRp).toBeGreaterThan(0);

    // PATRA-style PDFKit binary PDF stream
    const pdfRes = await request(app)
      .get('/api/evaluations/export/pdf')
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.headers['content-disposition']).toContain('Laporan-Eksekutif-NALARIS');
    const pdfBuf = pdfRes.body as Buffer;
    expect(pdfBuf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(pdfBuf.length).toBeGreaterThan(2000);
  });

  it('What-If baseline cache matches cold result, invalidates on price change, handles unknown menu, and matches client engine 100%', async () => {
    const repo = new InMemoryStoreRepository();
    invalidateWhatIfBaselineCache(repo.storeId);

    // Track getOrders call count to prove warm cache avoids re-fetching thousands of orders
    let getOrdersCalls = 0;
    const origGetOrders = repo.getOrders.bind(repo);
    repo.getOrders = async () => {
      getOrdersCalls += 1;
      return origGetOrders();
    };

    const coldRes = await runWhatIfForMenu(repo, {
      menuCode: 'M01',
      costShockPct: 60,
      priceChangePct: 0,
      channel: 'GOFOOD',
      voucherRp: 4800,
    });
    expect(coldRes).not.toBeNull();
    expect(getOrdersCalls).toBe(1);

    // Second call with brand-new never-seen slider values hits baseline cache (0 extra order reads)
    const warmRes = await runWhatIfForMenu(repo, {
      menuCode: 'M01',
      costShockPct: 60,
      priceChangePct: 0,
      channel: 'GOFOOD',
      voucherRp: 4800,
    });
    expect(warmRes).toEqual(coldRes);
    expect(getOrdersCalls).toBe(1);

    const warmNewValue = await runWhatIfForMenu(repo, {
      menuCode: 'M01',
      costShockPct: 35,
      priceChangePct: 10,
      channel: 'SHOPEEFOOD',
      voucherRp: 2500,
    });
    expect(warmNewValue).not.toBeNull();
    expect(getOrdersCalls).toBe(1);

    // Edge case 1: Parity check between backend src/shared and frontend client-side mirror
    const baselines = await getWhatIfBaselinesForStore(repo);
    const m01Base = baselines.find((b) => b.menuCode === 'M01')!;
    const clientRes = simulateWhatIfMarginLocal({
      menuName: m01Base.menuName,
      basePriceRp: m01Base.basePriceRp,
      baseHppRp: m01Base.baseHppRp,
      avgDailyQty: m01Base.avgDailyQty,
      isTrafficDriver: m01Base.isTrafficDriver,
      costShockPct: 35,
      priceChangePct: 10,
      channel: 'SHOPEEFOOD',
      voucherRp: 2500,
    });
    expect(clientRes).toEqual(warmNewValue);

    // Edge case 2: Unknown menu returns null safely
    const missingRes = await runWhatIfForMenu(repo, {
      menuCode: 'DOES_NOT_EXIST',
      costShockPct: 20,
      priceChangePct: 0,
      channel: 'DIRECT_WEB',
    });
    expect(missingRes).toBeNull();

    // Edge case 3: Cache invalidation refreshes baselines after ingredient cost changes
    const ingredients = await repo.getIngredients();
    const milk = ingredients.find((i) => i.code === 'ING-01')!;
    await repo.updateIngredient(milk.id, { currentUnitCostRp: milk.currentUnitCostRp + 10 });
    invalidateWhatIfBaselineCache(repo.storeId);

    const afterInvalidation = await runWhatIfForMenu(repo, {
      menuCode: 'M01',
      costShockPct: 60,
      priceChangePct: 0,
      channel: 'GOFOOD',
      voucherRp: 4800,
    });
    expect(getOrdersCalls).toBe(2);
    expect(afterInvalidation!.simulated.hppRp).toBeGreaterThan(coldRes!.simulated.hppRp);
  });

  it('buildSafeDatabaseUrl enforces safe Supabase pool limits and heavy endpoints query orders only once', async () => {
    const sessionUrl = buildSafeDatabaseUrl(
      'postgresql://user:pass@aws-0-eu-west-1.pooler.supabase.com:5432/postgres'
    );
    const parsedSession = new URL(sessionUrl);
    expect(parsedSession.searchParams.get('connection_limit')).toBe('5');
    expect(parsedSession.searchParams.get('pool_timeout')).toBe('20');
    expect(parsedSession.searchParams.get('pgbouncer')).toBeNull();

    const txUrl = buildSafeDatabaseUrl(
      'postgresql://user:pass@aws-0-eu-west-1.pooler.supabase.com:6543/postgres?connection_limit=3'
    );
    const parsedTx = new URL(txUrl);
    expect(parsedTx.searchParams.get('connection_limit')).toBe('3');
    expect(parsedTx.searchParams.get('pool_timeout')).toBe('20');
    expect(parsedTx.searchParams.get('pgbouncer')).toBe('true');

    expect(buildSafeDatabaseUrl('not-a-valid-url')).toBe('not-a-valid-url');

    const repo = new InMemoryStoreRepository();
    invalidateWhatIfBaselineCache(repo.storeId);
    let getOrdersCalls = 0;
    const origGetOrders = repo.getOrders.bind(repo);
    repo.getOrders = async () => {
      getOrdersCalls += 1;
      return origGetOrders();
    };
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });

    await request(app).get('/api/operations/live').expect(200);
    expect(getOrdersCalls).toBe(1);

    getOrdersCalls = 0;
    let summaryCalls = 0;
    const origSummary = repo.getOrderAnalyticsSummary.bind(repo);
    repo.getOrderAnalyticsSummary = async () => {
      summaryCalls += 1;
      return origSummary();
    };
    const overviewRes = await request(app).get('/api/dashboard/overview').expect(200);
    // Dashboard now aggregates via getOrderAnalyticsSummary() without pulling 14k+ raw order rows
    expect(getOrdersCalls).toBe(0);
    expect(summaryCalls).toBe(1);
    expect(overviewRes.body.kpis.total_orders_60d).toBeGreaterThan(0);
    expect(overviewRes.body.menu_matrix.items.length).toBeGreaterThan(0);
  });

  it('CachedStoreRepository deduplicates concurrent reads, invalidates on mutation, isolates tenants, and eliminates N+1 on /api/agent/runs', async () => {
    const raw = new InMemoryStoreRepository();
    const tenantA = await raw.createUserWithStore({
      email: 'a@example.com',
      passwordHash: 'hash',
      fullName: 'Owner A',
      storeName: 'Kafe A',
      storeSlug: 'kafe-a',
      businessType: 'COFFEE_SHOP',
    });
    const tenantB = await raw.createUserWithStore({
      email: 'b@example.com',
      passwordHash: 'hash',
      fullName: 'Owner B',
      storeName: 'Kafe B',
      storeSlug: 'kafe-b',
      businessType: 'COFFEE_SHOP',
    });

    let ordersReadA = 0;
    let ordersReadB = 0;
    let ingredientsReadA = 0;
    let ingredientsReadB = 0;
    let approvalSingleCalls = 0;
    let approvalBatchCalls = 0;

    const origRootSingle = raw.getApprovalByRunId.bind(raw);
    const origRootBatch = raw.getApprovalsByRunIds.bind(raw);
    raw.getApprovalByRunId = async (runId) => {
      approvalSingleCalls += 1;
      return origRootSingle(runId);
    };
    raw.getApprovalsByRunIds = async (runIds) => {
      approvalBatchCalls += 1;
      return origRootBatch(runIds);
    };

    const origForStore = raw.forStore.bind(raw);
    raw.forStore = (sid: string) => {
      const scoped = origForStore(sid);
      const origOrders = scoped.getOrders.bind(scoped);
      const origIngs = scoped.getIngredients.bind(scoped);
      const origSingle = scoped.getApprovalByRunId.bind(scoped);
      const origBatch = scoped.getApprovalsByRunIds.bind(scoped);
      scoped.getOrders = async () => {
        if (sid === tenantA.store.id) ordersReadA += 1;
        if (sid === tenantB.store.id) ordersReadB += 1;
        return origOrders();
      };
      scoped.getIngredients = async () => {
        if (sid === tenantA.store.id) ingredientsReadA += 1;
        if (sid === tenantB.store.id) ingredientsReadB += 1;
        return origIngs();
      };
      scoped.getApprovalByRunId = async (runId) => {
        approvalSingleCalls += 1;
        return origSingle(runId);
      };
      scoped.getApprovalsByRunIds = async (runIds) => {
        approvalBatchCalls += 1;
        return origBatch(runIds);
      };
      return scoped;
    };

    const cached = new CachedStoreRepository(raw, { ttlMs: 60_000 });
    const repoA = cached.forStore(tenantA.store.id);
    const repoB = cached.forStore(tenantB.store.id);

    // Normal: 3 parallel getOrders() on tenant A trigger only 1 underlying DB query (in-flight dedup)
    await Promise.all([repoA.getOrders(), repoA.getOrders(), repoA.getOrders()]);
    expect(ordersReadA).toBe(1);
    // Repeated read hits TTL cache
    await repoA.getOrders();
    expect(ordersReadA).toBe(1);

    // Seed ingredients for both tenants & verify multi-tenant cache isolation
    await repoA.createIngredient({
      name: 'Susu A',
      unit: 'ml',
      currentUnitCostRp: 20,
      defaultShelfLifeDay: 5,
      isCritical: true,
    });
    await repoB.createIngredient({
      name: 'Susu B',
      unit: 'ml',
      currentUnitCostRp: 25,
      defaultShelfLifeDay: 5,
      isCritical: true,
    });
    const listA1 = await repoA.getIngredients();
    const listB1 = await repoB.getIngredients();
    expect(ingredientsReadA).toBe(1);
    expect(ingredientsReadB).toBe(1);

    // Edge case 1: mutation on tenant A invalidates A only (tenant B stays cached)
    await repoA.updateIngredient(listA1[0]!.id, { currentUnitCostRp: 30 });
    const listA2 = await repoA.getIngredients();
    const listB2 = await repoB.getIngredients();
    expect(listA2[0]!.currentUnitCostRp).toBe(30);
    expect(listB2[0]!.currentUnitCostRp).toBe(listB1[0]!.currentUnitCostRp);
    expect(ingredientsReadA).toBe(2);
    expect(ingredientsReadB).toBe(1);

    // Edge case 2: GET /api/agent/runs uses batch getApprovalsByRunIds (0 single N+1 lookups)
    const app = createApp({ repo: cached, orchestratorOptions: { geminiClient: null } });
    await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'PRESET_MODE_1', trigger_text: 'Harga susu naik jadi Rp24.000/L' })
      .expect(202);
    await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'PRESET_MODE_2', trigger_text: 'Susu segar kelebihan 6 liter' })
      .expect(202);

    approvalSingleCalls = 0;
    approvalBatchCalls = 0;
    const runsRes = await request(app).get('/api/agent/runs').expect(200);
    expect(runsRes.body.runs.length).toBeGreaterThanOrEqual(2);
    expect(approvalSingleCalls).toBe(0);
    expect(approvalBatchCalls).toBe(1);
    // Also returns latest_run_detail in the same single round-trip (no client waterfall)
    expect(runsRes.body.latest_run_detail).not.toBeNull();
    expect(runsRes.body.latest_run_detail.run_id).toBe(runsRes.body.runs[0].run_id);
    expect(runsRes.body.latest_run_detail.trace.length).toBeGreaterThan(0);

    // Repeating GET /api/agent/runs hits CachedStoreRepository for approvals batch
    await request(app).get('/api/agent/runs').expect(200);
    expect(approvalBatchCalls).toBe(1);

    // Edge case 3: Empty store (0 orders) returns clean default summary
    const emptyTenant = await raw.createUserWithStore({
      email: 'empty@example.com',
      passwordHash: 'hash',
      fullName: 'Empty Owner',
      storeName: 'Kafe Kosong',
      storeSlug: 'kafe-kosong',
      businessType: 'CUSTOM',
    });
    const emptySummary = await cached.forStore(emptyTenant.store.id).getOrderAnalyticsSummary();
    expect(emptySummary).toEqual({
      totalOrders: 0,
      totalNewCustOrders: 0,
      daySpan: 60,
      byMenu: {},
    });
  });

  it('Auto-Tuned Holt 80/20 optimizes (alpha, beta) with MAPE/RMSE and handles short series safely', () => {
    // 60-day upward trending series with weekend spike
    const sixtyDays = Array.from({ length: 60 }, (_, i) => ({
      dayIndex: i,
      qty: (1200 + i * 25) * (i % 7 >= 5 ? 1.25 : 1),
      isWeekend: i % 7 >= 5,
    }));
    const tuned = forecastIngredientDemand({
      ingredientCode: 'ING-01',
      ingredientName: 'Susu Segar',
      unit: 'ml',
      currentUsableQty: 20000,
      dailySeries: sixtyDays,
    });
    expect(tuned.isAutoTuned).toBe(true);
    expect(tuned.trainingDays).toBe(60);
    expect(tuned.validationSampleDays).toBeGreaterThanOrEqual(3);
    expect([0.15, 0.25, 0.35, 0.5, 0.65]).toContain(tuned.tunedAlpha);
    expect([0.05, 0.15, 0.25, 0.35]).toContain(tuned.tunedBeta);
    expect(tuned.validationMapePct).not.toBeNull();
    expect(tuned.validationMapePct!).toBeGreaterThanOrEqual(0);
    expect(tuned.validationRmse).not.toBeNull();
    expect(tuned.naiveBaselineMapePct).not.toBeNull();

    // Short series (< 10 days) falls back gracefully without auto-tuning error
    const shortSeries = Array.from({ length: 5 }, (_, i) => ({
      dayIndex: i,
      qty: 500,
      isWeekend: false,
    }));
    const fallback = forecastIngredientDemand({
      ingredientCode: 'ING-02',
      ingredientName: 'Kopi',
      unit: 'g',
      currentUsableQty: 3000,
      dailySeries: shortSeries,
    });
    expect(fallback.isAutoTuned).toBe(false);
    expect(fallback.validationMapePct).toBeNull();
    expect(fallback.validationRmse).toBeNull();
    expect(fallback.trainingDays).toBe(5);
  });

  it('Post-approval evaluation is computed from real orders inside the Hari+3 window', async () => {
    const repo = new InMemoryStoreRepository();
    const { store } = await repo.createUserWithStore({
      email: 'bakery-eval@example.com',
      passwordHash: 'hash',
      fullName: 'Owner Bakery',
      storeName: 'Roti Wangi Test',
      storeSlug: 'roti-wangi-test',
      businessType: 'BAKERY_PASTRY',
      includeStarterCatalog: true,
    });
    const scoped = repo.forStore(store.id);
    const menus = await scoped.getMenus();
    const m0 = menus[0]!;
    const m1 = menus[1]!;
    const run = await scoped.createAgentRun({
      mode: 'MODE_2_OVERSTOCK',
      triggerType: 'PRESET_MODE_2',
      triggerText: 'Croissant dough berlebih',
    });
    const approval = await scoped.createStagedApproval({
      runId: run.id,
      proposedPayload: {
        headline: 'Promo Roti',
        businessSummary: 'Ringkasan',
        upsellActions: [
          {
            anchorMenuCode: m0.code,
            upsellMenuCode: m1.code,
            title: `Tambah ${m1.name}`,
            promoPriceRp: 12000,
            maxQuota: 20,
            activeStartHour: 8,
            activeEndHour: 21,
          },
        ],
      },
      rejectedCandidates: [],
      projection: {
        mode: 'MODE_2_OVERSTOCK',
        anchorQtyPerDay: 40,
        surplusMl: 20,
        maxQuota: 20,
        wasteBeforeRp: 150000,
        beforeNetProfitRp: 500000,
        scenarios: [
          { key: 'CONSERVATIVE', label: 'Konservatif', conversionRatePct: 10, soldPortions: 4, ingredientSavedMl: 4, remainingWasteMl: 16, remainingWasteRp: 120000, afterNetProfitRp: 520000, deltaVsBeforeRp: 20000 },
          { key: 'MODERATE', label: 'Moderat', conversionRatePct: 20, soldPortions: 8, ingredientSavedMl: 8, remainingWasteMl: 12, remainingWasteRp: 90000, afterNetProfitRp: 540000, deltaVsBeforeRp: 40000 },
          { key: 'OPTIMISTIC', label: 'Optimis', conversionRatePct: 40, soldPortions: 16, ingredientSavedMl: 16, remainingWasteMl: 4, remainingWasteRp: 30000, afterNetProfitRp: 580000, deltaVsBeforeRp: 80000 },
        ],
      },
      targetIngredientCode: 'ING-01',
      proposedMaxQuota: 20,
    });

    const decidedAt = new Date('2026-03-10T03:00:00.000Z');
    const now = new Date(decidedAt.getTime() + 36 * 3_600_000); // 1,5 hari setelah keputusan
    const decided = { ...approval, status: 'APPROVED' as const, decidedAt };
    const ingredients = await scoped.getIngredients();
    const targetIng = ingredients.find((i) => i.code === 'ING-01') ?? ingredients[0]!;
    const regular = menus.find((m) => m.code !== m0.code && m.code !== m1.code)!;
    const mkOrder = (id: string, at: Date, items: { menu: typeof m0; qty: number; price?: number }[]) => ({
      id,
      receiptId: id,
      salesChannel: 'DIRECT_WEB' as const,
      channelCommissionRate: 0,
      isNewCustomer: false,
      totalNetRp: 0,
      totalDiscountRp: 0,
      orderedAt: at,
      items: items.map(({ menu, qty, price }) => ({
        menuId: menu.id,
        menuCode: menu.code,
        qty,
        unitPriceRp: price ?? menu.basePriceRp,
        unitDiscountRp: 0,
        unitHppSnapshotRp: Math.round(menu.basePriceRp * 0.4),
      })),
    });
    const hoursAfter = (h: number) => new Date(decidedAt.getTime() + h * 3_600_000);
    const daysBefore = (d: number) => new Date(decidedAt.getTime() - d * 86_400_000);
    const orders = [
      // 7 hari sebelum: 14 porsi menu reguler (2/hari)
      ...Array.from({ length: 7 }, (_, i) => mkOrder(`b${i}`, daysBefore(i + 1), [{ menu: regular, qty: 2 }])),
      // sesudah: 4 pesanan menu jangkar, 1 mengambil upsell harga promo
      mkOrder('a1', hoursAfter(2), [{ menu: m0, qty: 1 }, { menu: m1, qty: 1, price: 12000 }]),
      mkOrder('a2', hoursAfter(5), [{ menu: m0, qty: 1 }]),
      mkOrder('a3', hoursAfter(9), [{ menu: m0, qty: 1 }, { menu: regular, qty: 3 }]),
      mkOrder('a4', hoursAfter(20), [{ menu: m0, qty: 1 }]),
      // di luar jendela (sebelum keputusan) tidak boleh dihitung sebagai konversi
      mkOrder('x1', daysBefore(0.5), [{ menu: m0, qty: 1 }, { menu: m1, qty: 1, price: 12000 }]),
    ];
    const upsellRules = [
      {
        id: 'ups_1',
        approvalId: approval.id,
        anchorMenuId: m0.id,
        anchorMenuCode: m0.code,
        upsellMenuId: m1.id,
        upsellMenuCode: m1.code,
        upsellMenuName: m1.name,
        title: 'Uji',
        promoPriceRp: 12000,
        maxQuota: 20,
        usedQuota: 2,
        activeStartHour: 8,
        activeEndHour: 21,
        status: 'ACTIVE' as const,
        createdAt: decidedAt,
      },
    ];

    const report = buildPostApprovalEvaluation(
      { ...decided, targetIngredientCode: targetIng.code },
      { menus, ingredients, orders, upsellRules, now }
    );

    expect(report.isSimulation).toBe(false);
    expect(report.isFinal).toBe(false);
    expect(report.ordersInWindow).toBe(4);
    expect(report.upsellTakenCount).toBe(1);
    expect(report.upsellConversionActualPct).toBe(25); // 1 dari 4 pesanan jangkar
    // menu reguler: 2 porsi/hari sebelum, 3 porsi dalam 1,5 hari sesudah = 2 porsi/hari
    expect(report.regularSalesChangePct).toBe(0);
    expect(report.antiCannibalizationStatus).toBe('AMAN');
    expect(report.antiCannibalizationNote).toContain(m1.name);
    expect(report.blendedMarginPct).not.toBeNull();
    expect(report.metrics.every((m) => m.actual.length > 0)).toBe(true);

    // Tanpa transaksi sesudah keputusan: tidak ada angka karangan
    const empty = buildPostApprovalEvaluation(decided, {
      menus,
      ingredients,
      orders: orders.filter((o) => o.id.startsWith('b')),
      upsellRules,
      now,
    });
    expect(empty.upsellConversionActualPct).toBeNull();
    expect(empty.blendedMarginPct).toBeNull();
    expect(empty.antiCannibalizationStatus).toBe('BELUM_CUKUP_DATA');
    expect(empty.metrics.some((m) => m.status === 'NO_DATA')).toBe(true);
  });

  it('Hardening: rate limiter returns 429 and AUTH_SECRET is enforced in production', async () => {
    const repo = new InMemoryStoreRepository();
    const app = createApp({ repo, enableRateLimit: true, orchestratorOptions: { geminiClient: null } });

    // Send 15 allowed POST /api/agent/runs requests, 16th must return 429 RATE_LIMITED
    for (let i = 0; i < 15; i += 1) {
      await request(app)
        .post('/api/agent/runs')
        .send({ trigger_type: 'FREE_TEXT', trigger_text: 'cek stok susu' })
        .expect(202);
    }
    const blocked = await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'cek stok susu' })
      .expect(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(blocked.headers['retry-after']).toBeDefined();

    // AUTH_SECRET production guard
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSecret = process.env.AUTH_SECRET;
    try {
      process.env.NODE_ENV = 'production';
      delete process.env.AUTH_SECRET;
      expect(() =>
        signToken({ userId: 'u1', storeId: 's1', email: 'a@b.com' })
      ).toThrow(/AUTH_SECRET/);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevSecret !== undefined) process.env.AUTH_SECRET = prevSecret;
      else delete process.env.AUTH_SECRET;
    }
  });

  it('Unit-safe physical stock check validates pcs ingredients without dividing by 1000', async () => {
    const repo = new InMemoryStoreRepository();
    const run = await repo.createAgentRun({
      mode: 'MODE_2_OVERSTOCK',
      triggerType: 'PRESET_MODE_2',
      triggerText: 'Croissant dough surplus',
    });
    await repo.createStagedApproval({
      runId: run.id,
      proposedPayload: { headline: 'Promo Croissant', businessSummary: 'Test', upsellActions: [] },
      rejectedCandidates: [],
      projection: {
        mode: 'MODE_2_OVERSTOCK',
        anchorQtyPerDay: 20,
        surplusMl: 10,
        maxQuota: 10,
        wasteBeforeRp: 75000,
        beforeNetProfitRp: 200000,
        scenarios: [
          { key: 'CONSERVATIVE', label: 'Konservatif', conversionRatePct: 10, soldPortions: 2, ingredientSavedMl: 2, remainingWasteMl: 8, remainingWasteRp: 60000, afterNetProfitRp: 210000, deltaVsBeforeRp: 10000 },
          { key: 'MODERATE', label: 'Moderat', conversionRatePct: 20, soldPortions: 4, ingredientSavedMl: 4, remainingWasteMl: 6, remainingWasteRp: 45000, afterNetProfitRp: 220000, deltaVsBeforeRp: 20000 },
          { key: 'OPTIMISTIC', label: 'Optimis', conversionRatePct: 40, soldPortions: 8, ingredientSavedMl: 8, remainingWasteMl: 2, remainingWasteRp: 15000, afterNetProfitRp: 240000, deltaVsBeforeRp: 40000 },
        ],
      },
      targetIngredientCode: 'ING-07',
      proposedMaxQuota: 10,
    });

    // If mistakenly divided by 1000, 1 pcs would falsely pass; with raw pcs check, small stock below daily usage must reject
    await expect(
      repo.applyHitlDecision({
        runId: run.id,
        decision: 'APPROVE',
        physicalStockConfirmed: 1,
      })
    ).rejects.toThrow(/Stok fisik/);
  });
});
