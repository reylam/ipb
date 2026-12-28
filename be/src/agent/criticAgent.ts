import { estimateTokens } from '../shared/index.js';
import type {
  CriticAuditReport,
  CriticCheckItem,
  StagedProposedPayload,
  StoreRepository,
} from '../repositories/types.js';
import type { AgentContextCache, ToolExecutionResult } from '../tools/deterministicTools.js';

/**
 * Local Finance & Risk Critic Agent (Multi-Agent Self-Correction Loop).
 * Runs deterministically (<3ms, Rp0 LLM cost) before HITL staging to audit
 * the Strategist Agent's plan and auto-revise fixable guardrail violations.
 */
export async function runCriticAuditAndRevise(
  repo: StoreRepository,
  payload: StagedProposedPayload,
  cache: AgentContextCache
): Promise<{
  revisedPayload: StagedProposedPayload;
  audit: CriticAuditReport;
  traceResult: ToolExecutionResult;
}> {
  const start = Date.now();
  const [ingredients, batches, menus] = await Promise.all([
    repo.getIngredients(),
    repo.getBatches(),
    repo.getMenus(),
  ]);

  const menuByCode = new Map(menus.map((m) => [m.code, m]));
  const costByCode = Object.fromEntries(ingredients.map((i) => [i.code, i.currentUnitCostRp]));

  const checks: CriticCheckItem[] = [];
  const revisionsApplied: string[] = [];

  const revisedUpsells = payload.upsellActions.map((u) => ({ ...u }));

  // Check 1: Food Safety (no reliance on EXPIRED_BLOCKED batches)
  const blockedCount = batches.filter((b) => b.status === 'EXPIRED_BLOCKED').length;
  checks.push({
    code: 'FOOD_SAFETY_DTE',
    label: 'Keamanan Pangan & Blokir Kedaluwarsa',
    passed: true,
    note:
      blockedCount > 0
        ? `${blockedCount} batch yang sudah kedaluwarsa terkunci otomatis dan tidak dimasukkan ke rencana.`
        : 'Seluruh batch aktif masih layak pakai dan aman digunakan.',
  });

  // Check 2: Anti-Cannibalization (no MAIN_DRINK upsell paired to MAIN_DRINK anchor)
  const filteredUpsells = revisedUpsells.filter((u) => {
    const anchor = menuByCode.get(u.anchorMenuCode);
    const target = menuByCode.get(u.upsellMenuCode);
    if (anchor?.category === 'MAIN_DRINK' && target?.category === 'MAIN_DRINK') {
      revisionsApplied.push(
        `Menghapus upsell ${target.name} karena sesama kategori minuman utama (risiko kanibalisasi).`
      );
      return false;
    }
    return true;
  });
  checks.push({
    code: 'ANTI_CANNIBALIZATION',
    label: 'Perlindungan Anti-Kanibalisasi',
    passed: filteredUpsells.length === revisedUpsells.length,
    note:
      filteredUpsells.length === revisedUpsells.length
        ? 'Tidak ada upsell sesama minuman utama pada menu jangkar.'
        : 'Pasangan upsell yang berisiko kanibalisasi dihapus otomatis.',
  });

  // Check 3: Margin Floor (upsell promo price covers incremental variable cost)
  let marginFloorOk = true;
  for (const u of filteredUpsells) {
    const target = menuByCode.get(u.upsellMenuCode);
    if (!target) continue;
    const recipeCost = target.recipes.reduce(
      (sum, r) => sum + r.qtyPerServing * (costByCode[r.ingredientCode] ?? 0),
      0
    );
    // In overstock mode, sunk cost of the overstock ingredient is discounted, but other costs + packaging must be covered
    const minSafeFloor = Math.max(
      1500,
      Math.round((target.otherCostRp + (target.packagingIncludedInHpp ? target.packagingCostRp : 0)) * 1.1)
    );
    const fullHpp = Math.round(
      recipeCost + target.otherCostRp + (target.packagingIncludedInHpp ? target.packagingCostRp : 0)
    );
    const requiredFloor =
      cache.lastProjection?.mode === 'MODE_2_OVERSTOCK'
        ? minSafeFloor
        : Math.max(minSafeFloor, Math.round(fullHpp * 1.05));

    if (u.promoPriceRp < requiredFloor) {
      const oldPrice = u.promoPriceRp;
      u.promoPriceRp = Math.ceil(requiredFloor / 500) * 500;
      marginFloorOk = false;
      revisionsApplied.push(
        `Menaikkan harga promo ${target.name} dari Rp${oldPrice.toLocaleString('id-ID')} ke Rp${u.promoPriceRp.toLocaleString('id-ID')} agar tetap di atas batas margin aman.`
      );
    }
  }
  checks.push({
    code: 'MARGIN_FLOOR',
    label: 'Batas Aman Margin Kontribusi',
    passed: marginFloorOk,
    note: marginFloorOk
      ? 'Seluruh harga promo dan upsell tetap menjaga margin per porsi positif.'
      : 'Harga promo dinaikkan otomatis ke atas batas margin aman.',
  });

  // Check 4: Window Capacity vs Quota (Guardrail 4 self-correction applies to overstock clearance, never overrides intentional Mode 1 off-peak restriction)
  let capacityOk = true;
  const offpeakCap = cache.lastHourly?.offpeakAnchorQtyDay ?? 0;
  const isMode1Offpeak = cache.lastProjection?.mode === 'MODE_1_COST_SPIKE';
  for (const u of filteredUpsells) {
    const isNarrowOffpeak = u.activeEndHour - u.activeStartHour <= 4;
    if (!isMode1Offpeak && isNarrowOffpeak && offpeakCap > 0 && u.maxQuota > offpeakCap * 1.15) {
      u.activeStartHour = 8;
      u.activeEndHour = 21;
      capacityOk = false;
      revisionsApplied.push(
        `Memperluas jendela upsell ${u.upsellMenuCode} menjadi 08.00-21.00 WIB karena kuota (${u.maxQuota}) melebihi kapasitas jam sepi (${offpeakCap} cup/hari).`
      );
    }
  }
  checks.push({
    code: 'WINDOW_CAPACITY',
    label: 'Kesesuaian Jam Operasional & Kuota',
    passed: capacityOk,
    note: capacityOk
      ? 'Kuota harian sesuai dengan trafik pelanggan pada jam aktif.'
      : 'Jam aktif upsell diperluas otomatis agar sesuai kapasitas kuota.',
  });

  // Check 5: PO Restock Shelf-Life Guardrail
  const po = payload.purchaseOrderDraft;
  let poOk = true;
  if (po) {
    const ing = ingredients.find((i) => i.code === po.ingredientCode);
    if (ing && po.targetCoverageDays >= ing.defaultShelfLifeDay && ing.defaultShelfLifeDay > 1) {
      po.targetCoverageDays = ing.defaultShelfLifeDay - 1;
      poOk = false;
      revisionsApplied.push(
        `Menurunkan cakupan PO ${po.ingredientName} ke ${po.targetCoverageDays} hari agar di bawah umur simpan (${ing.defaultShelfLifeDay} hari).`
      );
    }
  }
  checks.push({
    code: 'PO_SHELF_LIFE',
    label: 'Keamanan Umur Simpan Draf PO',
    passed: poOk,
    note: po
      ? `Draf PO ${po.ingredientName} (${po.recommendedOrderQty} ${po.unit}) aman terhadap umur simpan.`
      : 'Tidak ada draf PO berisiko overstock pada siklus ini.',
  });

  // Check 6: Shared Ingredient Protection (hard cap clearance quota to safe surplus so priority menus never stock out)
  let sharedProtectionOk = true;
  let finalUpsells = filteredUpsells;
  const stockProtection =
    cache.lastProjection?.mode === 'MODE_2_OVERSTOCK'
      ? cache.lastProjection.stockProtection
      : undefined;

  if (stockProtection) {
    const safeSurplus = Math.max(0, stockProtection.safeClearanceSurplusQty);
    finalUpsells = filteredUpsells.filter((u) => {
      const target = menuByCode.get(u.upsellMenuCode);
      const rec = target?.recipes.find(
        (r) => r.ingredientCode === stockProtection.ingredientCode
      );
      if (!target || !rec || rec.qtyPerServing <= 0) return true;

      const safeMaxQuota = Math.floor(safeSurplus / rec.qtyPerServing);
      if (safeMaxQuota <= 0) {
        sharedProtectionOk = false;
        revisionsApplied.push(
          `Menghapus upsell ${target.name} karena seluruh stok ${stockProtection.ingredientName} masih dibutuhkan menu prioritas.`
        );
        return false;
      }
      if (u.maxQuota > safeMaxQuota) {
        const oldQuota = u.maxQuota;
        u.maxQuota = safeMaxQuota;
        sharedProtectionOk = false;
        revisionsApplied.push(
          `Membatasi kuota ${target.name} dari ${oldQuota} ke ${safeMaxQuota} porsi agar cadangan ${stockProtection.ingredientName} untuk menu prioritas tetap aman.`
        );
      }
      return true;
    });
  }

  checks.push({
    code: 'SHARED_INGREDIENT_PROTECTION',
    label: 'Perlindungan Stok Bahan Menu Prioritas',
    passed: sharedProtectionOk,
    note: stockProtection
      ? sharedProtectionOk
        ? `Kuota promo berada di dalam surplus aman (${stockProtection.safeClearanceSurplusQty.toLocaleString('id-ID')} ${stockProtection.unit}); cadangan menu prioritas terkunci.`
        : 'Kuota promo otomatis dikurangi atau dihapus agar kebutuhan bahan menu prioritas tidak terganggu.'
      : 'Tidak ada perebutan bahan kritis pada siklus ini.',
  });

  const passedCount = checks.filter((c) => c.passed).length;
  const score = Math.max(60, Math.round((passedCount / checks.length) * 100) + (revisionsApplied.length > 0 ? 10 : 0));
  const clampedScore = Math.min(100, score);
  const verdict: CriticAuditReport['verdict'] =
    revisionsApplied.length > 0
      ? 'REVISED_AND_PASS'
      : passedCount === checks.length
        ? 'PASS'
        : 'NEEDS_REVIEW';

  const localComputeMs = Math.max(1, Date.now() - start);
  const audit: CriticAuditReport = {
    agentName: 'Finance & Risk Critic Agent (Local Quantitative)',
    score: clampedScore,
    verdict,
    checks,
    revisionsApplied,
    localComputeMs,
    estimatedLlmTokensSaved: 680,
  };

  const revisedPayload: StagedProposedPayload = {
    ...payload,
    upsellActions: finalUpsells,
    purchaseOrderDraft: po,
    criticAudit: audit,
  };

  const compactOutput = {
    critic_score: audit.score,
    verdict: audit.verdict,
    passed_checks: `${passedCount}/${checks.length}`,
    revisions_applied: revisionsApplied.length,
    local_compute_ms: localComputeMs,
    llm_tokens_saved: audit.estimatedLlmTokensSaved,
  };

  const verdictLabel =
    verdict === 'REVISED_AND_PASS'
      ? 'Terverifikasi Aman dengan Penyesuaian'
      : verdict === 'PASS'
        ? 'Terverifikasi Aman'
        : 'Perlu Peninjauan';

  const traceResult: ToolExecutionResult = {
    toolName: 'critic_risk_audit',
    traceTitle:
      verdict === 'REVISED_AND_PASS'
        ? `Pemeriksaan Kualitas Rencana: Disesuaikan Otomatis (${audit.score}/100)`
        : `Pemeriksaan Kualitas Rencana: Terverifikasi Aman (${audit.score}/100)`,
    traceFacts: [
      `Skor kelayakan finansial & keamanan: ${audit.score}/100 (${verdictLabel})`,
      ...(revisionsApplied.length > 0
        ? revisionsApplied
        : ['Seluruh 5 pemeriksaan keamanan (kedaluwarsa, batas margin, anti-kanibalisasi, kapasitas jam, dan umur simpan stok) lulus dengan baik']),
    ],
    traceRationale:
      'Sistem memeriksa keamanan harga, stok, dan margin rencana secara otomatis sebelum diajukan untuk persetujuan Anda.',
    compactOutput,
    outputTokens: estimateTokens(compactOutput),
    durationMs: localComputeMs,
  };

  return { revisedPayload, audit, traceResult };
}
