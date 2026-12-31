import { GoogleGenAI, Type, type Content, type FunctionDeclaration, type Schema } from '@google/genai';
import {
  estimateTokens,
  isOffDomainPrompt,
  OFFPEAK_END_HOUR,
  OFFPEAK_START_HOUR,
  type AgentMode,
} from '../shared/index.js';
import type {
  AgentRunRecord,
  StagedProposedPayload,
  StoreRepository,
} from '../repositories/types.js';
import { detectStoreAnomalies } from '../services/watchdogService.js';
import {
  runAnalyzeHourlyTraffic,
  runAnalyzeMenuRoles,
  runDraftRestockOrder,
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
  fallbackModels?: string[];
  maxRetries?: number;
  retryBaseDelayMs?: number;
  timeoutMs?: number;
}

function toGenAiType(rawType?: string): Type {
  switch ((rawType ?? 'object').toLowerCase()) {
    case 'string':
      return Type.STRING;
    case 'number':
      return Type.NUMBER;
    case 'integer':
      return Type.INTEGER;
    case 'boolean':
      return Type.BOOLEAN;
    case 'array':
      return Type.ARRAY;
    default:
      return Type.OBJECT;
  }
}

function toGenAiSchema(node: Record<string, unknown>): Schema {
  const schema: Schema = { type: toGenAiType(String(node.type ?? 'object')) };
  if (Array.isArray(node.enum)) {
    schema.enum = node.enum.map(String);
  }
  if (node.properties && typeof node.properties === 'object') {
    const props: Record<string, Schema> = {};
    for (const [k, v] of Object.entries(node.properties as Record<string, Record<string, unknown>>)) {
      props[k] = toGenAiSchema(v);
    }
    schema.properties = props;
  }
  if (Array.isArray(node.required)) {
    schema.required = node.required.map(String);
  }
  if (node.items && typeof node.items === 'object') {
    schema.items = toGenAiSchema(node.items as Record<string, unknown>);
  }
  return schema;
}

export function buildGeminiFunctionDeclarations(
  tools: typeof AGENT_FUNCTION_TOOLS = AGENT_FUNCTION_TOOLS
): FunctionDeclaration[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    parameters: toGenAiSchema(t.parameters as unknown as Record<string, unknown>),
  }));
}

function safeJsonParse(raw: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : { value: parsed };
  } catch {
    return { raw };
  }
}

export function createGenerateContentClient(
  generateContent: (args: {
    model: string;
    contents: Content[];
    config: {
      systemInstruction: string;
      tools: { functionDeclarations: FunctionDeclaration[] }[];
      temperature: number;
    };
  }) => Promise<{
    candidates?: { content?: Content }[];
    functionCalls?: { id?: string; name?: string; args?: Record<string, unknown> }[];
    text?: string;
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
  }>
): GeminiClientLike {
  const sessions = new Map<string, Content[]>();
  let seq = 0;

  return {
    async createInteraction(params) {
      const history: Content[] = params.previous_interaction_id
        ? [...(sessions.get(params.previous_interaction_id) ?? [])]
        : [];

      if (typeof params.input === 'string') {
        history.push({ role: 'user', parts: [{ text: params.input }] });
      } else if (Array.isArray(params.input)) {
        const fnResults = params.input as {
          type?: string;
          name?: string;
          call_id?: string;
          result?: string;
        }[];
        history.push({
          role: 'user',
          parts: fnResults.map((r) => ({
            functionResponse: {
              id: r.call_id,
              name: r.name ?? 'tool',
              response: safeJsonParse(String(r.result ?? '{}')),
            },
          })),
        });
      }

      const response = await generateContent({
        model: params.model,
        contents: history,
        config: {
          systemInstruction: params.system_instruction,
          tools: [{ functionDeclarations: buildGeminiFunctionDeclarations(params.tools) }],
          temperature: 0.2,
        },
      });

      const modelContent = response.candidates?.[0]?.content;
      if (modelContent) {
        history.push(modelContent);
      }

      const id = `int_${Date.now()}_${++seq}`;
      sessions.set(id, history);
      if (sessions.size > 32) {
        const oldestKey = sessions.keys().next().value;
        if (oldestKey) sessions.delete(oldestKey);
      }

      const fnCalls = response.functionCalls ?? [];
      const steps: InteractionStepLike[] = fnCalls
        .filter((fc): fc is { id?: string; name: string; args?: Record<string, unknown> } =>
          Boolean(fc.name)
        )
        .map((fc, idx) => ({
          type: 'function_call',
          id: fc.id ?? `${fc.name}_${idx}`,
          name: fc.name,
          arguments: (fc.args ?? {}) as Record<string, unknown>,
        }));

      return {
        id,
        steps,
        output_text: response.text ?? null,
        usage: {
          total_input_tokens: response.usageMetadata?.promptTokenCount ?? 0,
          total_output_tokens: response.usageMetadata?.candidatesTokenCount ?? 0,
        },
      };
    },
  };
}

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODELS = [
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
] as const;

/**
 * Normalizes deprecated Gemini model aliases (1.5 / 2.0 / 2.5) to the current
 * Interactions-compatible default model so stale .env values never trigger
 * repeated API errors and slow fallback loops.
 */
export function resolveGeminiModel(rawModel?: string): string {
  const candidate = rawModel?.trim();
  if (!candidate) return DEFAULT_GEMINI_MODEL;
  if (/^gemini-(1\.5|2\.0|2\.5)-/i.test(candidate)) {
    console.warn(
      `[Agent] Model "${candidate}" sudah deprecated untuk SDK saat ini; otomatis dialihkan ke "${DEFAULT_GEMINI_MODEL}".`
    );
    return DEFAULT_GEMINI_MODEL;
  }
  return candidate;
}

export function resolveFallbackGeminiModels(
  primaryModel: string,
  customFallbacks?: string[]
): string[] {
  const envList = process.env.GEMINI_FALLBACK_MODELS
    ? process.env.GEMINI_FALLBACK_MODELS.split(',').map((s) => s.trim())
    : undefined;
  const rawFallbacks = customFallbacks ?? (envList && envList.length > 0 ? envList : [...FALLBACK_GEMINI_MODELS]);

  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const candidate of [primaryModel, ...rawFallbacks]) {
    const trimmed = candidate.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    ordered.push(trimmed);
  }
  return ordered;
}

const MODEL_COOLDOWN_MS = 5 * 60 * 1000;
const modelCooldownUntil = new Map<string, number>();

export function clearModelCooldowns(): void {
  modelCooldownUntil.clear();
}

export function getActiveModelCooldowns(now: number = Date.now()): Record<string, number> {
  const active: Record<string, number> = {};
  for (const [m, until] of modelCooldownUntil.entries()) {
    if (until > now) active[m] = until;
    else modelCooldownUntil.delete(m);
  }
  return active;
}

function isQuotaExhaustedError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  return /(429|RESOURCE_EXHAUSTED|quota)/i.test(raw);
}

function shouldRotateModel(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  return /(429|RESOURCE_EXHAUSTED|503|UNAVAILABLE|404|NOT_FOUND|TIMEOUT|rate\s*limit|quota)/i.test(
    raw
  );
}

function defaultGeminiClient(): GeminiClientLike | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const ai = new GoogleGenAI({ apiKey });
  return createGenerateContentClient((args) => ai.models.generateContent(args));
}

export function detectModeFromTrigger(
  triggerType: string,
  triggerText: string
): AgentMode {
  if (triggerType === 'PRESET_MODE_2') return 'MODE_2_OVERSTOCK';
  if (triggerType === 'PRESET_MODE_1') return 'MODE_1_COST_SPIKE';
  if (isOffDomainPrompt(triggerText)) return 'MODE_3_READONLY_QUERY';

  const negatedOverstockRegex =
    /(tidak|bukan|gajadi|ga\s+jadi|gak\s+jadi|nggak\s+jadi|batal)\s+(basi|kedaluwarsa|expired|overstock|kelebihan|surplus)/i;
  const overstockKeywordRegex =
    /(overstock|surplus|kelebihan|basi|kedaluwarsa|expired|doi|dte)/i;

  const baseText = triggerText.replace(/\s*\(Re-plan:[\s\S]*$/i, '').trim();
  const replanMatch = triggerText.match(/\(Re-plan:\s*([\s\S]*?)\)\s*$/i);
  const replanNote = replanMatch?.[1] ?? '';

  const textToEvaluate =
    replanNote && negatedOverstockRegex.test(replanNote)
      ? baseText
      : triggerText.replace(negatedOverstockRegex, ' ');

  const lower = textToEvaluate.toLowerCase();
  if (
    /(berapa\s+stok|stok\s+.*berapa|penjualan\s+gimana|menu\s+paling\s+laku|ringkasan\s+stok)/i.test(
      lower
    ) &&
    !/(naik|voucher|surplus|basi|kedaluwarsa|kelebihan)/i.test(lower)
  ) {
    return 'MODE_3_READONLY_QUERY';
  }
  if (overstockKeywordRegex.test(lower)) {
    return 'MODE_2_OVERSTOCK';
  }
  return 'MODE_1_COST_SPIKE';
}

const INGREDIENT_SYNONYMS: Record<string, string[]> = {
  cokelat: ['chocolat', 'chocolate', 'coklat', 'cokelat', 'cocoa', 'kakao'],
  coklat: ['chocolat', 'chocolate', 'coklat', 'cokelat', 'cocoa', 'kakao'],
  cocoa: ['chocolat', 'chocolate', 'coklat', 'cokelat', 'cocoa', 'kakao'],
  chocolate: ['chocolat', 'chocolate', 'coklat', 'cokelat', 'cocoa', 'kakao'],
  susu: ['milk', 'dairy', 'susu'],
  tepung: ['flour', 'terigu', 'tepung'],
  gula: ['sugar', 'aren', 'gula'],
  kopi: ['coffee', 'espresso', 'kopi'],
  mentega: ['butter', 'margarin', 'mentega'],
  butter: ['butter', 'mentega'],
  keju: ['cheese', 'cheddar', 'mozzarella', 'keju'],
};

function normalizeIngredientMatchTokens(name: string): string[] {
  const lower = name.toLowerCase();
  const baseWords = lower
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3);
  const tokens = new Set<string>([lower, ...baseWords]);
  for (const w of baseWords) {
    const syns = INGREDIENT_SYNONYMS[w];
    if (syns) {
      for (const s of syns) tokens.add(s);
    }
  }
  return Array.from(tokens);
}

function parseCostChangeInClause(
  clause: string,
  currentUnitCostRp: number
): number | undefined {
  const pctMatch = clause.match(
    /(?:naik|tambah|meningkat|jadi|\+|plus|harga)[^0-9]{0,20}(\d+(?:[.,]\d+)?)\s*(?:%|persen)/i
  ) ?? clause.match(/(\d+(?:[.,]\d+)?)\s*(?:%|persen)/i);
  if (pctMatch?.[1]) {
    const pct = Number(pctMatch[1].replace(',', '.'));
    if (Number.isFinite(pct) && pct > 0 && pct <= 500) {
      return Math.round(currentUnitCostRp * (1 + pct / 100));
    }
  }

  const priceMatch = clause.match(/(?:rp\.?\s*)?([\d.,]+)\s*(rb|ribu|k)?/i);
  if (priceMatch?.[1]) {
    const rawNum = Number(priceMatch[1].replace(/[.,]/g, ''));
    if (Number.isFinite(rawNum) && rawNum > 0) {
      const hasK = Boolean(priceMatch[2]);
      const parsedCost = rawNum < 1000 && hasK ? rawNum * 1000 : rawNum;
      if (parsedCost >= 1000) return parsedCost;
    }
  }
  return undefined;
}

export function extractSpikedTargets(
  triggerText: string,
  ingredients: { code: string; name: string; currentUnitCostRp?: number }[],
  menus: { code: string; name: string; recipes: { ingredientCode: string }[] }[]
): {
  primary: {
    ingredientCode: string;
    newUnitCostRp?: number;
    anchorMenuCode: string;
  };
  priceOverrides: { ingredient_code: string; new_unit_cost_rp: number }[];
} {
  const baseText = triggerText.split(/\(re-plan:/i)[0]?.trim() ?? triggerText;
  const replanMatch = triggerText.match(/\(re-plan:\s*([\s\S]*?)\)\s*$/i);
  const replanText = replanMatch?.[1]?.trim() ?? '';

  // Only inspect re-plan text for cost increases; skip pure exclusion/rejection notes
  const costClauseRegex =
    /(naik|harga|mahal|%|persen|rp\.?\s*\d|\d+\s*(?:rb|ribu|k))/i;
  const negativeExclusionRegex =
    /^(?!.*(naik|harga|mahal|%|persen|rp)).*(jangan|kecuali|hindari|kurang\s+cocok|ganti|batal|skip)/i;

  const clauses: string[] = [baseText];
  if (replanText) {
    const subClauses = replanText
      .split(/[,;\n]|\bdan\b/i)
      .map((s) => s.trim())
      .filter(Boolean);
    for (const sc of subClauses) {
      if (costClauseRegex.test(sc) && !negativeExclusionRegex.test(sc)) {
        clauses.push(sc);
      }
    }
  }

  const overridesMap = new Map<string, number>();
  let primaryIngredientCode: string | undefined;
  let primaryNewUnitCostRp: number | undefined;

  for (const clause of clauses) {
    const lowerClause = clause.toLowerCase();
    for (const ing of ingredients) {
      const tokens = normalizeIngredientMatchTokens(ing.name);
      const codeLower = ing.code.toLowerCase();
      const matched =
        lowerClause.includes(codeLower) ||
        tokens.some((t) => t.length >= 3 && lowerClause.includes(t));
      if (!matched) continue;

      if (!primaryIngredientCode) {
        primaryIngredientCode = ing.code;
      }

      const currentCost = ing.currentUnitCostRp ?? 0;
      const parsedNewCost =
        currentCost > 0
          ? parseCostChangeInClause(clause, currentCost)
          : parseCostChangeInClause(clause, 1000);
      if (parsedNewCost && parsedNewCost > 0) {
        overridesMap.set(ing.code, parsedNewCost);
        if (primaryIngredientCode === ing.code && primaryNewUnitCostRp === undefined) {
          primaryNewUnitCostRp = parsedNewCost;
        }
      }
    }
  }

  const lowerBase = baseText.toLowerCase();
  const hasIng10 = ingredients.some((i) => i.code === 'ING-10');
  const hasM11 = menus.some((m) => m.code === 'M11');
  if (
    !primaryIngredientCode &&
    hasIng10 &&
    hasM11 &&
    (lowerBase.includes('kentang') ||
      lowerBase.includes('french fries') ||
      lowerBase.includes('m11'))
  ) {
    primaryIngredientCode = 'ING-10';
    return {
      primary: {
        ingredientCode: 'ING-10',
        newUnitCostRp: primaryNewUnitCostRp,
        anchorMenuCode: 'M11',
      },
      priceOverrides: [],
    };
  }

  const ingredientCode = primaryIngredientCode ?? ingredients[0]?.code ?? 'ING-01';
  const menuUsingIng = menus.find((m) =>
    m.recipes.some((r) => r.ingredientCode === ingredientCode)
  );
  const matchedMenu = menus.find((m) => lowerBase.includes(m.name.toLowerCase()));
  const anchorMenuCode =
    matchedMenu?.code ?? menuUsingIng?.code ?? menus[0]?.code ?? 'M01';

  const priceOverrides = Array.from(overridesMap.entries()).map(
    ([ingredient_code, new_unit_cost_rp]) => ({
      ingredient_code,
      new_unit_cost_rp,
    })
  );

  return {
    primary: {
      ingredientCode,
      newUnitCostRp: primaryNewUnitCostRp,
      anchorMenuCode,
    },
    priceOverrides,
  };
}

function extractSpikedTarget(
  triggerText: string,
  ingredients: { code: string; name: string; currentUnitCostRp?: number }[],
  menus: { code: string; name: string; recipes: { ingredientCode: string }[] }[]
): {
  ingredientCode: string;
  newUnitCostRp?: number;
  anchorMenuCode: string;
} {
  return extractSpikedTargets(triggerText, ingredients, menus).primary;
}

export function extractMenuExclusionsFromReasons(
  reasons: string[],
  menus: { code: string; name: string }[]
): string[] {
  const excluded = new Set<string>();
  const negativeVerb =
    /(jangan|kecuali|hindari|habis|abis|kosong|ga\s+ada|gak\s+ada|nggak\s+ada|reject|stop|tanpa|ganti|batal|skip|tidak\s+mau|gamau)/i;
  const depletedKeyRegex =
    /(kopi\w*|susu\w*)\s+(habis|abis|kosong|ga\s+ada|gak\s+ada|nggak\s+ada)/gi;

  for (const reason of reasons) {
    const lower = reason.toLowerCase();
    if (!negativeVerb.test(lower)) continue;

    const depletedKeywords: string[] = [];
    for (const m of lower.matchAll(depletedKeyRegex)) {
      const kw = m[1]?.replace(/nya$/i, '');
      if (kw && kw.length >= 4) depletedKeywords.push(kw);
    }

    for (const menu of menus) {
      const nameLower = menu.name.toLowerCase();
      const codeLower = menu.code.toLowerCase();
      const distinctiveWords = nameLower
        .split(/\s+/)
        .filter((w) => w.length >= 4 && !['kopi', 'susu', 'es', 'mini', 'hot', 'iced'].includes(w));

      const matchedDepletedKeyword = depletedKeywords.some((kw) => nameLower.includes(kw));

      if (
        lower.includes(codeLower) ||
        lower.includes(nameLower) ||
        distinctiveWords.some((w) => lower.includes(w)) ||
        matchedDepletedKeyword
      ) {
        excluded.add(menu.code);
      }
    }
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
  } else if (name === 'draft_restock_order') {
    result = await runDraftRestockOrder(
      repo,
      args as Parameters<typeof runDraftRestockOrder>[1],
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
    const [store, storeIngs, storeMenus] = await Promise.all([
      repo.getStoreById(repo.storeId),
      repo.getIngredients(),
      repo.getMenus(),
    ]);
    const storeLabel = store?.name ?? 'toko Anda';
    if (isOffDomainPrompt(run.triggerText)) {
      return `Maaf, saya hanya dapat menjawab pertanyaan terkait stok bahan, peran menu/penjualan 60 hari, dan pola jam ramai ${storeLabel}.`;
    }
    if (storeIngs.length === 0 || storeMenus.length === 0) {
      return `${storeLabel} belum memiliki bahan baku atau menu aktif. Tambahkan di halaman Katalog & Stok terlebih dahulu.`;
    }
    const lowerQ = run.triggerText.toLowerCase();
    const matchedIng =
      storeIngs.find(
        (i) => lowerQ.includes(i.name.toLowerCase()) || lowerQ.includes(i.code.toLowerCase())
      ) ?? storeIngs[0]!;
    const radar = await executeSingleTool(
      repo,
      run.id,
      'scan_inventory_radar',
      { ingredient_code: matchedIng.code, only_overstock: false },
      cache
    );
    const roles = await executeSingleTool(
      repo,
      run.id,
      'analyze_menu_roles',
      { target_menu_codes: storeMenus.slice(0, 5).map((m) => m.code) },
      cache
    );
    return `Status ${storeLabel} (berbasis tool baca tanpa mengubah Storefront): ${radar.traceFacts[0]}. ${roles.traceFacts[0]}.`;
  }

  // Autonomous Full-Store Audit: proactively check low-stock PO needs alongside primary anomaly
  const wantsRestockPo =
    run.triggerType === 'FULL_STORE_AUDIT' ||
    /(restok|purchase\s+order|\bpo\b|belanja\s+bahan|stok\s+menipis|audit\s+menyeluruh)/i.test(
      run.triggerText
    );
  if (wantsRestockPo) {
    const [ings, batches, menus, orders] = await Promise.all([
      repo.getIngredients(),
      repo.getBatches(),
      repo.getMenus(),
      repo.getOrders(),
    ]);
    if (ings.length > 0) {
      const now = Date.now();
      const usageByCode = new Map<string, number>();
      const menuMap = new Map(menus.map((m) => [m.code, m]));
      for (const o of orders) {
        for (const it of o.items) {
          const m = menuMap.get(it.menuCode);
          if (!m) continue;
          for (const r of m.recipes) {
            usageByCode.set(
              r.ingredientCode,
              (usageByCode.get(r.ingredientCode) ?? 0) + it.qty * r.qtyPerServing
            );
          }
        }
      }
      const lowestDoiIng = ings
        .map((ing) => {
          const usable = batches
            .filter(
              (b) =>
                b.ingredientCode === ing.code &&
                b.status === 'AVAILABLE' &&
                b.remainingQty > 0 &&
                b.expiresAt.getTime() > now
            )
            .reduce((s, b) => s + b.remainingQty, 0);
          const avgDaily = (usageByCode.get(ing.code) ?? 0) / 60;
          const doi = avgDaily > 0 ? usable / avgDaily : 99;
          return { ing, doi };
        })
        .sort((a, b) => a.doi - b.doi)[0];

      if (lowestDoiIng && (lowestDoiIng.doi < 3 || run.triggerType === 'FULL_STORE_AUDIT')) {
        await executeSingleTool(
          repo,
          run.id,
          'draft_restock_order',
          { ingredient_code: lowestDoiIng.ing.code },
          cache
        );
      }
    }
  }

  if (mode === 'MODE_2_OVERSTOCK') {
    const primaryText = (run.triggerText.split(/\(re-plan:/i)[0] ?? run.triggerText).toLowerCase();
    const [storeIngs, storeMenus] = await Promise.all([
      repo.getIngredients(),
      repo.getMenus(),
    ]);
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
    const overstockCode = String(radar.compactOutput.ingredient ?? storeIngs[0]?.code ?? 'ING-01');
    const overstockName = String(radar.compactOutput.name ?? 'Bahan Kritis');
    const surplusMl = Number(radar.compactOutput.surplus_qty ?? 6000);
    const dteDays = Number(radar.compactOutput.dte_days ?? 1);
    const anchorCode =
      (radar.compactOutput.priority_menus as { code: string }[] | undefined)?.[0]
        ?.code ?? storeMenus[0]?.code ?? 'M01';
    const roleTargets = Array.from(
      new Set([anchorCode, ...storeMenus.slice(0, 4).map((m) => m.code)])
    );

    await executeSingleTool(
      repo,
      run.id,
      'analyze_menu_roles',
      { target_menu_codes: roleTargets },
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
        upsell_menu_codes: best ? [best.code] : [],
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

    // Label surplus dengan satuan asli bahan: g -> kg, ml -> L, satuan lain (pcs, lbr) apa adanya.
    const overstockUnit = storeIngs.find((i) => i.code === overstockCode)?.unit ?? '';
    const fmtNum = (n: number, digits: number) =>
      n.toLocaleString('id-ID', { maximumFractionDigits: digits });
    const surplusLabel =
      overstockUnit === 'g'
        ? `${fmtNum(surplusMl / 1000, 1)} kg`
        : overstockUnit === 'ml'
          ? `${fmtNum(surplusMl / 1000, 1)} L`
          : `${fmtNum(surplusMl, 0)} ${overstockUnit}`.trim();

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
  const extracted = extractSpikedTargets(run.triggerText, storeIngredients, storeMenus);
  const target = extracted.primary;
  const roles = await executeSingleTool(
    repo,
    run.id,
    'analyze_menu_roles',
    {
      target_menu_codes: [target.anchorMenuCode],
      price_overrides: extracted.priceOverrides,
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

    return `${primary?.name ?? target.anchorMenuCode} bukan Traffic Driver, rekomendasi kenaikan harga/stop promo telah disiapkan tanpa tool upsell.`;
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

  const anchorLabel = primary?.name ?? target.anchorMenuCode;
  const spikedCodes =
    extracted.priceOverrides.length > 0
      ? extracted.priceOverrides.map((ov) => ov.ingredient_code)
      : [target.ingredientCode];
  const spikedIngNames = spikedCodes
    .map((code) => storeIngredients.find((i) => i.code === code)?.name)
    .filter((n): n is string => Boolean(n));
  const spikedIngLabel =
    spikedIngNames.length > 0 ? spikedIngNames.join(' & ') : 'Bahan Utama';

  await executeSingleTool(
    repo,
    run.id,
    'stage_store_actions',
    {
      headline: `Lindungi ${anchorLabel}: Promo Jam Sepi 14.00-17.00 + Upsell Tanpa ${spikedIngLabel}`,
      business_summary: `${anchorLabel} adalah Traffic Driver (${Math.round((primary?.newCustBasketShare ?? 0.64) * 100)}% pelanggan baru). Kenaikan biaya terdeteksi pada ${spikedIngLabel}. Voucher dibatasi jam sepi 14.00-17.00 WIB dan dipasangkan dengan ${approved.map((a) => a.name).join(' / ') || 'kandidat alternatif'}.${memoryHint}`,
      promo_action: {
        rule_type: 'OFFPEAK_DISCOUNT',
        target_menu_code: target.anchorMenuCode,
        title: `Promo Jam Sepi (14.00-17.00 WIB) ${anchorLabel}`,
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

  return `Draf perlindungan margin untuk Traffic Driver ${anchorLabel} siap ditinjau di gerbang HITL.`;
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
  const [store, storeIngredients, storeMenus, rejectionReasons] = await Promise.all([
    repo.getStoreById(repo.storeId),
    repo.getIngredients(),
    repo.getMenus(),
    repo.getRecentRejectionReasons(5),
  ]);

  let mode = detectModeFromTrigger(params.triggerType, params.triggerText);
  let effectiveTriggerText = params.triggerText;
  let prioritizedAuditAnomalies: Awaited<ReturnType<typeof detectStoreAnomalies>> = [];

  if (params.triggerType === 'FULL_STORE_AUDIT') {
    const rawAnomalies = await detectStoreAnomalies(repo);
    const rank = (a: (typeof rawAnomalies)[number]) =>
      a.code === 'COST_SPIKE_TRAFFIC_DRIVER' ? 0 : 1;
    const dte = (a: (typeof rawAnomalies)[number]) => {
      const v = Number(a.metrics.dteDays);
      return Number.isFinite(v) ? v : Number.POSITIVE_INFINITY;
    };
    prioritizedAuditAnomalies = rawAnomalies
      .filter((a) => a.severity === 'CRITICAL')
      .map((a, i) => ({ a, i }))
      .sort((x, y) => rank(x.a) - rank(y.a) || dte(x.a) - dte(y.a) || x.i - y.i)
      .map((x) => x.a);

    if (prioritizedAuditAnomalies.length === 0) {
      const healthyRun = await repo.createAgentRun({
        parentRunId: params.parentRunId ?? null,
        mode: 'MODE_3_READONLY_QUERY',
        triggerType: params.triggerType,
        triggerText: effectiveTriggerText,
      });
      await repo.appendToolLog(healthyRun.id, {
        toolName: 'audit_store_findings',
        traceTitle: 'Memindai Seluruh Anomali Stok & Margin Toko',
        traceFacts: [
          '0 anomali kritis ditemukan pada stok FEFO maupun margin menu penarik pelanggan.',
          'Tidak ada aksi promo yang perlu diaktifkan saat ini.',
        ],
        traceRationale:
          'Kondisi toko sehat; agen tidak memaksakan promo baru agar margin tetap terjaga.',
        rawInput: { trigger_type: params.triggerType },
        compactOutput: { critical_count: 0, deferred_count: 0, action: 'NO_ACTION' },
        outputTokens: 32,
        durationMs: 1,
      });
      return repo.updateAgentRun(healthyRun.id, {
        status: 'COMPLETED_READONLY',
        usedFallback: false,
        summaryText:
          'Audit menyeluruh selesai: tidak ditemukan anomali kritis pada stok FEFO maupun margin menu penarik pelanggan. Tidak ada promo yang perlu diaktifkan saat ini.',
        finishedAt: new Date(),
      });
    }

    const topAnomaly = prioritizedAuditAnomalies[0]!;
    mode = topAnomaly.suggestedMode;
    effectiveTriggerText = `${params.triggerText}, Fokus prioritas: ${topAnomaly.suggestedTriggerText}`;
  }

  const run = await repo.createAgentRun({
    parentRunId: params.parentRunId ?? null,
    mode,
    triggerType: params.triggerType,
    triggerText: effectiveTriggerText,
  });

  if (params.triggerType === 'FULL_STORE_AUDIT' && prioritizedAuditAnomalies.length > 0) {
    const primary = prioritizedAuditAnomalies[0]!;
    const deferred = prioritizedAuditAnomalies.slice(1, 4);
    await repo.appendToolLog(run.id, {
      toolName: 'audit_store_findings',
      traceTitle: 'Memprioritaskan Temuan Audit Toko',
      traceFacts: [
        `Ditemukan ${prioritizedAuditAnomalies.length} temuan kritis pada stok dan margin toko.`,
        `Prioritas utama sekarang: ${primary.title}.`,
        ...(deferred.length > 0
          ? [
              `Ditunda ke siklus berikutnya agar promo tidak bertabrakan: ${deferred.map((d) => d.title).join('; ')}.`,
            ]
          : ['Tidak ada temuan kritis lain yang perlu ditunda.']),
      ],
      traceRationale:
        'Kebocoran margin menu penarik pelanggan ditangani lebih dulu dibanding surplus stok paling dekat kedaluwarsa, lalu satu strategi terfokus diajukan per siklus.',
      rawInput: { total_critical: prioritizedAuditAnomalies.length },
      compactOutput: {
        critical_count: prioritizedAuditAnomalies.length,
        primary_title: primary.title,
        deferred_titles: deferred.map((d) => d.title),
      },
      outputTokens: estimateTokens({
        primary: primary.title,
        deferred: deferred.map((d) => d.title),
      }),
      durationMs: 1,
    });
  }

  const memoryExclusions = extractMenuExclusionsFromReasons(rejectionReasons, storeMenus);
  const feedbackMemoryNote = buildCompactFeedbackMemory(rejectionReasons);
  const explicitExclusions = params.excludedMenuCodes ?? [];
  const cache: AgentContextCache = {};

  const client =
    options.geminiClient !== undefined
      ? options.geminiClient
      : defaultGeminiClient();
  const model = resolveGeminiModel(options.model ?? process.env.GEMINI_MODEL);
  const maxRetries = options.maxRetries ?? 2;
  const retryBaseDelayMs = options.retryBaseDelayMs ?? 600;
  const timeoutMs = options.timeoutMs ?? 25000;

  let usedFallback = false;
  let summaryText = '';
  let llmInputTokens = 0;
  let llmOutputTokens = 0;

  if (!client || isOffDomainPrompt(effectiveTriggerText)) {
    usedFallback = !client && !isOffDomainPrompt(effectiveTriggerText);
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
    // Compact catalog metadata only (zero raw transactions) so Gemini works dynamically across any tenant store
    const catalogContext = [
      store ? `TOKO: ${store.name} (${store.businessType})` : '',
      storeIngredients.length > 0
        ? `BAHAN: ${storeIngredients.slice(0, 15).map((i) => `${i.code}=${i.name}(${i.unit},Rp${i.currentUnitCostRp})`).join(', ')}`
        : '',
      storeMenus.length > 0
        ? `MENU: ${storeMenus.slice(0, 15).map((m) => `${m.code}=${m.name}[${m.category}]`).join(', ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    // Pre-fetch initial read-only deterministic analytics (<5 ms locally) to cut 1-2 LLM round-trips
    const prefetchedParts: string[] = [];
    try {
      if (mode === 'MODE_1_COST_SPIKE' && storeMenus.length > 0) {
        const extracted = extractSpikedTargets(
          effectiveTriggerText,
          storeIngredients,
          storeMenus
        );
        const rolesRes = await executeSingleTool(
          repo,
          run.id,
          'analyze_menu_roles',
          {
            target_menu_codes: [extracted.primary.anchorMenuCode],
            price_overrides: extracted.priceOverrides,
          },
          cache
        );
        prefetchedParts.push(`analyze_menu_roles: ${JSON.stringify(rolesRes.compactOutput)}`);

        const primaryRole = cache.lastRoleAnalysis?.items.find(
          (i) => i.code === extracted.primary.anchorMenuCode
        );
        if (primaryRole?.isTrafficDriver) {
          const hourlyRes = await executeSingleTool(
            repo,
            run.id,
            'analyze_hourly_traffic',
            { anchor_menu_code: extracted.primary.anchorMenuCode },
            cache
          );
          prefetchedParts.push(`analyze_hourly_traffic: ${JSON.stringify(hourlyRes.compactOutput)}`);
        }
      } else if (mode === 'MODE_2_OVERSTOCK' && storeIngredients.length > 0) {
        const radarRes = await executeSingleTool(
          repo,
          run.id,
          'scan_inventory_radar',
          { only_overstock: true },
          cache
        );
        prefetchedParts.push(`scan_inventory_radar: ${JSON.stringify(radarRes.compactOutput)}`);
      }
    } catch (prefetchErr) {
      console.warn(`[Agent Prefetch Skipped] run=${run.id}`, prefetchErr);
    }

    const prefetchedContext =
      prefetchedParts.length > 0
        ? `DATA AWAL TERVERIFIKASI (sudah dijalankan, langsung lanjut ke langkah berikutnya tanpa mengulang tool ini kecuali parameter berubah):\n${prefetchedParts.join('\n')}`
        : '';

    const initialInput = [
      `MODE TERDETEKSI: ${mode}`,
      catalogContext,
      `INSTRUKSI PEMILIK: ${effectiveTriggerText}`,
      prefetchedContext,
      explicitExclusions.length > 0
        ? `EXCLUDED_MENU_CODES: ${explicitExclusions.join(', ')}`
        : '',
      feedbackMemoryNote,
    ]
      .filter(Boolean)
      .join('\n\n');

    const rawCandidates = resolveFallbackGeminiModels(model, options.fallbackModels);
    const nowTs = Date.now();
    const availableCandidates = rawCandidates.filter(
      (m) => (modelCooldownUntil.get(m) ?? 0) <= nowTs
    );
    const cooledCandidates = rawCandidates.filter(
      (m) => (modelCooldownUntil.get(m) ?? 0) > nowTs
    );
    const candidateModels =
      availableCandidates.length > 0
        ? [...availableCandidates, ...cooledCandidates]
        : rawCandidates;
    let activeModelIndex = 0;

    const callWithRetry = async (payload: {
      input: unknown;
      previous_interaction_id?: string;
    }): Promise<InteractionResponseLike> => {
      let lastErr: unknown;
      for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const currentModel = candidateModels[activeModelIndex] ?? model;
        try {
          return await withTimeout(
            client.createInteraction({
              model: currentModel,
              system_instruction: AGENT_SYSTEM_PROMPT,
              tools: AGENT_FUNCTION_TOOLS,
              input: payload.input,
              previous_interaction_id: payload.previous_interaction_id,
            }),
            timeoutMs
          );
        } catch (err) {
          lastErr = err;
          if (isQuotaExhaustedError(err)) {
            modelCooldownUntil.set(currentModel, Date.now() + MODEL_COOLDOWN_MS);
          }
          if (attempt < maxRetries) {
            if (shouldRotateModel(err) && activeModelIndex + 1 < candidateModels.length) {
              const nextModel = candidateModels[activeModelIndex + 1]!;
              console.warn(
                `[Agent] Model "${currentModel}" gagal (${err instanceof Error ? err.message : 'unknown error'}), beralih otomatis ke "${nextModel}".`
              );
              activeModelIndex += 1;
              await sleep(Math.min(retryBaseDelayMs, 200));
            } else {
              await sleep(retryBaseDelayMs * Math.pow(2, attempt));
            }
          }
        }
      }
      throw lastErr;
    };

    try {
      let interaction = await callWithRetry({ input: initialInput });
      const maxTurns = 8;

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

        // Support parallel function calling within a single turn with isolated per-tool error recovery
        const results = await Promise.all(
          fnCalls.map(async (fc) => {
            try {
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
            } catch (toolErr) {
              console.error(
                `[Agent Tool Error] run=${run.id} tool=${fc.name}`,
                toolErr
              );
              return {
                type: 'function_result' as const,
                name: fc.name!,
                call_id: fc.id ?? fc.name!,
                result: JSON.stringify({
                  ok: false,
                  error:
                    toolErr instanceof Error
                      ? toolErr.message
                      : 'Tool execution failed; retry with valid parameters and order.',
                }),
              };
            }
          })
        );

        // Short-circuit immediately once stage_store_actions succeeds to save 1 LLM round-trip
        // and prevent a late timeout/503 from overwriting Gemini's valid staged plan.
        const stagedCall = fnCalls.find((fc) => fc.name === 'stage_store_actions');
        if (stagedCall && cache.lastApprovalId && mode !== 'MODE_3_READONLY_QUERY') {
          const args = (stagedCall.arguments ?? {}) as Record<string, unknown>;
          summaryText = String(
            args.business_summary ??
              args.headline ??
              interaction.output_text ??
              'Draf rekomendasi telah disiapkan untuk ditinjau.'
          );
          break;
        }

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
    } catch (err) {
      // Log full diagnostic details server-side only; keep user-facing flow calm and valid
      console.error(`[Agent Orchestrator Fallback] run=${run.id}`, err);
      if (mode !== 'MODE_3_READONLY_QUERY' && cache.lastApprovalId) {
        const staged = await repo.getApprovalByRunId(run.id);
        summaryText =
          staged?.proposedPayload.businessSummary ??
          staged?.proposedPayload.headline ??
          'Draf rekomendasi telah disiapkan untuk ditinjau.';
      } else {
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
