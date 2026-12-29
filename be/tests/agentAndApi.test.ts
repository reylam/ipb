import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import {
  clearModelCooldowns,
  createGenerateContentClient,
  DEFAULT_GEMINI_MODEL,
  detectModeFromTrigger,
  extractMenuExclusionsFromReasons,
  extractSpikedTargets,
  getActiveModelCooldowns,
  resolveGeminiModel,
  type GeminiClientLike,
} from '../src/agent/orchestrator.js';
import { InMemoryStoreRepository } from '../src/repositories/inMemoryRepository.js';

describe('Agent Behavior, Token Audit, HITL, Watchdog & Edge Cases', () => {
  let repo: InMemoryStoreRepository;

  beforeEach(() => {
    repo = new InMemoryStoreRepository();
    clearModelCooldowns();
  });

  it('TC-TRIG-01 & TC-ECON-02: Proactive Anomaly Watchdog mendeteksi Mode 2 (22 L, surplus 6 L) & Mode 1 (CM 3,95%)', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });

    await request(app)
      .post('/api/presets/mode_2_overstock/load')
      .send({ clear_feedback_memory: true })
      .expect(200);

    const over2 = await request(app).get('/api/dashboard/overview').expect(200);
    const overstockAnomaly = over2.body.anomalies.find(
      (a: { code: string }) => a.code === 'OVERSTOCK_DOI_GT_DTE'
    );
    expect(overstockAnomaly).toBeDefined();
    expect(overstockAnomaly.metrics.surplusL).toBe(6);
    expect(overstockAnomaly.metrics.surplusRp).toBe(120000);

    await request(app)
      .post('/api/presets/mode_1_cost_spike/load')
      .send({ clear_feedback_memory: true })
      .expect(200);

    const over1 = await request(app).get('/api/dashboard/overview').expect(200);
    const leakAnomaly = over1.body.anomalies.find(
      (a: { code: string }) => a.code === 'COST_SPIKE_TRAFFIC_DRIVER'
    );
    expect(leakAnomaly).toBeDefined();
    expect(leakAnomaly.metrics.cmRp).toBe(600);
    expect(leakAnomaly.metrics.cmPct).toBe(3.95);
  });

  it('TC-AGNT-01..03, TC-AGNT-05 & TC-TOK-02: Mode 1 Traffic Driver & Mode 2 Overstock mematuhi anti-kanibalisasi, Guardrail 4 & <= 2.500 token', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });

    // Mode 1 Cost-Spike
    await request(app).post('/api/presets/mode_1_cost_spike/load').expect(200);
    const trigger1 = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_1',
        trigger_text: 'Harga susu naik jadi Rp24.000/L',
      })
      .expect(202);

    const run1 = await request(app)
      .get(`/api/agent/runs/${trigger1.body.run_id}`)
      .expect(200);
    expect(run1.body.status).toBe('PENDING_APPROVAL');
    expect(run1.body.tokens.tool_output_tokens).toBeLessThanOrEqual(2500);
    const rejected1 = run1.body.approval.rejected_candidates.map(
      (r: { code: string; reason: string }) => `${r.code}:${r.reason}`
    );
    expect(rejected1).toContain('M06:USES_SPIKED_INGREDIENT');
    expect(rejected1).toContain('M07:SAME_CATEGORY_MAIN_DRINK');
    expect(rejected1).toContain('M12:HIGH_BASELINE_ATTACH_RATE');
    expect(run1.body.approval.proposed_payload.promoAction.activeStartHour).toBe(14);
    expect(run1.body.approval.proposed_payload.promoAction.activeEndHour).toBe(17);

    // Mode 2 Overstock Clearance (Full 12-menu dataset: 16 L usage, 22 L stock => surplus 6 L, delta +Rp112k)
    await request(app)
      .post('/api/presets/mode_2_overstock/load')
      .send({ clear_feedback_memory: true })
      .expect(200);
    const trigger2 = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter dan DTE 1 hari',
      })
      .expect(202);

    const run2 = await request(app)
      .get(`/api/agent/runs/${trigger2.body.run_id}`)
      .expect(200);
    expect(run2.body.tokens.tool_output_tokens).toBeLessThanOrEqual(2500);
    const proj = run2.body.approval.projection;
    expect(proj.maxQuota).toBe(40);
    expect(proj.scenarios[0].deltaVsBeforeRp).toBe(28000);
    expect(proj.scenarios[1].deltaVsBeforeRp).toBe(56000);
    expect(proj.scenarios[2].deltaVsBeforeRp).toBe(112000);
    expect(proj.scenarios[2].wasteReductionPct).toBe(80);
    // Window expanded to ALL_DAY (08-21) because off-peak capacity (12) < max_quota (40)
    expect(run2.body.approval.proposed_payload.upsellActions[0].activeStartHour).toBe(8);
    expect(run2.body.approval.proposed_payload.upsellActions[0].activeEndHour).toBe(21);
    const rejected2 = run2.body.approval.rejected_candidates.map(
      (r: { code: string; reason: string }) => `${r.code}:${r.reason}`
    );
    expect(rejected2).toContain('M02:SAME_CATEGORY_MAIN_DRINK');
  });

  it('TC-AGNT-04: Cabang non-Traffic Driver (French Fries) berhenti TANPA memanggil find_upsell_candidates', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });

    const trigger = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'FREE_TEXT',
        trigger_text: 'Harga kentang beku naik 40% berdampak ke French Fries',
      })
      .expect(202);

    const run = await request(app)
      .get(`/api/agent/runs/${trigger.body.run_id}`)
      .expect(200);
    const toolNames = run.body.trace.map((t: { toolName: string }) => t.toolName);
    expect(toolNames).not.toContain('find_upsell_candidates');
    expect(run.body.approval.projection.isTrafficDriver).toBe(false);
  });

  it('TC-AGNT-06 & TC-HITL-03: Reject aman (0 mutasi Storefront), Re-plan & Cross-Run Feedback Memory', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    await request(app).post('/api/presets/mode_1_cost_spike/load').expect(200);

    const beforeShop = await request(app)
      .get('/api/storefront/config?simHour=15')
      .expect(200);
    expect(beforeShop.body.active_upsells).toHaveLength(0);

    const trigger = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_1',
        trigger_text: 'Harga susu naik jadi Rp24.000/L',
      })
      .expect(202);

    // Reject with reason excluding Butter Croissant (M04) and trigger replan
    const rejectRes = await request(app)
      .post(`/api/agent/runs/${trigger.body.run_id}/decision`)
      .send({
        decision: 'REJECT',
        rejection_reason: 'Jangan rekomendasikan Butter Croissant karena supplier kosong',
        trigger_replan: true,
        excluded_menu_codes: ['M04'],
      })
      .expect(200);

    expect(rejectRes.body.status).toBe('REJECTED');
    expect(rejectRes.body.replan_run_id).toBeTruthy();

    // Storefront MUST NOT have activated any upsell rule
    const afterRejectShop = await request(app)
      .get('/api/storefront/config?simHour=15')
      .expect(200);
    expect(afterRejectShop.body.active_upsells).toHaveLength(0);

    // Re-plan links parent_run_id and switches away from M04 to M05 (Extra Espresso Shot)
    const replan = await request(app)
      .get(`/api/agent/runs/${rejectRes.body.replan_run_id}`)
      .expect(200);
    expect(replan.body.parent_run_id).toBe(trigger.body.run_id);
    expect(replan.body.approval.proposed_payload.upsellActions[0].upsellMenuCode).toBe('M05');

    // Cross-run feedback memory persists into a brand-new run
    const nextRunTrigger = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'FREE_TEXT',
        trigger_text: 'Harga susu naik jadi Rp24.000/L',
      })
      .expect(202);
    const nextRun = await request(app)
      .get(`/api/agent/runs/${nextRunTrigger.body.run_id}`)
      .expect(200);
    expect(nextRun.body.approval.proposed_payload.upsellActions[0].upsellMenuCode).toBe('M05');

    // Reset with clear_feedback_memory wipes memory cleanly
    await request(app)
      .post('/api/presets/mode_1_cost_spike/load')
      .send({ clear_feedback_memory: true })
      .expect(200);
    const cleanTrigger = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_1',
        trigger_text: 'Harga susu naik jadi Rp24.000/L',
      })
      .expect(202);
    const cleanRun = await request(app)
      .get(`/api/agent/runs/${cleanTrigger.body.run_id}`)
      .expect(200);
    expect(cleanRun.body.approval.proposed_payload.upsellActions[0].upsellMenuCode).toBe('M04');
  });

  it('TC-AGNT-07: Read-Only Quick Inquiry (P2) tidak membuat approval_requests & tolak di luar domain', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });

    const q1 = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'FREE_TEXT',
        trigger_text: 'Stok susu hari ini berapa?',
      })
      .expect(202);
    const r1 = await request(app).get(`/api/agent/runs/${q1.body.run_id}`).expect(200);
    expect(r1.body.mode).toBe('MODE_3_READONLY_QUERY');
    expect(r1.body.status).toBe('COMPLETED_READONLY');
    expect(r1.body.approval).toBeNull();

    const q2 = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'FREE_TEXT',
        trigger_text: 'Berapa harga bitcoin besok?',
      })
      .expect(202);
    const r2 = await request(app).get(`/api/agent/runs/${q2.body.run_id}`).expect(200);
    expect(r2.body.status).toBe('COMPLETED_READONLY');
    expect(r2.body.summary_text).toContain('Maaf');
  });

  it('TC-HITL-01, TC-HITL-02, TC-HITL-04, TC-EDGE-01 & TC-EDGE-05: Approve, Modify, Stok 0 (409), Race Condition Kuota & Evaluasi Hari+3', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    await request(app)
      .post('/api/presets/mode_2_overstock/load')
      .send({ clear_feedback_memory: true })
      .expect(200);

    const trigger = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari',
      })
      .expect(202);

    // Physical stock 0 MUST block approval (409)
    await request(app)
      .post(`/api/agent/runs/${trigger.body.run_id}/decision`)
      .send({
        decision: 'APPROVE',
        physical_stock_confirmed: 0,
      })
      .expect(409);

    // Modify quota 40 -> 25 and Approve
    const mod = await request(app)
      .post(`/api/agent/runs/${trigger.body.run_id}/decision`)
      .send({
        decision: 'MODIFY_APPROVE',
        physical_stock_confirmed: 22.0,
        modified_max_quota: 25,
      })
      .expect(200);
    expect(mod.body.status).toBe('MODIFIED_APPROVED');
    expect(mod.body.proposed_max_quota).toBe(40);
    expect(mod.body.modified_max_quota).toBe(25);

    const shopBefore = await request(app)
      .get('/api/storefront/config?simHour=15')
      .expect(200);
    expect(shopBefore.body.active_upsells).toHaveLength(1);
    const ruleId = shopBefore.body.active_upsells[0].id as string;
    expect(shopBefore.body.active_upsells[0].remaining_quota).toBe(25);

    // Race condition: jump used_quota to 24 (1 left), fire 2 parallel checkouts
    repo.setUpsellUsedQuota(ruleId, 24);
    const [c1, c2] = await Promise.all([
      request(app).post('/api/storefront/checkout').send({
        sim_hour: 15,
        items: [{ menu_code: 'M01', qty: 1 }],
        accepted_upsell_rule_id: ruleId,
      }),
      request(app).post('/api/storefront/checkout').send({
        sim_hour: 15,
        items: [{ menu_code: 'M01', qty: 1 }],
        accepted_upsell_rule_id: ruleId,
      }),
    ]);

    const statuses = [c1.status, c2.status].sort();
    expect(statuses).toEqual([201, 409]);

    // Exhausted upsell MUST disappear from Storefront
    const shopExhausted = await request(app)
      .get('/api/storefront/config?simHour=15')
      .expect(200);
    expect(shopExhausted.body.active_upsells).toHaveLength(0);

    // Day+3 Simulation evaluation stamped clearly + list endpoint
    const runsList = await request(app).get('/api/agent/runs').expect(200);
    expect(runsList.body.runs.length).toBeGreaterThanOrEqual(1);
    expect(runsList.body.runs[0].run_id).toBe(trigger.body.run_id);

    const evalList = await request(app).get('/api/evaluations').expect(200);
    expect(evalList.body.evaluations.length).toBeGreaterThanOrEqual(1);
    expect(evalList.body.evaluations[0].approval_id).toBe(mod.body.approval_id);

    const evalRes = await request(app)
      .get(`/api/evaluations/${mod.body.approval_id}`)
      .expect(200);
    expect(evalRes.body.is_simulation).toBe(false);
    expect(evalRes.body.banner_label).toContain('Data transaksi nyata');
  });

  it('TC-EDGE-02: Simulasi jam Storefront mengaktifkan promo jam sepi hanya pada 14-17 WIB', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    await request(app).post('/api/presets/mode_1_cost_spike/load').expect(200);

    const trigger = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_1',
        trigger_text: 'Harga susu naik jadi Rp24.000/L',
      })
      .expect(202);
    await request(app)
      .post(`/api/agent/runs/${trigger.body.run_id}/decision`)
      .send({ decision: 'APPROVE' })
      .expect(200);

    const offpeak = await request(app).get('/api/storefront/config?simHour=15').expect(200);
    const m01Off = offpeak.body.menus.find((m: { code: string }) => m.code === 'M01');
    expect(m01Off.effective_price_rp).toBe(15200);
    expect(offpeak.body.active_upsells.length).toBeGreaterThan(0);

    const peak = await request(app).get('/api/storefront/config?simHour=9').expect(200);
    const m01Peak = peak.body.menus.find((m: { code: string }) => m.code === 'M01');
    expect(m01Peak.effective_price_rp).toBe(20000);
    expect(peak.body.active_upsells).toHaveLength(0);
  });

  it('TC-EDGE-03, TC-EDGE-04 & TC-TOK-01: Retry 2x + Fallback saat Gemini 429, validasi 400, & 0 transaksi mentah di prompt', async () => {
    let calls = 0;
    const capturedPrompts: string[] = [];
    const failingGemini: GeminiClientLike = {
      async createInteraction(params) {
        calls += 1;
        capturedPrompts.push(JSON.stringify(params.input));
        throw new Error('HTTP_429_RATE_LIMITED');
      },
    };

    const app = createApp({
      repo,
      orchestratorOptions: {
        geminiClient: failingGemini,
        maxRetries: 2,
        retryBaseDelayMs: 5,
        timeoutMs: 200,
      },
    });

    // Validation rejects empty & negative price WITHOUT calling Gemini
    await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: '   ' })
      .expect(400);
    await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'Harga susu Rp -5000' })
      .expect(400);
    expect(calls).toBe(0);

    // 429 triggers 1 initial + 2 retries = 3 attempts, then deterministic safe fallback
    const trigger = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari',
      })
      .expect(202);
    expect(calls).toBe(3);
    // Zero raw transaction receipts leaked to LLM prompt
    expect(capturedPrompts.every((p) => !p.includes('KRR-60D-'))).toBe(true);

    const run = await request(app).get(`/api/agent/runs/${trigger.body.run_id}`).expect(200);
    expect(run.body.used_fallback).toBe(true);
    expect(run.body.status).toBe('PENDING_APPROVAL');
  });

  it('TC-EDGE-06: FEFO Auto-Deduction saat Checkout memotong 300 ml tanpa menyentuh EXPIRED_BLOCKED', async () => {
    const now = new Date();
    repo.replaceBatchesForIngredient('ING-01', [
      { id: 'bat_a', ingredientId: 'ing_01', ingredientCode: 'ING-01', batchCode: 'A-EXP', remainingQty: 500, expiresAt: new Date(now.getTime() - 86400000), status: 'EXPIRED_BLOCKED' },
      { id: 'bat_b', ingredientId: 'ing_01', ingredientCode: 'ING-01', batchCode: 'B-DTE1', remainingQty: 200, expiresAt: new Date(now.getTime() + 86400000), status: 'AVAILABLE' },
      { id: 'bat_c', ingredientId: 'ing_01', ingredientCode: 'ING-01', batchCode: 'C-DTE4', remainingQty: 1000, expiresAt: new Date(now.getTime() + 4 * 86400000), status: 'AVAILABLE' },
    ]);

    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    // 1x M01 (150 ml) + 1x M03 (150 ml) = 300 ml fresh milk
    const res = await request(app)
      .post('/api/storefront/checkout')
      .send({
        sim_hour: 15,
        items: [
          { menu_code: 'M01', qty: 1 },
          { menu_code: 'M03', qty: 1 },
        ],
      })
      .expect(201);

    const milkDeduct = res.body.deducted_ingredients.find(
      (d: { ingredientCode: string }) => d.ingredientCode === 'ING-01'
    );
    expect(milkDeduct.deductedQty).toBe(300);

    const after = await repo.getBatches('ING-01');
    const a = after.find((b) => b.batchCode === 'A-EXP')!;
    const b = after.find((b) => b.batchCode === 'B-DTE1')!;
    const c = after.find((b) => b.batchCode === 'C-DTE4')!;
    expect(a.remainingQty).toBe(500);
    expect(a.status).toBe('EXPIRED_BLOCKED');
    expect(b.remainingQty).toBe(0);
    expect(b.status).toBe('DEPLETED');
    expect(c.remainingQty).toBe(900);
    expect(c.status).toBe('AVAILABLE');
  });

  it('Real @google/genai generateContent adapter executes multi-turn function calling without fallback', async () => {
    let turn = 0;
    const geminiAdapter = createGenerateContentClient(async (args) => {
      turn += 1;
      expect(args.config.tools[0]?.functionDeclarations.length).toBe(7);
      if (turn === 1) {
        return {
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  {
                    functionCall: {
                      id: 'call_1',
                      name: 'scan_inventory_radar',
                      args: { only_overstock: false },
                    },
                  },
                ],
              },
            },
          ],
          functionCalls: [
            { id: 'call_1', name: 'scan_inventory_radar', args: { only_overstock: false } },
          ],
          usageMetadata: { promptTokenCount: 120, candidatesTokenCount: 25 },
        };
      }
      return {
        text: 'Stok bahan sudah diperiksa melalui tool deterministik.',
        usageMetadata: { promptTokenCount: 180, candidatesTokenCount: 30 },
      };
    });

    const app = createApp({
      repo,
      orchestratorOptions: { geminiClient: geminiAdapter, model: 'gemini-2.5-flash' },
    });

    const trigger = await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'Stok susu hari ini berapa?' })
      .expect(202);

    const run = await request(app).get(`/api/agent/runs/${trigger.body.run_id}`).expect(200);
    expect(run.body.used_fallback).toBe(false);
    expect(run.body.status).toBe('COMPLETED_READONLY');
    expect(run.body.trace).toHaveLength(1);
    expect(run.body.trace[0].toolName).toBe('scan_inventory_radar');
    expect(run.body.tokens.llm_input_tokens).toBe(300);
    expect(run.body.summary_text).toContain('tool deterministik');
  });

  it('FULL_STORE_AUDIT decomposes tasks, drafts restock PO, imports POS CSV, and dispatches SSRF-safe webhook', async () => {
    const dispatched: { url: string; body: Record<string, unknown> }[] = [];
    const mockWebhookFetch: typeof fetch = async (input, init) => {
      dispatched.push({
        url: String(input),
        body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
      });
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };

    const app = createApp({
      repo,
      orchestratorOptions: { geminiClient: null },
      webhookFetch: mockWebhookFetch,
    });

    // 1. POS CSV file ingestion
    const csv = [
      'receipt_id,menu_code,qty,ordered_at,is_new_customer,sales_channel',
      'POS-CSV-01,M01,2,2026-12-20T08:00:00.000Z,true,DIRECT_WEB',
      'POS-CSV-01,M04,1,2026-12-20T08:00:00.000Z,true,DIRECT_WEB',
      'POS-CSV-02,UNKNOWN_MENU,1,2026-12-20T09:00:00.000Z,false,GOFOOD',
    ].join('\n');

    const csvRes = await request(app)
      .post('/api/catalog/orders/import-csv')
      .send({ csv_text: csv })
      .expect(201);
    expect(csvRes.body.imported_orders).toBe(1);
    expect(csvRes.body.imported_items).toBe(3);
    expect(csvRes.body.unmatched_menus).toContain('UNKNOWN_MENU');

    // Duplicate receipt skipped
    const csvDup = await request(app)
      .post('/api/catalog/orders/import-csv')
      .send({ csv_text: csv })
      .expect(201);
    expect(csvDup.body.imported_orders).toBe(0);
    expect(csvDup.body.skipped_receipts).toBe(1);

    // 2. FULL_STORE_AUDIT triggers draft_restock_order + staged HITL plan
    await request(app).post('/api/presets/mode_2_overstock/load').expect(200);
    const audit = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'FULL_STORE_AUDIT',
        trigger_text: 'Audit menyeluruh toko',
      })
      .expect(202);

    const run = await request(app).get(`/api/agent/runs/${audit.body.run_id}`).expect(200);
    const toolNames = run.body.trace.map((t: { toolName: string }) => t.toolName);
    expect(toolNames).toContain('draft_restock_order');
    expect(run.body.approval.proposed_payload.purchaseOrderDraft).toBeDefined();
    expect(run.body.approval.proposed_payload.purchaseOrderDraft.recommendedOrderQty).toBeGreaterThan(0);

    // 3. Approve with SSRF-blocked localhost URL -> rejected cleanly by webhook guard without throwing 500
    const blockedRes = await request(app)
      .post(`/api/agent/runs/${audit.body.run_id}/decision`)
      .send({
        decision: 'APPROVE',
        physical_stock_confirmed: 22,
        webhook_url: 'https://localhost/internal',
      })
      .expect(200);
    expect(blockedRes.body.webhook_dispatch.attempted).toBe(false);
    expect(blockedRes.body.webhook_dispatch.sent).toBe(false);
    expect(dispatched).toHaveLength(0);

    // 4. Approve a second run with valid HTTPS webhook -> dispatched cleanly
    const audit2 = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'FULL_STORE_AUDIT',
        trigger_text: 'Audit menyeluruh toko 2',
      })
      .expect(202);
    const okRes = await request(app)
      .post(`/api/agent/runs/${audit2.body.run_id}/decision`)
      .send({
        decision: 'APPROVE',
        physical_stock_confirmed: 22,
        webhook_url: 'https://hooks.example.com/nalaris',
      })
      .expect(200);
    expect(okRes.body.webhook_dispatch.attempted).toBe(true);
    expect(okRes.body.webhook_dispatch.sent).toBe(true);
    expect(okRes.body.webhook_dispatch.status_code).toBe(200);
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0]?.body.nalaris_event).toBe('HITL_APPROVED');
  });

  it('resolveGeminiModel auto-upgrades deprecated aliases and trace text hides raw enum codes', async () => {
    expect(resolveGeminiModel('gemini-2.5-flash')).toBe(DEFAULT_GEMINI_MODEL);
    expect(resolveGeminiModel('gemini-2.0-pro')).toBe(DEFAULT_GEMINI_MODEL);
    expect(resolveGeminiModel('gemini-1.5-flash')).toBe(DEFAULT_GEMINI_MODEL);
    expect(resolveGeminiModel(undefined)).toBe(DEFAULT_GEMINI_MODEL);
    expect(resolveGeminiModel('gemini-4-hydrogen')).toBe('gemini-4-hydrogen');

    // Run Mode 2 and ensure user-facing trace strings contain no scary raw enum codes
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
    const traceText = (run.body.trace as { traceTitle: string; traceFacts: string[]; traceRationale: string }[])
      .map((t) => [t.traceTitle, ...t.traceFacts, t.traceRationale].join(' '))
      .join('\n');

    expect(traceText).not.toContain('EXPIRED_BLOCKED');
    expect(traceText).not.toContain('SAME_CATEGORY_MAIN_DRINK');
    expect(traceText).not.toContain('USES_SPIKED_INGREDIENT');
    expect(traceText).not.toContain('PENDING_APPROVAL');
    expect(traceText).not.toContain('REVISED_AND_PASS');
    expect(traceText).not.toContain('tok LLM');

    // Edge case: Gemini tool called out-of-order (stage_store_actions first) is caught cleanly and recovers
    let turn = 0;
    let sawToolErrorResponse = false;
    const flakyToolClient = createGenerateContentClient(async (args) => {
      turn += 1;
      if (turn === 1) {
        return {
          candidates: [
            {
              content: {
                role: 'model',
                parts: [
                  {
                    functionCall: {
                      id: 'bad_call_1',
                      name: 'stage_store_actions',
                      args: { headline: 'Premature stage', business_summary: 'Oops', upsell_actions: [] },
                    },
                  },
                ],
              },
            },
          ],
          functionCalls: [
            {
              id: 'bad_call_1',
              name: 'stage_store_actions',
              args: { headline: 'Premature stage', business_summary: 'Oops', upsell_actions: [] },
            },
          ],
        };
      }
      const userParts = args.contents[args.contents.length - 1]?.parts ?? [];
      if (JSON.stringify(userParts).includes('"ok":false')) {
        sawToolErrorResponse = true;
      }
      return {
        text: 'Saya sudah memahami error dan menyesuaikan langkah.',
      };
    });

    const appRecover = createApp({
      repo,
      orchestratorOptions: { geminiClient: flakyToolClient, model: 'gemini-2.5-flash' },
    });
    const recTrigger = await request(appRecover)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari',
      })
      .expect(202);
    const recRun = await request(appRecover).get(`/api/agent/runs/${recTrigger.body.run_id}`).expect(200);
    expect(sawToolErrorResponse).toBe(true);
    expect(recRun.body.status).toBe('PENDING_APPROVAL');
    expect(recRun.body.approval).not.toBeNull();
  });

  it('Regression: no hardcoded labaloop schema prefix and Mode 2 decision handles normal + edge cases cleanly', async () => {
    const repoSource = readFileSync(
      resolve(process.cwd(), 'src/repositories/prismaRepository.ts'),
      'utf8'
    );
    expect(repoSource).not.toMatch(/\blabaloop\./);

    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    await request(app)
      .post('/api/presets/mode_2_overstock/load')
      .send({ clear_feedback_memory: true })
      .expect(200);

    const trig = await request(app)
      .post('/api/agent/runs')
      .send({
        trigger_type: 'PRESET_MODE_2',
        trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari',
      })
      .expect(202);
    const runId = trig.body.run_id as string;

    // Edge case 1: physical stock 0 -> 409 conflict, not 500
    const zeroStock = await request(app)
      .post(`/api/agent/runs/${runId}/decision`)
      .send({ decision: 'APPROVE', physical_stock_confirmed: 0 })
      .expect(409);
    expect(zeroStock.body.error.code).toBe('INSUFFICIENT_PHYSICAL_STOCK');

    // Normal case: MODIFY_APPROVE with valid physical stock -> 200
    const approved = await request(app)
      .post(`/api/agent/runs/${runId}/decision`)
      .send({
        decision: 'MODIFY_APPROVE',
        physical_stock_confirmed: 22,
        modified_max_quota: 30,
      })
      .expect(200);
    expect(approved.body.status).toBe('MODIFIED_APPROVED');
    expect(approved.body.modified_max_quota).toBe(30);

    // Edge case 2: double submit -> 409 conflict, not 500
    const repeat = await request(app)
      .post(`/api/agent/runs/${runId}/decision`)
      .send({ decision: 'APPROVE', physical_stock_confirmed: 22 })
      .expect(409);
    expect(repeat.body.error.code).toBe('ALREADY_DECIDED');
  });

  it('Re-plan logic handles negation, casual depletion phrases, and avoids stacking (Re-plan: ...)', async () => {
    // Normal: positive overstock keyword triggers MODE_2_OVERSTOCK
    expect(
      detectModeFromTrigger('FREE_TEXT', 'susu naik 20% (Re-plan: susunya basi)')
    ).toBe('MODE_2_OVERSTOCK');

    // Edge case 1: negated overstock phrase reverts to base trigger mode
    expect(
      detectModeFromTrigger('FREE_TEXT', 'susu naik 20% (Re-plan: susunya gajadi basi)')
    ).toBe('MODE_1_COST_SPIKE');
    expect(
      detectModeFromTrigger('FREE_TEXT', 'susu naik 20% (Re-plan: tidak basi kok)')
    ).toBe('MODE_1_COST_SPIKE');

    // Edge case 2: casual depletion phrasing ("kopinya abis") excludes coffee menu only
    const excluded = extractMenuExclusionsFromReasons(
      ['kopinya abis'],
      [
        { code: 'M07', name: 'Es Kopi Susu Botol' },
        { code: 'M04', name: 'Choux Cream Vanilla' },
      ]
    );
    expect(excluded).toEqual(['M07']);

    // Edge case 3: repeated re-plans do not stack "(Re-plan: ...)" notes
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    const first = await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'susu naik 20%' })
      .expect(202);

    const rej1 = await request(app)
      .post(`/api/agent/runs/${first.body.run_id}/decision`)
      .send({
        decision: 'REJECT',
        rejection_reason: 'susunya basi',
        trigger_replan: true,
      })
      .expect(200);
    const secondRunId = rej1.body.replan_run_id as string;

    const rej2 = await request(app)
      .post(`/api/agent/runs/${secondRunId}/decision`)
      .send({
        decision: 'REJECT',
        rejection_reason: 'susunya gajadi basi',
        trigger_replan: true,
      })
      .expect(200);
    const thirdRunId = rej2.body.replan_run_id as string;

    const thirdRun = await request(app)
      .get(`/api/agent/runs/${thirdRunId}`)
      .expect(200);
    const occurrences = (thirdRun.body.trigger_text.match(/\(Re-plan:/gi) ?? []).length;
    expect(occurrences).toBe(1);
    expect(thirdRun.body.trigger_text).toBe('susu naik 20% (Re-plan: susunya gajadi basi)');
    expect(thirdRun.body.mode).toBe('MODE_1_COST_SPIKE');
  });

  it('Re-plan accumulates excluded menus across ancestors to prevent ping-pong', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    await request(app)
      .post('/api/presets/mode_1_cost_spike/load')
      .send({ clear_feedback_memory: true })
      .expect(200);

    const v1 = await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'harga susu naik 15%' })
      .expect(202);
    const v1Data = await request(app).get(`/api/agent/runs/${v1.body.run_id}`).expect(200);
    const v1Upsell = v1Data.body.approval?.proposed_payload?.upsellActions?.[0]?.upsellMenuCode as string | undefined;
    expect(v1Upsell).toBeDefined();

    const rej1 = await request(app)
      .post(`/api/agent/runs/${v1.body.run_id}/decision`)
      .send({
        decision: 'REJECT',
        rejection_reason: 'kurang cocok carikan lagi',
        trigger_replan: true,
      })
      .expect(200);
    const v2Id = rej1.body.replan_run_id as string;
    const v2Data = await request(app).get(`/api/agent/runs/${v2Id}`).expect(200);
    const v2Upsell = v2Data.body.approval?.proposed_payload?.upsellActions?.[0]?.upsellMenuCode as string | undefined;
    expect(v2Upsell).toBeDefined();
    expect(v2Upsell).not.toBe(v1Upsell);

    const rej2 = await request(app)
      .post(`/api/agent/runs/${v2Id}/decision`)
      .send({
        decision: 'REJECT',
        rejection_reason: 'kurang cocok carikan lagi',
        trigger_replan: true,
      })
      .expect(200);
    const v3Id = rej2.body.replan_run_id as string;
    const v3Data = await request(app).get(`/api/agent/runs/${v3Id}`).expect(200);
    const v3Upsell = v3Data.body.approval?.proposed_payload?.upsellActions?.[0]?.upsellMenuCode as string | undefined;

    expect(v3Upsell).not.toBe(v1Upsell);
    expect(v3Upsell).not.toBe(v2Upsell);
  });

  it('Short-circuits immediately after stage_store_actions and preserves Gemini headline & summary', async () => {
    let llmCalls = 0;
    const mockGemini: GeminiClientLike = {
      async createInteraction() {
        llmCalls += 1;
        if (llmCalls === 1) {
          return {
            id: 'turn_1',
            usage: { total_input_tokens: 420, total_output_tokens: 80 },
            steps: [
              { type: 'function_call', id: 'c1', name: 'analyze_menu_roles', arguments: { target_menu_codes: ['M01'] } },
              { type: 'function_call', id: 'c2', name: 'analyze_hourly_traffic', arguments: { anchor_menu_code: 'M01' } },
            ],
          };
        }
        if (llmCalls === 2) {
          return {
            id: 'turn_2',
            usage: { total_input_tokens: 600, total_output_tokens: 70 },
            steps: [
              {
                type: 'function_call',
                id: 'c3',
                name: 'find_upsell_candidates',
                arguments: { mode: 'MODE_1_COST_SPIKE', anchor_menu_code: 'M01', spiked_ingredient_code: 'ING-01' },
              },
            ],
          };
        }
        if (llmCalls === 3) {
          return {
            id: 'turn_3',
            usage: { total_input_tokens: 650, total_output_tokens: 90 },
            steps: [
              {
                type: 'function_call',
                id: 'c4',
                name: 'simulate_profit_scenarios',
                arguments: { mode: 'MODE_1_COST_SPIKE', anchor_menu_code: 'M01', upsell_menu_codes: ['M03'] },
              },
            ],
          };
        }
        if (llmCalls === 4) {
          return {
            id: 'turn_4',
            usage: { total_input_tokens: 700, total_output_tokens: 110 },
            steps: [
              {
                type: 'function_call',
                id: 'c5',
                name: 'stage_store_actions',
                arguments: {
                  headline: 'Strategi Khusus Gemini: Amankan Margin Kopi Susu',
                  business_summary: 'Rencana adaptif dari Gemini sesuai kenaikan biaya susu dan cokelat.',
                  upsell_actions: [
                    {
                      anchor_menu_code: 'M01',
                      upsell_menu_code: 'M03',
                      title: 'Tambah Snack Komplementer',
                      promo_price_rp: 15000,
                      max_quota: 20,
                      active_start_hour: 14,
                      active_end_hour: 17,
                    },
                  ],
                },
              },
            ],
          };
        }
        throw new Error('UNEXPECTED_POST_STAGE_LLM_CALL');
      },
    };

    const app = createApp({
      repo,
      orchestratorOptions: { geminiClient: mockGemini, maxRetries: 1, retryBaseDelayMs: 5 },
    });
    const trig = await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'harga susu naik 10%' })
      .expect(202);
    const run = await request(app).get(`/api/agent/runs/${trig.body.run_id}`).expect(200);

    // Must stop right after turn 4 without making a 5th wasted LLM call
    expect(llmCalls).toBe(4);
    expect(run.body.used_fallback).toBe(false);
    expect(run.body.status).toBe('PENDING_APPROVAL');
    expect(run.body.summary_text).toBe('Rencana adaptif dari Gemini sesuai kenaikan biaya susu dan cokelat.');
    expect(run.body.approval.proposed_payload.headline).toBe('Strategi Khusus Gemini: Amankan Margin Kopi Susu');
  });

  it('extractSpikedTargets parses percentage increases and multiple ingredients across re-plan', () => {
    const ingredients = [
      { code: 'ING-01', name: 'Tepung Terigu Protein Tinggi', currentUnitCostRp: 14000 },
      { code: 'ING-02', name: 'Cokelat Compound Dark', currentUnitCostRp: 80000 },
      { code: 'ING-03', name: 'Gula Pasir', currentUnitCostRp: 16000 },
    ];
    const menus = [
      { code: 'M01', name: 'Butter Croissant', recipes: [{ ingredientCode: 'ING-01' }] },
      { code: 'M02', name: 'Pain au Chocolat', recipes: [{ ingredientCode: 'ING-01' }, { ingredientCode: 'ING-02' }] },
    ];

    const parsed = extractSpikedTargets(
      'tepung naik 10% (Re-plan: harga chocolat naik juga jadi 10%)',
      ingredients,
      menus
    );

    expect(parsed.priceOverrides).toEqual([
      { ingredient_code: 'ING-01', new_unit_cost_rp: 15400 },
      { ingredient_code: 'ING-02', new_unit_cost_rp: 88000 },
    ]);
    expect(parsed.primary.ingredientCode).toBe('ING-01');
    expect(parsed.primary.newUnitCostRp).toBe(15400);
    expect(parsed.primary.anchorMenuCode).toBe('M01');

    // Pure exclusion note must not override anchor or add spurious price overrides
    const exclusionOnly = extractSpikedTargets(
      'tepung naik 10% (Re-plan: jangan pakai cokelat, kurang cocok)',
      ingredients,
      menus
    );
    expect(exclusionOnly.priceOverrides).toEqual([
      { ingredient_code: 'ING-01', new_unit_cost_rp: 15400 },
    ]);
  });

  it('Retries transient 503 ServiceUnavailable and recovers without falling back', async () => {
    let attempts = 0;
    const flaky503Gemini: GeminiClientLike = {
      async createInteraction() {
        attempts += 1;
        if (attempts === 1) {
          throw new Error('503 ServiceUnavailable');
        }
        return {
          id: 'recovered_turn',
          usage: { total_input_tokens: 120, total_output_tokens: 40 },
          steps: [],
          output_text: 'Ringkasan stok berhasil diperoleh setelah retry 503.',
        };
      },
    };

    const app = createApp({
      repo,
      orchestratorOptions: {
        geminiClient: flaky503Gemini,
        maxRetries: 2,
        retryBaseDelayMs: 5,
        timeoutMs: 500,
      },
    });
    const trig = await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'berapa stok susu sekarang?' })
      .expect(202);
    const run = await request(app).get(`/api/agent/runs/${trig.body.run_id}`).expect(200);

    expect(attempts).toBe(2);
    expect(run.body.used_fallback).toBe(false);
    expect(run.body.summary_text).toBe('Ringkasan stok berhasil diperoleh setelah retry 503.');
  });

  it('Rotates automatically to fallback Gemini model on 429 and stays pinned for subsequent turns', async () => {
    const calledModels: string[] = [];
    const rotatingClient: GeminiClientLike = {
      async createInteraction(params) {
        calledModels.push(params.model);
        if (params.model === 'gemini-4-hydrogen') {
          throw new Error('429 RESOURCE_EXHAUSTED quota exceeded');
        }
        if (calledModels.length === 2) {
          return {
            id: 'turn_fallback_1',
            usage: { total_input_tokens: 150, total_output_tokens: 50 },
            steps: [
              {
                type: 'function_call',
                id: 'r1',
                name: 'scan_inventory_radar',
                arguments: { only_overstock: false },
              },
            ],
          };
        }
        return {
          id: 'turn_fallback_2',
          usage: { total_input_tokens: 200, total_output_tokens: 60 },
          steps: [],
          output_text: 'Berhasil dijawab oleh model cadangan gemini-3.6-flash.',
        };
      },
    };

    const app = createApp({
      repo,
      orchestratorOptions: {
        geminiClient: rotatingClient,
        model: 'gemini-4-hydrogen',
        maxRetries: 2,
        retryBaseDelayMs: 5,
        timeoutMs: 500,
      },
    });
    const trig = await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'berapa stok susu sekarang?' })
      .expect(202);
    const run = await request(app).get(`/api/agent/runs/${trig.body.run_id}`).expect(200);

    expect(calledModels).toEqual([
      'gemini-4-hydrogen',
      'gemini-3.6-flash',
      'gemini-3.6-flash',
    ]);
    expect(run.body.used_fallback).toBe(false);
    expect(run.body.summary_text).toBe('Berhasil dijawab oleh model cadangan gemini-3.6-flash.');
  });

  it('Rotates through second fallback model when primary and first fallback both fail', async () => {
    const calledModels: string[] = [];
    const doubleFallbackClient: GeminiClientLike = {
      async createInteraction(params) {
        calledModels.push(params.model);
        if (params.model === 'gemini-4-hydrogen') {
          throw new Error('429 RESOURCE_EXHAUSTED');
        }
        if (params.model === 'gemini-3.6-flash') {
          throw new Error('503 ServiceUnavailable');
        }
        return {
          id: 'turn_lite',
          usage: { total_input_tokens: 100, total_output_tokens: 30 },
          steps: [],
          output_text: 'Berhasil dijawab oleh gemini-3.5-flash-lite.',
        };
      },
    };

    const app = createApp({
      repo,
      orchestratorOptions: {
        geminiClient: doubleFallbackClient,
        model: 'gemini-4-hydrogen',
        maxRetries: 2,
        retryBaseDelayMs: 5,
        timeoutMs: 500,
      },
    });
    const trig = await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'berapa stok susu sekarang?' })
      .expect(202);
    const run = await request(app).get(`/api/agent/runs/${trig.body.run_id}`).expect(200);

    expect(calledModels).toEqual([
      'gemini-4-hydrogen',
      'gemini-3.6-flash',
      'gemini-3.5-flash-lite',
    ]);
    expect(run.body.used_fallback).toBe(false);
    expect(run.body.summary_text).toBe('Berhasil dijawab oleh gemini-3.5-flash-lite.');
  });

  it('Falls back deterministically when all Gemini models in rotation fail', async () => {
    const calledModels: string[] = [];
    const allFailClient: GeminiClientLike = {
      async createInteraction(params) {
        calledModels.push(params.model);
        throw new Error('429 RESOURCE_EXHAUSTED');
      },
    };

    const app = createApp({
      repo,
      orchestratorOptions: {
        geminiClient: allFailClient,
        model: 'gemini-4-hydrogen',
        maxRetries: 2,
        retryBaseDelayMs: 5,
        timeoutMs: 500,
      },
    });
    const trig = await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'PRESET_MODE_2', trigger_text: 'Susu segar kelebihan 6 liter DTE 1 hari' })
      .expect(202);
    const run = await request(app).get(`/api/agent/runs/${trig.body.run_id}`).expect(200);

    expect(calledModels).toEqual([
      'gemini-4-hydrogen',
      'gemini-3.6-flash',
      'gemini-3.5-flash-lite',
    ]);
    expect(run.body.used_fallback).toBe(true);
    expect(run.body.status).toBe('PENDING_APPROVAL');
  });

  it('Re-plan with pure cost-update reason keeps valid upsells unblocked', async () => {
    const app = createApp({ repo, orchestratorOptions: { geminiClient: null } });
    await request(app)
      .post('/api/presets/mode_1_cost_spike/load')
      .send({ clear_feedback_memory: true })
      .expect(200);

    const v1 = await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'harga susu naik 15%' })
      .expect(202);
    const v1Data = await request(app).get(`/api/agent/runs/${v1.body.run_id}`).expect(200);
    const v1Upsell = v1Data.body.approval?.proposed_payload?.upsellActions?.[0]?.upsellMenuCode as string | undefined;
    expect(v1Upsell).toBeDefined();

    // Pure scenario update (no rejection of menu) must keep valid upsells eligible
    const rej = await request(app)
      .post(`/api/agent/runs/${v1.body.run_id}/decision`)
      .send({
        decision: 'REJECT',
        rejection_reason: 'coklat harga naik jadi 10%',
        trigger_replan: true,
      })
      .expect(200);
    const v2Data = await request(app).get(`/api/agent/runs/${rej.body.replan_run_id}`).expect(200);
    const v2Upsell = v2Data.body.approval?.proposed_payload?.upsellActions?.[0]?.upsellMenuCode as string | undefined;
    expect(v2Upsell).toBeDefined();
    expect(v2Upsell).toBe(v1Upsell);
  });

  it('Pre-fetched verified initial context cuts Gemini flow down to 3 turns without raw receipts', async () => {
    let llmCalls = 0;
    let firstPrompt = '';
    const fastGemini: GeminiClientLike = {
      async createInteraction(params) {
        llmCalls += 1;
        if (llmCalls === 1) {
          firstPrompt = String(params.input);
          return {
            id: 'fast_t1',
            usage: { total_input_tokens: 350, total_output_tokens: 60 },
            steps: [
              {
                type: 'function_call',
                id: 'f1',
                name: 'find_upsell_candidates',
                arguments: { mode: 'MODE_1_COST_SPIKE', anchor_menu_code: 'M01', spiked_ingredient_code: 'ING-01' },
              },
            ],
          };
        }
        if (llmCalls === 2) {
          return {
            id: 'fast_t2',
            usage: { total_input_tokens: 420, total_output_tokens: 70 },
            steps: [
              {
                type: 'function_call',
                id: 's1',
                name: 'simulate_profit_scenarios',
                arguments: { mode: 'MODE_1_COST_SPIKE', anchor_menu_code: 'M01', upsell_menu_codes: ['M03'] },
              },
            ],
          };
        }
        return {
          id: 'fast_t3',
          usage: { total_input_tokens: 480, total_output_tokens: 110 },
          steps: [
            {
              type: 'function_call',
              id: 's2',
              name: 'stage_store_actions',
              arguments: {
                headline: 'Mode Cepat: Lindungi Margin M01',
                business_summary: 'Menggunakan data awal terverifikasi tanpa giliran baca ulang.',
                upsell_actions: [
                  {
                    anchor_menu_code: 'M01',
                    upsell_menu_code: 'M03',
                    title: 'Tambah Pendamping',
                    promo_price_rp: 15000,
                    max_quota: 25,
                    active_start_hour: 14,
                    active_end_hour: 17,
                  },
                ],
              },
            },
          ],
        };
      },
    };

    const app = createApp({
      repo,
      orchestratorOptions: { geminiClient: fastGemini, maxRetries: 1, retryBaseDelayMs: 5 },
    });
    const trig = await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'harga susu naik 15%' })
      .expect(202);
    const run = await request(app).get(`/api/agent/runs/${trig.body.run_id}`).expect(200);

    expect(firstPrompt).toContain('DATA AWAL TERVERIFIKASI');
    expect(firstPrompt).not.toContain('KRR-60D-');
    expect(llmCalls).toBe(3);
    expect(run.body.used_fallback).toBe(false);
    expect(run.body.status).toBe('PENDING_APPROVAL');
    expect(run.body.approval.proposed_payload.headline).toBe('Mode Cepat: Lindungi Margin Es Kopi Susu Aren');
  });

  it('429 cooldown skips exhausted Gemini model on subsequent run immediately', async () => {
    const run1Models: string[] = [];
    const run2Models: string[] = [];
    let currentBucket = run1Models;

    const client: GeminiClientLike = {
      async createInteraction(params) {
        currentBucket.push(params.model);
        if (params.model === 'gemini-4-hydrogen') {
          throw new Error('429 RESOURCE_EXHAUSTED quota exceeded');
        }
        return {
          id: `ok_${currentBucket.length}`,
          usage: { total_input_tokens: 100, total_output_tokens: 30 },
          steps: [],
          output_text: 'Stok berhasil dicek lewat model cadangan.',
        };
      },
    };

    const app = createApp({
      repo,
      orchestratorOptions: {
        geminiClient: client,
        model: 'gemini-4-hydrogen',
        maxRetries: 2,
        retryBaseDelayMs: 5,
        timeoutMs: 500,
      },
    });

    await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'berapa stok susu sekarang?' })
      .expect(202);
    expect(run1Models).toEqual(['gemini-4-hydrogen', 'gemini-3.6-flash']);
    expect(getActiveModelCooldowns()['gemini-4-hydrogen']).toBeGreaterThan(Date.now());

    // Second run must skip gemini-4-hydrogen directly (0 wasted 429 requests!)
    currentBucket = run2Models;
    await request(app)
      .post('/api/agent/runs')
      .send({ trigger_type: 'FREE_TEXT', trigger_text: 'berapa stok susu sekarang?' })
      .expect(202);
    expect(run2Models).toEqual(['gemini-3.6-flash']);
  });
});
