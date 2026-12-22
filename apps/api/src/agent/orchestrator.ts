import { GoogleGenAI } from '@google/genai';
import {
  estimateTokens,
  isOffDomainPrompt,
  OFFPEAK_END_HOUR,
  OFFPEAK_START_HOUR,
  type AgentMode,
} from '@app/shared';
import type {
  AgentRunRecord,
  StagedProposedPayload,
  StoreRepository,
} from '../repositories/types.js';
import {
  runAnalyzeHourlyTraffic,
  runAnalyzeMenuRoles,
  runFindUpsellCandidates,
  runScanInventoryRadar,
  runSimulateProfitScenarios,
  runStageStoreActions,
  type AgentContextCache,
  type ToolExecutionResult,
} from '../tools/deterministicTools.js';
import { AGENT_FUNCTION_TOOLS, AGENT_SYSTEM_PROMPT } from './systemPrompt.js';

export interface InteractionStepLike {
  type: string;
  id?: string;
  name?: string;
  arguments?: Record<string, unknown>;
  text?: string;
}

export interface InteractionResponseLike {
  id: string;
  steps?: InteractionStepLike[];
  output_text?: string | null;
  usage?: {
    total_input_tokens?: number;
    total_output_tokens?: number;
    input_tokens?: number;
    output_tokens?: number;
  };
}

export interface GeminiClientLike {
  createInteraction(params: {
    model: string;
    system_instruction: string;
    tools: typeof AGENT_FUNCTION_TOOLS;
    input: unknown;
    previous_interaction_id?: string;
  }): Promise<InteractionResponseLike>;
}

export interface OrchestratorOptions {
  geminiClient?: GeminiClientLike | null;
  model?: string;
  maxRetries?: number;
  retryBaseDelayMs?: number;
  timeoutMs?: number;
}

function defaultGeminiClient(): GeminiClientLike | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const ai = new GoogleGenAI({ apiKey });
  return {
    async createInteraction(params) {
      const interaction = await (ai.interactions.create as Function)(params);
      return interaction as InteractionResponseLike;
    },
  };
}

export function detectModeFromTrigger(
  triggerType: string,
  triggerText: string
): AgentMode {
  if (triggerType === 'PRESET_MODE_2') return 'MODE_2_OVERSTOCK';
  if (triggerType === 'PRESET_MODE_1') return 'MODE_1_COST_SPIKE';
  if (isOffDomainPrompt(triggerText)) return 'MODE_3_READONLY_QUERY';

  const lower = triggerText.toLowerCase();
  if (
    /(berapa\s+stok|stok\s+.*berapa|penjualan\s+gimana|menu\s+paling\s+laku|ringkasan\s+stok)/i.test(
      lower
    ) &&
    !/(naik|voucher|surplus|basi|kedaluwarsa|kelebihan)/i.test(lower)
  ) {
    return 'MODE_3_READONLY_QUERY';
  }
  if (/(overstock|surplus|kelebihan|basi|kedaluwarsa|expired|doi|dte)/i.test(lower)) {
    return 'MODE_2_OVERSTOCK';
  }
  return 'MODE_1_COST_SPIKE';
}

function extractSpikedTarget(
  triggerText: string,
  ingredients: { code: string; name: string }[],
  menus: { code: string; name: string; recipes: { ingredientCode: string }[] }[]
): {
  ingredientCode: string;
  newUnitCostRp?: number;
  anchorMenuCode: string;
} {
  // Ignore "(Re-plan: ...)" notes so excluded menu names never hijack anchor detection
  const primaryText = triggerText.split(/\(re-plan:/i)[0] ?? triggerText;
  const lower = primaryText.toLowerCase();
  if (lower.includes('kentang') || lower.includes('french fries') || lower.includes('m11')) {
    return { ingredientCode: 'ING-10', anchorMenuCode: 'M11' };
  }
  const priceMatch = primaryText.match(/(?:rp\.?\s*)?([\d.,]+)\s*(?:rb|ribu|k)?/i);
  let parsedCost: number | undefined;
  if (priceMatch?.[1]) {
    const rawNum = Number(priceMatch[1].replace(/[.,]/g, ''));
    if (Number.isFinite(rawNum) && rawNum > 0) {
      parsedCost = rawNum < 1000 && /rb|ribu|k/i.test(priceMatch[0])
        ? rawNum * 1000
        : rawNum;
    }
  }

  // Dynamic match against the store's actual catalog (prefer full name, then first word)
  const matchedIng =
    ingredients.find((i) => lower.includes(i.name.toLowerCase()) || lower.includes(i.code.toLowerCase())) ??
    ingredients.find((i) => {
      const firstWord = i.name.toLowerCase().split(' ')[0];
      return Boolean(firstWord && firstWord.length >= 3 && lower.includes(firstWord));
    });
  const ingredientCode = matchedIng?.code ?? ingredients[0]?.code ?? 'ING-01';
  const menuUsingIng = menus.find((m) =>
    m.recipes.some((r) => r.ingredientCode === ingredientCode)
  );
  const matchedMenu = menus.find((m) => lower.includes(m.name.toLowerCase()));
  const anchorMenuCode =
    matchedMenu?.code ?? menuUsingIng?.code ?? menus[0]?.code ?? 'M01';

  return {
    ingredientCode,
    newUnitCostRp: parsedCost && parsedCost >= 1000 ? parsedCost : undefined,
    anchorMenuCode,
  };
}

function extractMenuExclusionsFromReasons(reasons: string[]): string[] {
  const excluded = new Set<string>();
  const joined = reasons.join(' ').toLowerCase();
  if (/(croissant|m04|roti)/i.test(joined) && /(jangan|kecuali|hindari|habis|kosong|reject)/i.test(joined)) {
    excluded.add('M04');
  }
  if (/(espresso shot|m05)/i.test(joined) && /(jangan|kecuali|hindari|habis|kosong)/i.test(joined)) {
    excluded.add('M05');
  }
  if (/(pudding|puding|m03)/i.test(joined) && /(jangan|kecuali|hindari|habis|kosong)/i.test(joined)) {
    excluded.add('M03');
  }
  return Array.from(excluded);
}

function buildCompactFeedbackMemory(reasons: string[]): string {
  if (reasons.length === 0) return '';
  const trimmed = reasons
    .slice(0, 5)
    .map((r, i) => `${i + 1}. ${r.slice(0, 80)}`)
    .join('\n');
  // Keep feedback memory compact (<= 120 tokens)
  const block = `RIWAYAT PREFERENSI & PENOLAKAN PEMILIK:\n${trimmed}`;
  return estimateTokens(block) <= 120 ? block : block.slice(0, 440);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`GEMINI_TIMEOUT_${timeoutMs}MS`)),
      timeoutMs
    );
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function executeSingleTool(
  repo: StoreRepository,
  runId: string,
  name: string,
  args: Record<string, unknown>,
  cache: AgentContextCache
): Promise<ToolExecutionResult> {
  let result: ToolExecutionResult;

  if (name === 'analyze_menu_roles') {
    result = await runAnalyzeMenuRoles(repo, args as Parameters<typeof runAnalyzeMenuRoles>[1], cache);
  } else if (name === 'scan_inventory_radar') {
    result = await runScanInventoryRadar(repo, args as Parameters<typeof runScanInventoryRadar>[1], cache);
  } else if (name === 'analyze_hourly_traffic') {
    result = await runAnalyzeHourlyTraffic(
      repo,
      args as Parameters<typeof runAnalyzeHourlyTraffic>[1],
      cache
    );
  } else if (name === 'find_upsell_candidates') {
    result = await runFindUpsellCandidates(
      repo,
      args as Parameters<typeof runFindUpsellCandidates>[1],
      cache
    );
  } else if (name === 'simulate_profit_scenarios') {
    result = await runSimulateProfitScenarios(
      repo,
      args as Parameters<typeof runSimulateProfitScenarios>[1],
      cache
    );
  } else if (name === 'stage_store_actions') {
    const promoRaw = args.promo_action as Record<string, unknown> | undefined;
    const upsellRaw = (args.upsell_actions as Record<string, unknown>[] | undefined) ?? [];
    const payload: StagedProposedPayload = {
      headline: String(args.headline ?? 'Rekomendasi Agen AI'),
      businessSummary: String(
        args.business_summary ?? 'Draf rekomendasi berdasarkan hasil analisis deterministik.'
      ),
      promoAction: promoRaw
        ? {
            ruleType: String(promoRaw.rule_type ?? 'OFFPEAK_DISCOUNT') as NonNullable<
              StagedProposedPayload['promoAction']
            >['ruleType'],
            targetMenuCode: String(promoRaw.target_menu_code ?? 'M01'),
            title: String(promoRaw.title ?? 'Promo Jam Sepi'),
            discountAmountRp: Number(promoRaw.discount_amount_rp ?? 4800),
            activeStartHour: Number(promoRaw.active_start_hour ?? OFFPEAK_START_HOUR),
            activeEndHour: Number(promoRaw.active_end_hour ?? OFFPEAK_END_HOUR),
          }
        : undefined,
      upsellActions: upsellRaw.map((u) => ({
        anchorMenuCode: String(u.anchor_menu_code ?? 'M01'),
        upsellMenuCode: String(u.upsell_menu_code ?? 'M03'),
        title: String(u.title ?? 'Smart Upsell'),
        promoPriceRp: Number(u.promo_price_rp ?? 5000),
        maxQuota: Number(u.max_quota ?? 40),
        activeStartHour: Number(u.active_start_hour ?? 8),
        activeEndHour: Number(u.active_end_hour ?? 21),
      })),
    };
    result = await runStageStoreActions(repo, runId, payload, cache);
  } else {
    throw new Error(`Unknown tool: ${name}`);
  }

  await repo.appendToolLog(runId, {
    toolName: result.toolName,
    traceTitle: result.traceTitle,
    traceFacts: result.traceFacts,
    traceRationale: result.traceRationale,
    compactOutput: result.compactOutput,
    outputTokens: result.outputTokens,
    durationMs: result.durationMs,
    rawInput: args,
  });

  return result;
}

/**
 * Deterministic safe fallback: executes the exact same adaptive branching
 * state machine over the 6 deterministic tools if Gemini API is unavailable,
 * times out, or exceeds retry budget.
 */
async function executeDeterministicFallback(params: {
  repo: StoreRepository;
  run: AgentRunRecord;
  mode: AgentMode;
  explicitExclusions: string[];
  memoryExclusions: string[];
  feedbackMemoryNote: string;
  cache: AgentContextCache;
}): Promise<string> {
  const { repo, run, mode, explicitExclusions, memoryExclusions, cache } = params;
  const combinedExclusions = Array.from(
    new Set([...explicitExclusions, ...memoryExclusions])
  );

  if (mode === 'MODE_3_READONLY_QUERY') {
    if (isOffDomainPrompt(run.triggerText)) {
      return 'Maaf, saya hanya dapat menjawab pertanyaan terkait stok bahan, peran menu/penjualan 60 hari, dan pola jam ramai kafe Kopi Ruang Rasa.';
    }
    const radar = await executeSingleTool(
      repo,
      run.id,
      'scan_inventory_radar',
      { ingredient_code: 'ING-01', only_overstock: false },
      cache
    );
    const roles = await executeSingleTool(
      repo,
      run.id,
      'analyze_menu_roles',
      { target_menu_codes: ['M01', 'M08', 'M11'] },
      cache
    );
    return `Status saat ini (berbasis tool baca tanpa mengubah Storefront): ${radar.traceFacts[0]}. ${roles.traceFacts[0]}.`;
  }

  if (mode === 'MODE_2_OVERSTOCK') {
    const primaryText = (run.triggerText.split(/\(re-plan:/i)[0] ?? run.triggerText).toLowerCase();
    const storeIngs = await repo.getIngredients();
    const namedIng =
      storeIngs.find((i) => primaryText.includes(i.name.toLowerCase()) || primaryText.includes(i.code.toLowerCase())) ??
      storeIngs.find((i) => {
        const w = i.name.toLowerCase().split(' ')[0];
        return Boolean(w && w.length >= 3 && primaryText.includes(w));
      });

    const radar = await executeSingleTool(
      repo,
      run.id,
      'scan_inventory_radar',
      {
        ...(namedIng ? { ingredient_code: namedIng.code } : {}),
        only_overstock: true,
      },
      cache
    );
    const overstockCode = String(radar.compactOutput.ingredient ?? 'ING-01');
    const overstockName = String(radar.compactOutput.name ?? 'Bahan Kritis');
    const surplusMl = Number(radar.compactOutput.surplus_qty ?? 6000);
    const dteDays = Number(radar.compactOutput.dte_days ?? 1);
    const anchorCode =
      (radar.compactOutput.priority_menus as { code: string }[] | undefined)?.[0]
        ?.code ?? 'M01';

    await executeSingleTool(
      repo,
      run.id,
      'analyze_menu_roles',
      { target_menu_codes: [anchorCode, 'M02', 'M03'] },
      cache
    );
    await executeSingleTool(
      repo,
      run.id,
      'analyze_hourly_traffic',
      { anchor_menu_code: anchorCode },
      cache
    );

    const upsellRes = await executeSingleTool(
      repo,
      run.id,
      'find_upsell_candidates',
      {
        mode: 'MODE_2_OVERSTOCK',
        anchor_menu_code: anchorCode,
        overstock_ingredient_code: overstockCode,
        surplus_qty: surplusMl,
        dte_days: dteDays,
        excluded_menu_codes: combinedExclusions,
      },
      cache
    );

    const best = cache.lastUpsell?.approved[0];
    await executeSingleTool(
      repo,
      run.id,
      'simulate_profit_scenarios',
      {
        mode: 'MODE_2_OVERSTOCK',
        anchor_menu_code: anchorCode,
        upsell_menu_codes: best ? [best.code] : ['M03'],
        promo_price_rp: best?.promoPriceRp ?? 5000,
        max_quota: best?.maxQuota ?? 40,
        surplus_qty: surplusMl,
        dte_days: dteDays,
      },
      cache
    );

    const memoryHint =
      combinedExclusions.length > 0
        ? ` Menghormati preferensi pemilik: mengecualikan ${combinedExclusions.join(', ')}.`
        : '';

    const surplusLabel = overstockCode && cache.lastRadar?.unitCostRpPerMl !== undefined
      ? `${(surplusMl / 1000).toFixed(1)} L/kg`
      : `${surplusMl}`;

    await executeSingleTool(
      repo,
      run.id,
      'stage_store_actions',
      {
        headline: best
          ? `Clearance ${overstockName}: Tambah Rp${best.promoPriceRp.toLocaleString('id-ID')} dapat ${best.name}`
          : `Tidak ada kandidat upsell valid untuk overstock ${overstockName}`,
        business_summary: `Surplus ${surplusLabel} ${overstockName} (DTE ${dteDays} hari). ${upsellRes.traceFacts[0]}.${memoryHint} Tingkat konversi 10%/20%/40% adalah asumsi simulasi.`,
        upsell_actions: best
          ? [
              {
                anchor_menu_code: anchorCode,
                upsell_menu_code: best.code,
                title: `Promo hemat: tambah Rp${best.promoPriceRp.toLocaleString('id-ID')} dapat ${best.name}`,
                promo_price_rp: best.promoPriceRp,
                max_quota: best.maxQuota,
                active_start_hour: best.activeStartHour,
                active_end_hour: best.activeEndHour,
              },
            ]
          : [],
      },
      cache
    );

    return `Draf Overstock Clearance untuk ${overstockName} siap ditinjau di gerbang HITL.`;
  }

  // MODE 1: Cost-Spike & Margin Leak
  const [storeIngredients, storeMenus] = await Promise.all([
    repo.getIngredients(),
    repo.getMenus(),
  ]);
  if (storeMenus.length === 0) {
    return 'Toko belum memiliki menu. Tambahkan bahan baku dan menu terlebih dahulu di halaman Katalog & Stok.';
  }
  const target = extractSpikedTarget(run.triggerText, storeIngredients, storeMenus);
  const roles = await executeSingleTool(
    repo,
    run.id,
    'analyze_menu_roles',
    {
      target_menu_codes: [target.anchorMenuCode],
      price_overrides: target.newUnitCostRp
        ? [
            {
              ingredient_code: target.ingredientCode,
              new_unit_cost_rp: target.newUnitCostRp,
            },
          ]
        : [],
    },
    cache
  );

  const primary = cache.lastRoleAnalysis?.items.find(
    (i) => i.code === target.anchorMenuCode
  );
  const isTrafficDriver = primary?.isTrafficDriver ?? false;

  if (!isTrafficDriver) {
    // Non-Traffic Driver branch: STOP WITHOUT calling find_upsell_candidates!
    await executeSingleTool(
      repo,
      run.id,
      'simulate_profit_scenarios',
      {
        mode: 'MODE_1_COST_SPIKE',
        anchor_menu_code: target.anchorMenuCode,
        upsell_menu_codes: [],
        horizon_days: 14,
      },
      cache
    );

    await executeSingleTool(
      repo,
      run.id,
      'stage_store_actions',
      {
        headline: `Penyesuaian Harga / Stop Promo: ${primary?.name ?? target.anchorMenuCode}`,
        business_summary: `${primary?.name ?? target.anchorMenuCode} bukan Traffic Driver. Agen tidak memanggil tool upsell dan merekomendasikan kenaikan harga atau penghentian promo langsung. ${roles.traceFacts[2] ?? ''}`,
        upsell_actions: [],
      },
      cache
    );

    return `${primary?.name ?? target.anchorMenuCode} bukan Traffic Driver — rekomendasi kenaikan harga/stop promo telah disiapkan tanpa tool upsell.`;
  }

  // Traffic Driver branch: analyze hourly traffic + find complementary upsells
  await executeSingleTool(
    repo,
    run.id,
    'analyze_hourly_traffic',
    { anchor_menu_code: target.anchorMenuCode },
    cache
  );

  await executeSingleTool(
    repo,
    run.id,
    'find_upsell_candidates',
    {
      mode: 'MODE_1_COST_SPIKE',
      anchor_menu_code: target.anchorMenuCode,
      spiked_ingredient_code: target.ingredientCode,
      excluded_menu_codes: combinedExclusions,
    },
    cache
  );

  const approved = cache.lastUpsell?.approved ?? [];
  const best = approved[0];

  await executeSingleTool(
    repo,
    run.id,
    'simulate_profit_scenarios',
    {
      mode: 'MODE_1_COST_SPIKE',
      anchor_menu_code: target.anchorMenuCode,
      upsell_menu_codes: approved.map((a) => a.code),
      horizon_days: 14,
    },
    cache
  );

  const memoryHint =
    combinedExclusions.length > 0
      ? ` Menghormati catatan pemilik: mengecualikan ${combinedExclusions.join(', ')}.`
      : '';

  await executeSingleTool(
    repo,
    run.id,
    'stage_store_actions',
    {
      headline: `Lindungi ${primary?.name ?? 'Anchor'}: Promo Jam Sepi 14.00-17.00 + Upsell Tanpa Susu`,
      business_summary: `${primary?.name ?? 'Es Kopi Susu Aren'} adalah Traffic Driver (${Math.round((primary?.newCustBasketShare ?? 0.64) * 100)}% pelanggan baru). Voucher dibatasi jam sepi 14.00-17.00 WIB dan dipasangkan dengan ${approved.map((a) => a.name).join(' / ') || 'kandidat alternatif'}.${memoryHint}`,
      promo_action: {
        rule_type: 'OFFPEAK_DISCOUNT',
        target_menu_code: target.anchorMenuCode,
        title: `Promo Jam Sepi (14.00-17.00 WIB) ${primary?.name ?? 'Es Kopi Susu Aren'}`,
        discount_amount_rp: primary?.activeVoucherRp ?? 4800,
        active_start_hour: OFFPEAK_START_HOUR,
        active_end_hour: OFFPEAK_END_HOUR,
      },
      upsell_actions: best
        ? [
            {
              anchor_menu_code: target.anchorMenuCode,
              upsell_menu_code: best.code,
              title: `Saran Cerdas: Tambahkan ${best.name} (Rp${best.promoPriceRp.toLocaleString('id-ID')})`,
              promo_price_rp: best.promoPriceRp,
              max_quota: best.maxQuota,
              active_start_hour: OFFPEAK_START_HOUR,
              active_end_hour: OFFPEAK_END_HOUR,
            },
          ]
        : [],
    },
    cache
  );

  return `Draf perlindungan margin untuk Traffic Driver ${primary?.name ?? 'Es Kopi Susu Aren'} siap ditinjau di gerbang HITL.`;
}

export async function runAgentInvestigation(
  repo: StoreRepository,
  params: {
    triggerType: string;
    triggerText: string;
    parentRunId?: string | null;
    excludedMenuCodes?: string[];
  },
  options: OrchestratorOptions = {}
): Promise<AgentRunRecord> {
  const mode = detectModeFromTrigger(params.triggerType, params.triggerText);
  const run = await repo.createAgentRun({
    parentRunId: params.parentRunId ?? null,
    mode,
    triggerType: params.triggerType,
    triggerText: params.triggerText,
  });

  const rejectionReasons = await repo.getRecentRejectionReasons(5);
  const memoryExclusions = extractMenuExclusionsFromReasons(rejectionReasons);
  const feedbackMemoryNote = buildCompactFeedbackMemory(rejectionReasons);
  const explicitExclusions = params.excludedMenuCodes ?? [];
  const cache: AgentContextCache = {};

  const client =
    options.geminiClient !== undefined
      ? options.geminiClient
      : defaultGeminiClient();
  const model = options.model ?? process.env.GEMINI_MODEL ?? 'gemini-4-hydrogen';
  const maxRetries = options.maxRetries ?? 2;
  const retryBaseDelayMs = options.retryBaseDelayMs ?? 1000;
  const timeoutMs = options.timeoutMs ?? 8000;

  let usedFallback = false;
  let summaryText = '';
  let llmInputTokens = 0;
  let llmOutputTokens = 0;

  if (!client || isOffDomainPrompt(params.triggerText)) {
    usedFallback = !client && !isOffDomainPrompt(params.triggerText);
    summaryText = await executeDeterministicFallback({
      repo,
      run,
      mode,
      explicitExclusions,
      memoryExclusions,
      feedbackMemoryNote,
      cache,
    });
  } else {
    const initialInput = [
      `MODE TERDETEKSI: ${mode}`,
      `INSTRUKSI PEMILIK: ${params.triggerText}`,
      explicitExclusions.length > 0
        ? `EXCLUDED_MENU_CODES: ${explicitExclusions.join(', ')}`
        : '',
      feedbackMemoryNote,
    ]
      .filter(Boolean)
      .join('\n\n');

    const callWithRetry = async (payload: {
      input: unknown;
      previous_interaction_id?: string;
    }): Promise<InteractionResponseLike> => {
      let lastErr: unknown;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        try {
          return await withTimeout(
            client.createInteraction({
              model,
              system_instruction: AGENT_SYSTEM_PROMPT,
              tools: AGENT_FUNCTION_TOOLS,
              input: payload.input,
              previous_interaction_id: payload.previous_interaction_id,
            }),
            timeoutMs
          );
        } catch (err) {
          lastErr = err;
          if (attempt < maxRetries) {
            await sleep(retryBaseDelayMs * Math.pow(2, attempt));
          }
        }
      }
      throw lastErr;
    };

    try {
      let interaction = await callWithRetry({ input: initialInput });
      const maxTurns = 6;

      for (let turn = 0; turn < maxTurns; turn++) {
        llmInputTokens +=
          interaction.usage?.total_input_tokens ??
          interaction.usage?.input_tokens ??
          0;
        llmOutputTokens +=
          interaction.usage?.total_output_tokens ??
          interaction.usage?.output_tokens ??
          0;

        const fnCalls = (interaction.steps ?? []).filter(
          (s) => s.type === 'function_call' && s.name
        );

        if (fnCalls.length === 0) {
          summaryText = interaction.output_text ?? 'Investigasi selesai.';
          break;
        }

        // Support parallel function calling within a single turn
        const results = await Promise.all(
          fnCalls.map(async (fc) => {
            const res = await executeSingleTool(
              repo,
              run.id,
              fc.name!,
              (fc.arguments ?? {}) as Record<string, unknown>,
              cache
            );
            return {
              type: 'function_result' as const,
              name: fc.name!,
              call_id: fc.id ?? fc.name!,
              result: JSON.stringify(res.compactOutput),
            };
          })
        );

        interaction = await callWithRetry({
          previous_interaction_id: interaction.id,
          input: results,
        });
      }

      // Safety guarantee: if Gemini forgot to stage in Mode 1/2, complete deterministically
      if (mode !== 'MODE_3_READONLY_QUERY' && !cache.lastApprovalId) {
        usedFallback = true;
        summaryText = await executeDeterministicFallback({
          repo,
          run,
          mode,
          explicitExclusions,
          memoryExclusions,
          feedbackMemoryNote,
          cache,
        });
      }
    } catch {
      // Deterministic safe fallback after retries exhausted
      usedFallback = true;
      summaryText = await executeDeterministicFallback({
        repo,
        run,
        mode,
        explicitExclusions,
        memoryExclusions,
        feedbackMemoryNote,
        cache,
      });
    }
  }

  const finalStatus =
    mode === 'MODE_3_READONLY_QUERY'
      ? 'COMPLETED_READONLY'
      : 'PENDING_APPROVAL';

  return repo.updateAgentRun(run.id, {
    status: finalStatus,
    usedFallback,
    llmInputTokens,
    llmOutputTokens,
    summaryText,
    finishedAt: new Date(),
  });
}
