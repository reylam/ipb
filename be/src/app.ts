import crypto from 'node:crypto';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  batchImportIngredientsSchema,
  checkoutSchema,
  classifyMenusKasavanaSmith,
  computeMenuEconomics,
  createAgentRunSchema,
  createBatchSchema,
  createIngredientSchema,
  createMenuSchema,
  decisionSchema,
  fetchIngredientSheetSchema,
  importOrdersCsvSchema,
  logBatchWasteSchema,
  loginSchema,
  posSyncInboundSchema,
  presetLoadBodySchema,
  presetModeSchema,
  registerSchema,
  rndApplyProductSchema,
  rndIdeateSchema,
  round2,
  storefrontConfigQuerySchema,
  toggleRuleStatusSchema,
  updateIngredientSchema,
  updateMenuSchema,
  updateStoreSchema,
  whatIfSimulationSchema,
} from './shared/index.js';
import {
  resolveGeminiModel,
  runAgentInvestigation,
  type OrchestratorOptions,
} from './agent/orchestrator.js';
import {
  hashPassword,
  signToken,
  slugifyStoreName,
  verifyPassword,
  verifyToken,
} from './lib/auth.js';
import { parsePosOrdersCsv, POS_CSV_PRESETS } from './lib/csvOrders.js';
import { createRateLimiter } from './lib/rateLimiter.js';
import { fetchIngredientsFromGoogleSheet } from './lib/sheetImport.js';
import {
  buildSampleWebhookPreview,
  dispatchApprovalWebhook,
} from './lib/webhook.js';
import {
  STOCK_EPSILON,
  StoreConflictError,
  StoreNotFoundError,
  type StoreRepository,
} from './repositories/types.js';
import { buildPostApprovalEvaluation } from './services/evaluationService.js';
import { humanizeCodes } from './lib/displayText.js';
import { renderExecutiveReportPdf } from './services/pdfReportService.js';
import {
  applyRndProductToCatalog,
  getMarketTrends,
  ideateRndProducts,
} from './services/rndService.js';
import {
  getWhatIfBaselinesForStore,
  invalidateWhatIfBaselineCache,
  runLocalMlTelemetry,
  runWhatIfForMenu,
} from './services/localMlService.js';
import { detectStoreAnomalies } from './services/watchdogService.js';
import { buildWasteAnalyticsSummary } from './services/wasteAnalyticsService.js';
import { readTelegramConfig, type TelegramConfig, type TelegramUpdate } from './lib/telegram.js';
import {
  createLinkToken,
  hashLinkToken,
  TELEGRAM_LINK_TTL_MS,
  TelegramBotService,
} from './services/telegramBotService.js';
import { runAgentSweep, type SweepStoreResult } from './services/agentSweepService.js';

export interface AppDependencies {
  repo: StoreRepository;
  orchestratorOptions?: OrchestratorOptions;
  /** Defaults to true for Prisma (Supabase) production mode, false for isolated unit tests. */
  requireAuth?: boolean;
  /** Defaults to requireAuth so production enables rate limiting automatically. */
  enableRateLimit?: boolean;
  /** Optional fetch override for testing outbound approval webhooks. */
  webhookFetch?: typeof fetch;
  /** Optional fetch override for testing Google Sheets ingredient imports. */
  sheetFetch?: typeof fetch;
  /** Konfigurasi bot Telegram. Default dibaca dari env; null mematikan fitur (dipakai tes). */
  telegram?: TelegramConfig | null;
  /** Optional fetch override for testing Telegram Bot API calls. */
  telegramFetch?: typeof fetch;
  /** Secret untuk endpoint cron agen. Default dari env CRON_SECRET; null mematikan endpoint. */
  cronSecret?: string | null;
}

interface AuthedRequest extends Request {
  auth?: { userId: string; storeId: string; email: string };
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

const TIMING_DUMMY_HASH = hashPassword('timing-equalizer-not-a-real-account');

function getCurrentWibHour(): number {
  return (new Date().getUTCHours() + 7) % 24;
}

function isPureScenarioUpdateReason(reason?: string | null): boolean {
  if (!reason) return false;
  const hasScenarioUpdate =
    /(naik|turun|harga|%|persen|rp\.?\s*\d|\d+\s*(?:rb|ribu|k)|stok|basi|overstock)/i.test(
      reason
    );
  const hasMenuRejection =
    /(kurang\s+cocok|tidak\s+cocok|ga\s+cocok|gak\s+cocok|ganti|jangan|kecuali|hindari|tidak\s+mau|gamau|skip|batal|hapus|buang)/i.test(
      reason
    );
  return hasScenarioUpdate && !hasMenuRejection;
}

function serializeStore(store: {
  id: string;
  name: string;
  slug: string;
  businessType: string;
  city: string | null;
}) {
  return {
    id: store.id,
    name: store.name,
    slug: store.slug,
    business_type: store.businessType,
    city: store.city,
  };
}

function serializeUser(user: {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
}) {
  return {
    id: user.id,
    email: user.email,
    full_name: user.fullName,
    phone: user.phone,
  };
}

export function createApp({
  repo,
  orchestratorOptions,
  // Production selalu mewajibkan login, termasuk bila DATABASE_URL lupa diatur (repo in-memory).
  requireAuth = repo.kind === 'prisma' || process.env.NODE_ENV === 'production',
  enableRateLimit = requireAuth,
  webhookFetch,
  sheetFetch,
  telegram,
  telegramFetch,
  cronSecret: cronSecretOverride,
}: AppDependencies) {
  const app = express();
  const telegramConfig = telegram === undefined ? readTelegramConfig() : telegram;
  const telegramBot = telegramConfig
    ? new TelegramBotService(repo, telegramConfig, telegramFetch ?? fetch, orchestratorOptions)
    : null;
  const cronSecret =
    cronSecretOverride === undefined ? process.env.CRON_SECRET?.trim() || null : cronSecretOverride;
  const safeEqual = (a: string, b: string) => {
    const ab = Buffer.from(a);
    const bb = Buffer.from(b);
    return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
  };
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN
        ? process.env.CORS_ORIGIN.split(',')
            .map((o) => o.trim().replace(/\/+$/, ''))
            .filter(Boolean)
        : true,
      exposedHeaders: ['Content-Disposition'],
    })
  );
  app.use(express.json({ limit: '1mb' }));

  const noopLimiter = (_req: Request, _res: Response, next: NextFunction) => next();
  const aiRateLimit = enableRateLimit
    ? createRateLimiter({
        windowMs: 60_000,
        maxRequests: 15,
        keyPrefix: 'ai',
        message: 'Batas permintaan agen AI sementara tercapai. Tunggu sebentar lalu coba lagi.',
      })
    : noopLimiter;
  // Batas lebih ketat untuk login/daftar agar tebakan kata sandi massal tidak praktis.
  const authRateLimit = enableRateLimit
    ? createRateLimiter({
        windowMs: 60_000,
        maxRequests: 10,
        keyPrefix: 'auth',
        message: 'Terlalu banyak percobaan masuk. Tunggu satu menit lalu coba lagi.',
      })
    : noopLimiter;
  const publicRateLimit = enableRateLimit
    ? createRateLimiter({
        windowMs: 60_000,
        maxRequests: 40,
        keyPrefix: 'pub',
        message: 'Terlalu banyak permintaan dalam satu menit. Silakan coba lagi sebentar.',
      })
    : noopLimiter;

  const getStoreRepo = (req: AuthedRequest): StoreRepository => {
    if (req.auth?.storeId) {
      return repo.forStore(req.auth.storeId);
    }
    return repo;
  };

  const authMiddleware = (
    req: AuthedRequest,
    res: Response,
    next: NextFunction
  ) => {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) {
      const payload = verifyToken(header.slice(7).trim());
      if (payload) {
        req.auth = {
          userId: payload.userId,
          storeId: payload.storeId,
          email: payload.email,
        };
        next();
        return;
      }
      sendError(
        res,
        401,
        'INVALID_TOKEN',
        'Sesi Anda sudah berakhir. Silakan masuk kembali.'
      );
      return;
    }

    if (requireAuth) {
      sendError(
        res,
        401,
        'UNAUTHORIZED',
        'Silakan masuk terlebih dahulu untuk mengakses dasbor toko.'
      );
      return;
    }
    next();
  };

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
      model: resolveGeminiModel(process.env.GEMINI_MODEL),
      timestamp: new Date().toISOString(),
    });
  });

  // 2. Auth: Register SME + Create Store + Optional Starter Catalog
  app.post('/api/auth/register', authRateLimit, async (req: Request, res: Response) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Data pendaftaran tidak valid.',
        parsed.error.issues
      );
      return;
    }
    try {
      const storeSlug = slugifyStoreName(parsed.data.store_name);
      const { user, store } = await repo.createUserWithStore({
        email: parsed.data.email,
        passwordHash: hashPassword(parsed.data.password),
        fullName: parsed.data.full_name || `Pemilik ${parsed.data.store_name}`,
        phone: parsed.data.phone,
        storeName: parsed.data.store_name,
        storeSlug,
        businessType: parsed.data.business_type,
        city: parsed.data.city,
        includeStarterCatalog: parsed.data.include_starter_catalog,
      });
      const token = signToken({
        userId: user.id,
        storeId: store.id,
        email: user.email,
      });
      res.status(201).json({
        token,
        user: serializeUser(user),
        store: serializeStore(store),
      });
    } catch (err) {
      if (err instanceof StoreConflictError) {
        sendError(res, 409, err.code, err.message);
        return;
      }
      throw err;
    }
  });

  // 2b. Auth: Login
  app.post('/api/auth/login', authRateLimit, async (req: Request, res: Response) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Email atau kata sandi tidak valid.'
      );
      return;
    }
    const found = await repo.findUserByEmail(parsed.data.email);
    // Tetap jalankan scrypt walau email tidak terdaftar agar waktu respons tidak membocorkan akun.
    const passwordOk = verifyPassword(parsed.data.password, found?.passwordHash ?? TIMING_DUMMY_HASH);
    if (!found || !passwordOk) {
      sendError(res, 401, 'INVALID_CREDENTIALS', 'Email atau kata sandi salah.');
      return;
    }
    if (!found.store) {
      sendError(res, 404, 'STORE_NOT_FOUND', 'Toko untuk akun ini tidak ditemukan.');
      return;
    }
    const token = signToken({
      userId: found.id,
      storeId: found.store.id,
      email: found.email,
    });
    res.json({
      token,
      user: serializeUser(found),
      store: serializeStore(found.store),
    });
  });

  // 2c. Auth: Current Session Profile
  app.get('/api/auth/me', authMiddleware, async (req: AuthedRequest, res: Response) => {
    if (!req.auth) {
      const store = await repo.getStoreById(repo.storeId);
      res.json({
        user: null,
        store: store ? serializeStore(store) : null,
      });
      return;
    }
    const found = await repo.findUserById(req.auth.userId);
    if (!found || !found.store) {
      sendError(res, 401, 'UNAUTHORIZED', 'Akun tidak ditemukan.');
      return;
    }
    res.json({
      user: serializeUser(found),
      store: serializeStore(found.store),
    });
  });

  // 2d. Store Profile Update
  app.patch('/api/store', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const parsed = updateStoreSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Data toko tidak valid.'
      );
      return;
    }
    const storeId = req.auth?.storeId ?? repo.storeId;
    const updated = await repo.updateStore(storeId, {
      name: parsed.data.name,
      businessType: parsed.data.business_type,
      city: parsed.data.city,
    });
    res.json({ store: serializeStore(updated) });
  });

  // 2e. Catalog Management (Ingredients, Batches, Menus & BOM)
  app.get('/api/catalog', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const storeRepo = getStoreRepo(req);
    const now = new Date();
    const [store, ingredients, batches, menus, wasteLogs] = await Promise.all([
      repo.getStoreById(storeRepo.storeId),
      storeRepo.getIngredients(),
      storeRepo.getBatches(),
      storeRepo.getMenus(),
      storeRepo.getBatchWasteLogs(),
    ]);

    const unitCosts = Object.fromEntries(
      ingredients.map((i) => [i.code, i.currentUnitCostRp])
    );

    res.json({
      store: store ? serializeStore(store) : null,
      ingredients: ingredients.map((ing) => {
        const ingBatches = batches.filter((b) => b.ingredientCode === ing.code);
        const usableQty = ingBatches
          .filter(
            (b) =>
              b.status === 'AVAILABLE' &&
              b.remainingQty > 0 &&
              b.expiresAt.getTime() > now.getTime()
          )
          .reduce((acc, b) => acc + b.remainingQty, 0);
        return {
          id: ing.id,
          code: ing.code,
          name: ing.name,
          unit: ing.unit,
          current_unit_cost_rp: ing.currentUnitCostRp,
          default_shelf_life_days: ing.defaultShelfLifeDay,
          is_critical: ing.isCritical,
          usable_qty: Math.round(usableQty),
          batches: ingBatches.map((b) => ({
            id: b.id,
            batch_code: b.batchCode,
            remaining_qty: b.remainingQty,
            expires_at: b.expiresAt,
            status: b.status,
          })),
        };
      }),
      menus: menus.map((m) => {
        const econ = computeMenuEconomics({
          basePriceRp: m.basePriceRp,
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
          id: m.id,
          code: m.code,
          name: m.name,
          category: m.category,
          base_price_rp: m.basePriceRp,
          other_cost_rp: m.otherCostRp,
          packaging_cost_rp: m.packagingCostRp,
          packaging_included_in_hpp: m.packagingIncludedInHpp,
          production_mode: m.productionMode,
          is_active: m.isActive,
          hpp_rp: econ.hppRp,
          cm_rp: econ.cmRp,
          cm_pct: econ.cmPct,
          recipes: m.recipes.map((r) => ({
            ingredient_code: r.ingredientCode,
            qty_per_serving: r.qtyPerServing,
          })),
        };
      }),
      waste_summary: buildWasteAnalyticsSummary({
        storeId: storeRepo.storeId,
        ingredients,
        batches,
        wasteLogs,
        now,
      }),
    });
  });

  app.post(
    '/api/catalog/ingredients',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const parsed = createIngredientSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Data bahan tidak valid.'
        );
        return;
      }
      try {
        const created = await getStoreRepo(req).createIngredient({
          code: parsed.data.code,
          name: parsed.data.name,
          unit: parsed.data.unit,
          currentUnitCostRp: parsed.data.current_unit_cost_rp,
          defaultShelfLifeDay: parsed.data.default_shelf_life_days,
          isCritical: parsed.data.is_critical,
          initialStockQty: parsed.data.initial_stock_qty,
          initialDteDays: parsed.data.initial_dte_days,
        });
        invalidateWhatIfBaselineCache(getStoreRepo(req).storeId);
        res.status(201).json({ ingredient: created });
      } catch (err) {
        if (err instanceof StoreConflictError) {
          sendError(res, 409, err.code, err.message);
          return;
        }
        throw err;
      }
    }
  );

  app.patch(
    '/api/catalog/ingredients/:id',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const parsed = updateIngredientSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Data update bahan tidak valid.'
        );
        return;
      }
      try {
        const updated = await getStoreRepo(req).updateIngredient(String(req.params.id), {
          name: parsed.data.name,
          unit: parsed.data.unit,
          currentUnitCostRp: parsed.data.current_unit_cost_rp,
          defaultShelfLifeDay: parsed.data.default_shelf_life_days,
          isCritical: parsed.data.is_critical,
        });
        invalidateWhatIfBaselineCache(getStoreRepo(req).storeId);
        res.json({ ingredient: updated });
      } catch (err) {
        if (err instanceof StoreNotFoundError) {
          sendError(res, 404, err.code, err.message);
          return;
        }
        throw err;
      }
    }
  );

  app.delete(
    '/api/catalog/ingredients/:id',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      try {
        await getStoreRepo(req).deleteIngredient(String(req.params.id));
        invalidateWhatIfBaselineCache(getStoreRepo(req).storeId);
        res.status(204).end();
      } catch (err) {
        if (err instanceof StoreNotFoundError) {
          sendError(res, 404, err.code, err.message);
          return;
        }
        throw err;
      }
    }
  );

  app.post(
    '/api/catalog/batches',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const parsed = createBatchSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Data batch stok tidak valid.'
        );
        return;
      }
      const expiresAt = new Date(parsed.data.expires_at);
      if (Number.isNaN(expiresAt.getTime())) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Format tanggal kedaluwarsa tidak valid.');
        return;
      }
      try {
        const batch = await getStoreRepo(req).createBatch({
          ingredientId: parsed.data.ingredient_id,
          batchCode: parsed.data.batch_code,
          remainingQty: parsed.data.remaining_qty,
          expiresAt,
        });
        res.status(201).json({ batch });
      } catch (err) {
        if (err instanceof StoreNotFoundError) {
          sendError(res, 404, err.code, err.message);
          return;
        }
        throw err;
      }
    }
  );

  // Record root-cause reason for expired/blocked waste batch (zero food-safety bypass)
  app.patch(
    '/api/catalog/batches/:id/waste',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const parsed = logBatchWasteSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Alasan waste tidak valid.'
        );
        return;
      }
      const storeRepo = getStoreRepo(req);
      const batchId = String(req.params.id ?? '');
      const now = new Date();
      const [ingredients, batches] = await Promise.all([
        storeRepo.getIngredients(),
        storeRepo.getBatches(),
      ]);
      const batch = batches.find((b) => b.id === batchId);
      if (!batch) {
        sendError(res, 404, 'BATCH_NOT_FOUND', 'Batch stok tidak ditemukan.');
        return;
      }
      const isExpired =
        batch.status === 'EXPIRED_BLOCKED' || batch.expiresAt.getTime() <= now.getTime();
      if (!isExpired) {
        sendError(
          res,
          409,
          'BATCH_NOT_EXPIRED',
          'Batch ini belum kedaluwarsa dan masih layak pakai.'
        );
        return;
      }

      const logged = await storeRepo.saveBatchWasteLog(
        batch.id,
        parsed.data.reason,
        parsed.data.note
      );
      const waste_summary = buildWasteAnalyticsSummary({
        storeId: storeRepo.storeId,
        ingredients,
        batches,
        wasteLogs: await storeRepo.getBatchWasteLogs(),
        now,
      });
      res.json({
        batch_id: batch.id,
        logged,
        waste_summary,
      });
    }
  );

  app.post(
    '/api/catalog/menus',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const parsed = createMenuSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Data menu tidak valid.'
        );
        return;
      }
      try {
        const menu = await getStoreRepo(req).createMenu({
          code: parsed.data.code,
          name: parsed.data.name,
          category: parsed.data.category,
          basePriceRp: parsed.data.base_price_rp,
          otherCostRp: parsed.data.other_cost_rp,
          packagingCostRp: parsed.data.packaging_cost_rp,
          packagingIncludedInHpp: parsed.data.packaging_included_in_hpp,
          productionMode: parsed.data.production_mode,
          prepTimeMinutes: parsed.data.prep_time_minutes,
          isActive: parsed.data.is_active,
          recipes: parsed.data.recipes.map((r) => ({
            ingredientCode: r.ingredient_code,
            qtyPerServing: r.qty_per_serving,
          })),
        });
        invalidateWhatIfBaselineCache(getStoreRepo(req).storeId);
        res.status(201).json({ menu });
      } catch (err) {
        if (err instanceof StoreConflictError) {
          sendError(res, 409, err.code, err.message);
          return;
        }
        throw err;
      }
    }
  );

  app.patch(
    '/api/catalog/menus/:id',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const parsed = updateMenuSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Data update menu tidak valid.'
        );
        return;
      }
      try {
        const menu = await getStoreRepo(req).updateMenu(String(req.params.id), {
          name: parsed.data.name,
          category: parsed.data.category,
          basePriceRp: parsed.data.base_price_rp,
          otherCostRp: parsed.data.other_cost_rp,
          packagingCostRp: parsed.data.packaging_cost_rp,
          packagingIncludedInHpp: parsed.data.packaging_included_in_hpp,
          productionMode: parsed.data.production_mode,
          prepTimeMinutes: parsed.data.prep_time_minutes,
          isActive: parsed.data.is_active,
          recipes: parsed.data.recipes?.map((r) => ({
            ingredientCode: r.ingredient_code,
            qtyPerServing: r.qty_per_serving,
          })),
        });
        invalidateWhatIfBaselineCache(getStoreRepo(req).storeId);
        res.json({ menu });
      } catch (err) {
        if (err instanceof StoreNotFoundError) {
          sendError(res, 404, err.code, err.message);
          return;
        }
        throw err;
      }
    }
  );

  app.delete(
    '/api/catalog/menus/:id',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      try {
        await getStoreRepo(req).deleteMenu(String(req.params.id));
        invalidateWhatIfBaselineCache(getStoreRepo(req).storeId);
        res.status(204).end();
      } catch (err) {
        if (err instanceof StoreNotFoundError) {
          sendError(res, 404, err.code, err.message);
          return;
        }
        throw err;
      }
    }
  );

  // Import POS Transaction CSV (POS-agnostic file ingestion)
  app.post(
    '/api/catalog/orders/import-csv',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const parsed = importOrdersCsvSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Isi CSV tidak valid.',
          parsed.error.issues
        );
        return;
      }

      try {
        const storeRepo = getStoreRepo(req);
        const menus = await storeRepo.getMenus();
        const csvResult = parsePosOrdersCsv(
          parsed.data.csv_text,
          menus,
          parsed.data.preset
        );
        if (csvResult.orders.length === 0) {
          sendError(
            res,
            400,
            'CSV_NO_MATCHED_ROWS',
            csvResult.unmatchedMenus.length > 0
              ? `Tidak ada menu yang cocok dengan katalog toko (tidak dikenal: ${csvResult.unmatchedMenus.slice(0, 3).join(', ')}).`
              : 'Tidak ada baris transaksi valid di file CSV.'
          );
          return;
        }

        if (parsed.data.dry_run) {
          res.json({
            dry_run: true,
            detected_preset: csvResult.detectedPreset,
            mapped_columns: csvResult.mappedColumns,
            total_rows: csvResult.totalRows,
            matched_rows: csvResult.matchedRows,
            orders_detected: csvResult.orders.length,
            preview_orders: csvResult.orders.slice(0, 5).map((order) => ({
              receipt_id: order.receiptId,
              sales_channel: order.salesChannel,
              is_new_customer: order.isNewCustomer,
              ordered_at: order.orderedAt.toISOString(),
              items: order.items.map((it) => ({
                menu_code: it.menuCode,
                qty: it.qty,
              })),
            })),
            unmatched_menus: csvResult.unmatchedMenus,
          });
          return;
        }

        const saved = await storeRepo.importOrders(csvResult.orders);
        invalidateWhatIfBaselineCache(storeRepo.storeId);
        res.status(201).json({
          total_rows: csvResult.totalRows,
          matched_rows: csvResult.matchedRows,
          imported_orders: saved.importedOrders,
          imported_items: saved.importedItems,
          skipped_receipts: saved.skippedReceipts,
          unmatched_menus: csvResult.unmatchedMenus,
          detected_preset: csvResult.detectedPreset,
          mapped_columns: csvResult.mappedColumns,
        });
      } catch (err) {
        sendError(
          res,
          400,
          'CSV_PARSE_ERROR',
          err instanceof Error ? err.message : 'Gagal membaca file CSV.'
        );
      }
    }
  );

  // Fetch & Parse Google Sheets URL into editable ingredient rows
  app.post(
    '/api/catalog/ingredients/fetch-sheet',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const parsed = fetchIngredientSheetSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Tautan spreadsheet tidak valid.'
        );
        return;
      }
      try {
        const result = await fetchIngredientsFromGoogleSheet(
          parsed.data.sheet_url,
          sheetFetch
        );
        res.json({
          source_url: result.sourceUrl,
          items: result.items,
        });
      } catch (err) {
        sendError(
          res,
          400,
          'SHEET_IMPORT_ERROR',
          err instanceof Error ? err.message : 'Gagal membaca tautan spreadsheet.'
        );
      }
    }
  );

  // Batch Import Ingredients (from reviewed XLSX / CSV / Google Sheets preview)
  app.post(
    '/api/catalog/ingredients/import-batch',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const parsed = batchImportIngredientsSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Data bahan baku tidak valid.',
          parsed.error.issues
        );
        return;
      }

      const storeRepo = getStoreRepo(req);
      const existing = await storeRepo.getIngredients();
      const byName = new Map(existing.map((i) => [i.name.toLowerCase(), i]));

      let createdCount = 0;
      let updatedCount = 0;

      for (const item of parsed.data.items) {
        const found = byName.get(item.name.toLowerCase());
        if (found) {
          await storeRepo.updateIngredient(found.id, {
            currentUnitCostRp: item.current_unit_cost_rp,
            defaultShelfLifeDay: item.default_shelf_life_days,
            unit: item.unit,
          });
          if (item.initial_stock_qty && item.initial_stock_qty > 0) {
            const dteDays = item.initial_dte_days ?? item.default_shelf_life_days;
            await storeRepo.createBatch({
              ingredientId: found.id,
              remainingQty: item.initial_stock_qty,
              expiresAt: new Date(Date.now() + dteDays * 86_400_000),
            });
          }
          updatedCount += 1;
        } else {
          const created = await storeRepo.createIngredient({
            name: item.name,
            unit: item.unit,
            currentUnitCostRp: item.current_unit_cost_rp,
            defaultShelfLifeDay: item.default_shelf_life_days,
            isCritical: item.is_critical,
            initialStockQty: item.initial_stock_qty,
            initialDteDays: item.initial_dte_days,
          });
          byName.set(created.name.toLowerCase(), created);
          createdCount += 1;
        }
      }

      invalidateWhatIfBaselineCache(storeRepo.storeId);
      res.status(201).json({
        created_count: createdCount,
        updated_count: updatedCount,
        total_processed: createdCount + updatedCount,
      });
    }
  );

  // R&D & Market Trends (Product Ideation Agent + HITL Apply to Catalog)
  app.get('/api/rnd/trends', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const storeRepo = getStoreRepo(req);
    const store = await storeRepo.getStoreById(storeRepo.storeId);
    res.json({
      business_type: store?.businessType ?? 'COFFEE_SHOP',
      trends: getMarketTrends(store?.businessType),
    });
  });

  app.post('/api/rnd/ideate', authMiddleware, aiRateLimit, async (req: AuthedRequest, res: Response) => {
    const parsed = rndIdeateSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Input riset produk R&D tidak valid.',
        parsed.error.issues
      );
      return;
    }
    const result = await ideateRndProducts(getStoreRepo(req), {
      goalText: parsed.data.goal_text,
      trendId: parsed.data.trend_id,
      targetPriceRp: parsed.data.target_price_rp,
      targetMarginPct: parsed.data.target_margin_pct,
    });
    res.json(result);
  });

  app.post('/api/rnd/apply', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const parsed = rndApplyProductSchema.safeParse(req.body);
    if (!parsed.success) {
      sendError(
        res,
        400,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Payload produk R&D tidak valid.',
        parsed.error.issues
      );
      return;
    }
    const applied = await applyRndProductToCatalog(getStoreRepo(req), parsed.data);
    invalidateWhatIfBaselineCache(getStoreRepo(req).storeId);
    res.status(201).json({
      menu: applied.menu,
      created_ingredients: applied.createdIngredients,
    });
  });

  // Live Operations Control Center (Recent Orders, Active/Paused Rules & Local ML Telemetry)
  app.get('/api/operations/live', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const storeRepo = getStoreRepo(req);
    const [ingredients, batches, orders, promos, upsells, menus] = await Promise.all([
      storeRepo.getIngredients(),
      storeRepo.getBatches(),
      storeRepo.getOrders(),
      storeRepo.getPromoRules(['ACTIVE', 'PAUSED', 'EXHAUSTED']),
      storeRepo.getUpsellRules(['ACTIVE', 'PAUSED', 'EXHAUSTED']),
      storeRepo.getMenus(),
    ]);
    const activePromos = promos.filter((p) => p.status === 'ACTIVE');
    const prefetched = { ingredients, batches, menus, orders, activePromos };
    const [mlTelemetry, whatIfBaselines] = await Promise.all([
      runLocalMlTelemetry(storeRepo, prefetched),
      getWhatIfBaselinesForStore(storeRepo, prefetched),
    ]);

    const menuNames = Object.fromEntries(menus.map((m) => [m.code, m.name]));
    const recentOrders = [...orders]
      .sort((a, b) => b.orderedAt.getTime() - a.orderedAt.getTime())
      .slice(0, 25)
      .map((o) => ({
        id: o.id,
        receipt_id: o.receiptId,
        sales_channel: o.salesChannel,
        is_new_customer: o.isNewCustomer,
        total_net_rp: o.totalNetRp,
        total_discount_rp: o.totalDiscountRp,
        ordered_at: o.orderedAt,
        items: o.items.map((it) => ({
          menu_code: it.menuCode,
          menu_name: menuNames[it.menuCode] ?? it.menuCode,
          qty: it.qty,
          unit_price_rp: it.unitPriceRp,
        })),
      }));

    res.json({
      recent_orders: recentOrders,
      promo_rules: promos.map((p) => ({
        id: p.id,
        rule_type: p.ruleType,
        target_menu_code: p.targetMenuCode,
        title: humanizeCodes(p.title, menuNames),
        discount_amount_rp: p.discountAmountRp,
        active_start_hour: p.activeStartHour,
        active_end_hour: p.activeEndHour,
        status: p.status,
      })),
      upsell_rules: upsells.map((u) => ({
        id: u.id,
        anchor_menu_code: u.anchorMenuCode,
        upsell_menu_code: u.upsellMenuCode,
        upsell_menu_name: u.upsellMenuName,
        title: humanizeCodes(u.title, menuNames),
        promo_price_rp: u.promoPriceRp,
        max_quota: u.maxQuota,
        used_quota: u.usedQuota,
        remaining_quota: Math.max(0, u.maxQuota - u.usedQuota),
        active_start_hour: u.activeStartHour,
        active_end_hour: u.activeEndHour,
        status: u.status,
      })),
      ml_telemetry: mlTelemetry,
      what_if_baselines: whatIfBaselines,
    });
  });

  // Pause / Resume Live Promo or Upsell Rule
  app.patch(
    '/api/operations/rules/:kind/:id',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const kind = String(req.params.kind);
      if (kind !== 'promo' && kind !== 'upsell') {
        sendError(res, 400, 'INVALID_RULE_KIND', 'Jenis aturan harus promo atau upsell.');
        return;
      }
      const parsed = toggleRuleStatusSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Status harus ACTIVE atau PAUSED.');
        return;
      }
      try {
        const updated = await getStoreRepo(req).updateRuleStatus(
          kind,
          String(req.params.id),
          parsed.data.status
        );
        res.json({ rule: updated });
      } catch (err) {
        if (err instanceof StoreNotFoundError) {
          sendError(res, 404, err.code, err.message);
          return;
        }
        throw err;
      }
    }
  );

  // Local ML Price Elasticity & Multi-Channel What-If Simulator (0 LLM tokens)
  app.post(
    '/api/analytics/what-if',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const parsed = whatIfSimulationSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Parameter simulasi What-If tidak valid.'
        );
        return;
      }
      const sim = await runWhatIfForMenu(getStoreRepo(req), {
        menuCode: parsed.data.menu_code,
        costShockPct: parsed.data.cost_shock_pct,
        priceChangePct: parsed.data.price_change_pct,
        channel: parsed.data.channel,
        voucherRp: parsed.data.voucher_rp,
      });
      if (!sim) {
        sendError(res, 404, 'MENU_NOT_FOUND', 'Menu tidak ditemukan.');
        return;
      }
      res.json(sim);
    }
  );

  // Preset skenario (menimpa stok & harga bahan) hanya untuk pengujian / mode lokal tanpa login.
  if (!requireAuth) {
    app.post('/api/presets/:mode/load', authMiddleware, async (req: AuthedRequest, res: Response) => {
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

      const result = await getStoreRepo(req).loadPreset(modeParsed.data, {
        clearFeedbackMemory: clearMemory,
      });
      invalidateWhatIfBaselineCache(getStoreRepo(req).storeId);
      res.json({
        ...result,
        clear_feedback_memory: clearMemory,
      });
    });
  }

  // 3. Dashboard Overview (KPIs, Proactive Anomaly Watchdog, Radar DOI/DTE, 4 Quadrants)
  app.get('/api/dashboard/overview', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const storeRepo = getStoreRepo(req);
    const now = new Date();
    const [
      store,
      activePreset,
      ingredients,
      batches,
      menus,
      orderSummary,
      activePromos,
      activeUpsells,
      recentRuns,
      rejectionMemory,
    ] = await Promise.all([
      repo.getStoreById(storeRepo.storeId),
      storeRepo.getActivePreset(),
      storeRepo.getIngredients(),
      storeRepo.getBatches(),
      storeRepo.getMenus(),
      storeRepo.getOrderAnalyticsSummary(),
      storeRepo.getPromoRules(['ACTIVE']),
      storeRepo.getUpsellRules(['ACTIVE']),
      storeRepo.getRecentAgentRuns(10),
      storeRepo.getRecentRejectionReasons(5),
    ]);

    const latestRun = recentRuns[0] ?? null;

    const anomalies = await detectStoreAnomalies(storeRepo, {
      ingredients,
      batches,
      menus,
      orderSummary,
      activePromos,
    });

    const pendingApprovalRun = recentRuns.find(
      (r) => r.status === 'PENDING_APPROVAL'
    );

    const unitCosts = Object.fromEntries(
      ingredients.map((i) => [i.code, i.currentUnitCostRp])
    );

    const qtyByMenu = new Map<string, number>();
    const ordersByMenu = new Map<string, number>();
    const newCustByMenu = new Map<string, number>();
    const coPurchaseByMenu = new Map<string, number>();
    for (const [code, stat] of Object.entries(orderSummary.byMenu)) {
      qtyByMenu.set(code, stat.qtySold);
      ordersByMenu.set(code, stat.ordersWithMenu);
      newCustByMenu.set(code, stat.newCustOrdersWithMenu);
      coPurchaseByMenu.set(code, stat.coPurchaseOrdersWithMenu);
    }

    const totalOrders = orderSummary.totalOrders;
    const totalNewCust = orderSummary.totalNewCustOrders;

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

    const daySpan = orderSummary.daySpan;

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
          dailyUsage += ((qtyByMenu.get(m.code) ?? 0) / daySpan) * rec.qtyPerServing;
        }
      }
      const doiDays = dailyUsage > 0 ? round2(usableQty / dailyUsage) : 0;
      const isOverstock = dteDays > 0 && doiDays > dteDays;
      // Same formula as the watchdog: stock that will not be used before the earliest batch expires
      const atRiskQty = isOverstock
        ? Math.max(0, Math.round(usableQty - dailyUsage * dteDays))
        : 0;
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
        atRiskQty,
        atRiskValueRp: Math.round(atRiskQty * ing.currentUnitCostRp),
      };
    });

    res.json({
      store: store ? serializeStore(store) : null,
      active_preset: activePreset,
      kpis: {
        active_menu_count: menus.filter((m) => m.isActive).length,
        total_orders_60d: totalOrders,
        critical_inventory_count: inventoryRadar.filter(
          (r) => r.status === 'KRITIS'
        ).length,
        anomaly_count: anomalies.length,
        waste_risk_value_rp: inventoryRadar.reduce((acc, r) => acc + r.atRiskValueRp, 0),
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
      latest_run_id: latestRun?.id ?? null,
      pending_approval_run_id: pendingApprovalRun?.id ?? null,
    });
  });

  const serializeAgentRunDetail = (
    run: NonNullable<Awaited<ReturnType<StoreRepository['getAgentRun']>>>,
    approval: Awaited<ReturnType<StoreRepository['getApprovalByRunId']>>
  ) => ({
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

  // 3b. List recent agent runs (batched approvals + latest_run_detail to eliminate N+1 & client waterfall)
  app.get('/api/agent/runs', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const storeRepo = getStoreRepo(req);
    const runs = await storeRepo.getRecentAgentRuns(12);
    const latestRunId = runs[0]?.id ?? null;
    const [approvalsByRun, latestRunDetailRaw] = await Promise.all([
      storeRepo.getApprovalsByRunIds(runs.map((r) => r.id)),
      latestRunId ? storeRepo.getAgentRun(latestRunId) : Promise.resolve(null),
    ]);
    const enriched = runs.map((r) => {
      const apr = approvalsByRun[r.id] ?? null;
      return {
        run_id: r.id,
        parent_run_id: r.parentRunId,
        mode: r.mode,
        trigger_type: r.triggerType,
        trigger_text: r.triggerText,
        status: r.status,
        used_fallback: r.usedFallback,
        tool_output_tokens: r.toolOutputTokens,
        started_at: r.startedAt,
        approval_id: apr?.id ?? null,
        approval_status: apr?.status ?? null,
        headline: apr?.proposedPayload.headline ?? null,
      };
    });
    const latest_run_detail = latestRunDetailRaw
      ? serializeAgentRunDetail(
          latestRunDetailRaw,
          approvalsByRun[latestRunDetailRaw.id] ?? null
        )
      : null;
    res.json({ runs: enriched, latest_run_detail });
  });

  // 4. Trigger Agent Investigation
  app.post('/api/agent/runs', authMiddleware, aiRateLimit, async (req: AuthedRequest, res: Response) => {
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
      getStoreRepo(req),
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

  // 5. Polling Agent Trace + HITL Proposal (parallelized)
  app.get('/api/agent/runs/:runId', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const storeRepo = getStoreRepo(req);
    const runId = String(req.params.runId ?? '');
    const [run, approval] = await Promise.all([
      storeRepo.getAgentRun(runId),
      storeRepo.getApprovalByRunId(runId),
    ]);
    if (!run) {
      sendError(res, 404, 'RUN_NOT_FOUND', 'Siklus agen tidak ditemukan.');
      return;
    }

    res.json(serializeAgentRunDetail(run, approval));
  });

  // 6. Human-in-the-Loop Decision Gate
  app.post(
    '/api/agent/runs/:runId/decision',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const storeRepo = getStoreRepo(req);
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
        const approval = await storeRepo.applyHitlDecision({
          runId,
          decision: parsed.data.decision,
          physicalStockConfirmed: parsed.data.physical_stock_confirmed,
          modifiedMaxQuota: parsed.data.modified_max_quota,
          rejectionReason: parsed.data.rejection_reason,
        });

        let replanRunId: string | null = null;
        if (parsed.data.decision === 'REJECT' && parsed.data.trigger_replan) {
          const prevRun = await storeRepo.getAgentRun(runId);
          if (prevRun) {
            const baseTrigger = prevRun.triggerText
              .replace(/\s*\(Re-plan:[\s\S]*$/i, '')
              .trim();

            const excludedSet = new Set<string>(parsed.data.excluded_menu_codes ?? []);
            const visitedRunIds = new Set<string>();
            let cursor: typeof prevRun | null = prevRun;
            let depth = 0;

            while (cursor && depth < 10 && !visitedRunIds.has(cursor.id)) {
              visitedRunIds.add(cursor.id);
              const approval = await storeRepo.getApprovalByRunId(cursor.id);
              const reasonForRun =
                cursor.id === prevRun.id
                  ? parsed.data.rejection_reason
                  : approval?.rejectionReason;
              const shouldExcludeUpsells = !isPureScenarioUpdateReason(reasonForRun);
              if (
                approval &&
                shouldExcludeUpsells &&
                (approval.status === 'REJECTED' || cursor.id === prevRun.id)
              ) {
                for (const upsell of approval.proposedPayload.upsellActions ?? []) {
                  if (upsell.upsellMenuCode) {
                    excludedSet.add(upsell.upsellMenuCode);
                  }
                }
              }
              cursor = cursor.parentRunId
                ? await storeRepo.getAgentRun(cursor.parentRunId)
                : null;
              depth += 1;
            }

            const accumulatedExcludedCodes = Array.from(excludedSet);
            const replanRun = await runAgentInvestigation(
              storeRepo,
              {
                triggerType: prevRun.triggerType,
                triggerText: `${baseTrigger} (Re-plan: ${parsed.data.rejection_reason})`,
                parentRunId: prevRun.id,
                excludedMenuCodes: accumulatedExcludedCodes,
              },
              orchestratorOptions
            );
            replanRunId = replanRun.id;
          }
        }

        let webhookDispatch: Awaited<ReturnType<typeof dispatchApprovalWebhook>> | null = null;
        if (
          parsed.data.webhook_url &&
          (parsed.data.decision === 'APPROVE' || parsed.data.decision === 'MODIFY_APPROVE')
        ) {
          const store = await storeRepo.getStoreById(storeRepo.storeId);
          webhookDispatch = await dispatchApprovalWebhook({
            webhookUrl: parsed.data.webhook_url,
            store,
            approval,
            fetchImpl: webhookFetch,
          });
        }

        if (telegramBot) {
          // Jaga Telegram tetap sinkron saat keputusan diambil dari web. Gagal kirim tidak membatalkan keputusan.
          await telegramBot
            .notifyDecisionFromWeb(storeRepo.storeId, approval)
            .catch((err: Error) => console.warn('[Telegram] Gagal mengirim status keputusan:', err.message));
        }

        res.json({
          approval_id: approval.id,
          status: approval.status,
          proposed_max_quota: approval.proposedMaxQuota,
          modified_max_quota: approval.modifiedMaxQuota,
          rejection_reason: approval.rejectionReason,
          replan_run_id: replanRunId,
          webhook_dispatch: webhookDispatch
            ? {
                attempted: webhookDispatch.attempted,
                sent: webhookDispatch.sent,
                status_code: webhookDispatch.statusCode,
                target_host: webhookDispatch.targetHost,
                error: webhookDispatch.error,
              }
            : null,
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

  // 6b. Agen proaktif: watchdog menemukan masalah, agen menyusun saran (menunggu keputusan),
  // lalu pemilik diberi tahu lewat Telegram. Agen tidak pernah mengaktifkan promo sendiri.
  const serializeSweepResult = (r: SweepStoreResult) => ({
    store_id: r.storeId,
    status: r.status,
    run_id: r.runId,
    anomaly_title: r.anomalyTitle,
    notified: r.notified,
  });
  const notifyPending = telegramBot
    ? (storeRepo: StoreRepository, runId: string) => telegramBot.notifyPendingApproval(storeRepo, runId)
    : undefined;

  app.post('/api/agent/sweep', authMiddleware, aiRateLimit, async (req: AuthedRequest, res: Response) => {
    const storeRepo = getStoreRepo(req);
    const [result] = await runAgentSweep({
      repo,
      storeIds: [storeRepo.storeId],
      orchestratorOptions,
      notify: notifyPending,
    });
    res.json(serializeSweepResult(result!));
  });

  // Dipanggil penjadwal (Vercel Cron mengirim GET dengan header Authorization: Bearer CRON_SECRET).
  const cronSweepHandler = async (req: Request, res: Response) => {
    if (!cronSecret) {
      sendError(res, 404, 'NOT_FOUND', 'Endpoint API tidak ditemukan.');
      return;
    }
    if (!safeEqual(req.get('authorization') ?? '', `Bearer ${cronSecret}`)) {
      sendError(res, 401, 'UNAUTHORIZED', 'Akses penjadwal ditolak.');
      return;
    }
    const storeIds = await repo.listStoreIds();
    const results = await runAgentSweep({
      repo,
      storeIds,
      orchestratorOptions,
      notify: notifyPending,
      // Sisakan waktu sebelum batas 30 detik fungsi serverless.
      deadlineAt: Date.now() + 22_000,
    });
    res.json({
      checked: results.length,
      proposed: results.filter((r) => r.status === 'PROPOSED').length,
      results: results.map(serializeSweepResult),
    });
  };
  app.get('/api/cron/agent-sweep', cronSweepHandler);
  app.post('/api/cron/agent-sweep', cronSweepHandler);

  // 6c. Tautan Telegram pemilik
  app.get('/api/notifications/telegram', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const storeRepo = getStoreRepo(req);
    const link = await repo.getTelegramLink(storeRepo.storeId);
    const botUsername = telegramBot ? await telegramBot.client.getBotUsername().catch(() => null) : null;
    res.json({
      configured: Boolean(telegramBot),
      bot_username: botUsername || null,
      linked: Boolean(link?.chatId),
      telegram_username: link?.chatId ? link.username : null,
      linked_at: link?.chatId ? link.linkedAt : null,
    });
  });

  app.post('/api/notifications/telegram/link', authMiddleware, async (req: AuthedRequest, res: Response) => {
    if (!telegramBot) {
      sendError(res, 503, 'TELEGRAM_NOT_CONFIGURED', 'Bot Telegram belum diaktifkan di server.');
      return;
    }
    const botUsername = await telegramBot.client.getBotUsername().catch(() => '');
    if (!botUsername) {
      sendError(res, 502, 'TELEGRAM_UNREACHABLE', 'Tidak dapat menghubungi Telegram. Coba lagi sebentar lagi.');
      return;
    }
    const storeRepo = getStoreRepo(req);
    const token = createLinkToken();
    const expiresAt = new Date(Date.now() + TELEGRAM_LINK_TTL_MS);
    await repo.saveTelegramLinkToken(storeRepo.storeId, hashLinkToken(token), expiresAt);
    res.json({ deep_link: `https://t.me/${botUsername}?start=${token}`, expires_at: expiresAt });
  });

  app.delete('/api/notifications/telegram', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const storeRepo = getStoreRepo(req);
    await repo.deleteTelegramLink(storeRepo.storeId);
    res.json({ linked: false });
  });

  app.post('/api/notifications/telegram/test', authMiddleware, async (req: AuthedRequest, res: Response) => {
    if (!telegramBot) {
      sendError(res, 503, 'TELEGRAM_NOT_CONFIGURED', 'Bot Telegram belum diaktifkan di server.');
      return;
    }
    const storeRepo = getStoreRepo(req);
    let sent = false;
    try {
      sent = await telegramBot.sendTestMessage(storeRepo.storeId);
    } catch {
      sendError(res, 502, 'TELEGRAM_UNREACHABLE', 'Pesan uji gagal dikirim ke Telegram.');
      return;
    }
    if (!sent) {
      sendError(res, 409, 'TELEGRAM_NOT_LINKED', 'Hubungkan Telegram terlebih dahulu.');
      return;
    }
    res.json({ sent: true });
  });

  // 6d. Webhook bot Telegram. Telegram wajib mengirim secret yang sama dengan TELEGRAM_WEBHOOK_SECRET,
  // agar tidak ada pihak lain yang bisa memalsukan klik tombol Setujui/Tolak.
  app.post('/api/telegram/webhook', async (req: Request, res: Response) => {
    if (!telegramBot || !telegramConfig) {
      sendError(res, 404, 'NOT_FOUND', 'Endpoint API tidak ditemukan.');
      return;
    }
    if (!telegramConfig.webhookSecret) {
      sendError(res, 503, 'TELEGRAM_WEBHOOK_SECRET_MISSING', 'TELEGRAM_WEBHOOK_SECRET wajib diatur.');
      return;
    }
    if (!safeEqual(req.get('x-telegram-bot-api-secret-token') ?? '', telegramConfig.webhookSecret)) {
      sendError(res, 401, 'UNAUTHORIZED', 'Secret webhook tidak valid.');
      return;
    }
    const update = req.body as TelegramUpdate;
    if (typeof update?.update_id !== 'number') {
      sendError(res, 400, 'VALIDATION_ERROR', 'Update Telegram tidak valid.');
      return;
    }
    try {
      await telegramBot.handleUpdate(update);
    } catch (err) {
      // Tetap balas 200 agar Telegram tidak mengulang update yang sama terus-menerus.
      console.error('[Telegram] Gagal memproses update', err);
    }
    res.json({ ok: true });
  });

  // Shared storefront config builder
  const buildStorefrontPayload = async (
    storeRepo: StoreRepository,
    simHour: number
  ) => {
    const [allMenus, activePromos, activeUpsells, batches] = await Promise.all([
      storeRepo.getMenus(),
      storeRepo.getPromoRules(['ACTIVE']),
      storeRepo.getUpsellRules(['ACTIVE']),
      storeRepo.getBatches(),
    ]);
    // Menu yang dinonaktifkan pemilik tidak tampil di halaman toko.
    const menus = allMenus.filter((m) => m.isActive);
    const menuNamesByCode = Object.fromEntries(allMenus.map((m) => [m.code, m.name]));

    // Sisa porsi per menu dari stok layak pakai (FEFO), supaya pembeli melihat "Habis" sebelum checkout.
    const nowMs = Date.now();
    const usableByIngredient = new Map<string, number>();
    for (const b of batches) {
      if (b.status !== 'AVAILABLE' || b.remainingQty <= 0 || b.expiresAt.getTime() <= nowMs) continue;
      usableByIngredient.set(b.ingredientCode, (usableByIngredient.get(b.ingredientCode) ?? 0) + b.remainingQty);
    }
    const availableServings = new Map<string, number | null>(
      menus.map((m) => {
        const perIngredient = m.recipes
          .filter((r) => r.qtyPerServing > 0)
          .map((r) =>
            Math.floor(((usableByIngredient.get(r.ingredientCode) ?? 0) + STOCK_EPSILON) / r.qtyPerServing)
          );
        return [m.code, perIngredient.length > 0 ? Math.max(0, Math.min(...perIngredient)) : null];
      })
    );
    const isSellable = (code: string) =>
      availableServings.has(code) && availableServings.get(code) !== 0;

    const currentPromos = activePromos.filter(
      (p) => simHour >= p.activeStartHour && simHour < p.activeEndHour
    );
    const currentUpsells = activeUpsells
      .filter(
        (u) =>
          simHour >= u.activeStartHour &&
          simHour < u.activeEndHour &&
          u.usedQuota < u.maxQuota &&
          isSellable(u.anchorMenuCode) &&
          isSellable(u.upsellMenuCode)
      )
      .map((u) => ({
        id: u.id,
        anchor_menu_code: u.anchorMenuCode,
        upsell_menu_code: u.upsellMenuCode,
        upsell_menu_name: u.upsellMenuName,
        title: humanizeCodes(u.title, menuNamesByCode),
        promo_price_rp: u.promoPriceRp,
        max_quota: u.maxQuota,
        used_quota: u.usedQuota,
        remaining_quota: Math.max(0, u.maxQuota - u.usedQuota),
        active_start_hour: u.activeStartHour,
        active_end_hour: u.activeEndHour,
      }));

    return {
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
          active_promo_title: promo ? humanizeCodes(promo.title, menuNamesByCode) : null,
          active_discount_rp: discountRp,
          /** null = menu tanpa resep bahan (stok tidak dilacak). */
          available_servings: availableServings.get(m.code) ?? null,
        };
      }),
      active_promos: currentPromos.map((p) => ({
        id: p.id,
        rule_type: p.ruleType,
        target_menu_code: p.targetMenuCode,
        title: humanizeCodes(p.title, menuNamesByCode),
        discount_amount_rp: p.discountAmountRp,
        active_start_hour: p.activeStartHour,
        active_end_hour: p.activeEndHour,
      })),
      active_upsells: currentUpsells,
    };
  };

  // 7. Public Customer Storefront by Store Slug (No Auth Required)
  app.get('/api/toko/:slug/config', async (req: Request, res: Response) => {
    const slug = String(req.params.slug ?? '');
    const store = await repo.getStoreBySlug(slug);
    if (!store) {
      sendError(res, 404, 'STORE_NOT_FOUND', 'Toko tidak ditemukan.');
      return;
    }
    const hour = getCurrentWibHour();
    const payload = await buildStorefrontPayload(repo.forStore(store.id), hour);
    res.json({
      store: serializeStore(store),
      current_hour: hour,
      ...payload,
    });
  });

  app.post('/api/toko/:slug/checkout', publicRateLimit, async (req: Request, res: Response) => {
    const slug = String(req.params.slug ?? '');
    const store = await repo.getStoreBySlug(slug);
    if (!store) {
      sendError(res, 404, 'STORE_NOT_FOUND', 'Toko tidak ditemukan.');
      return;
    }
    // Jam promo & kanal ditentukan server: halaman toko publik selalu kanal Langsung / Web.
    const parsed = checkoutSchema.safeParse({
      ...req.body,
      sim_hour: getCurrentWibHour(),
      sales_channel: 'DIRECT_WEB',
    });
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
      const result = await repo.forStore(store.id).executeAtomicCheckout({
        simHour: parsed.data.sim_hour,
        salesChannel: parsed.data.sales_channel,
        isNewCustomer: parsed.data.is_new_customer,
        items: parsed.data.items.map((it) => ({
          menuCode: it.menu_code,
          qty: it.qty,
        })),
        acceptedUpsellRuleId: parsed.data.accepted_upsell_rule_id,
      });
      invalidateWhatIfBaselineCache(store.id);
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

  // 7b. Storefront tanpa slug hanya untuk suite pengujian & mode lokal tanpa login.
  // Di production endpoint ini tidak didaftarkan karena menerima sim_hour dari klien
  // (bisa memakai promo di luar jam aktif) dan tidak terikat ke toko tertentu.
  if (!requireAuth) {
    app.get('/api/storefront/config', async (req: Request, res: Response) => {
      const parsed = storefrontConfigQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        sendError(res, 400, 'VALIDATION_ERROR', 'Parameter simHour harus 0-23.');
        return;
      }
      res.json(await buildStorefrontPayload(repo, parsed.data.simHour));
    });

    app.post('/api/storefront/checkout', publicRateLimit, async (req: Request, res: Response) => {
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
        invalidateWhatIfBaselineCache(repo.storeId);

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
  }

  // 9a. List approved evaluations
  app.get('/api/evaluations', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const approvals = await getStoreRepo(req).getApprovedApprovals(10);
    res.json({
      evaluations: approvals.map((a) => ({
        approval_id: a.id,
        run_id: a.runId,
        status: a.status,
        mode: a.projection.mode,
        headline: a.proposedPayload.headline,
        decided_at: a.decidedAt,
        proposed_max_quota: a.proposedMaxQuota,
        modified_max_quota: a.modifiedMaxQuota,
      })),
    });
  });

  // 9b. Executive Audit & Profit PDF Export (PATRA-style PDFKit binary stream)
  app.get('/api/evaluations/export/pdf', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const storeRepo = getStoreRepo(req);
    const requestedApprovalId =
      typeof req.query.approvalId === 'string' && req.query.approvalId.trim()
        ? req.query.approvalId.trim()
        : null;

    const [store, ingredients, batches, menus, orders, promos, upsells, approvedList] =
      await Promise.all([
        storeRepo.getStoreById(storeRepo.storeId),
        storeRepo.getIngredients(),
        storeRepo.getBatches(),
        storeRepo.getMenus(),
        storeRepo.getOrders(),
        storeRepo.getPromoRules(['ACTIVE', 'PAUSED', 'EXHAUSTED']),
        storeRepo.getUpsellRules(['ACTIVE', 'PAUSED', 'EXHAUSTED']),
        storeRepo.getApprovedApprovals(10),
      ]);

    const mlTelemetry = await runLocalMlTelemetry(storeRepo, {
      ingredients,
      batches,
      menus,
      orders,
    });

    const approval = requestedApprovalId
      ? (await storeRepo.getApprovalById(requestedApprovalId)) ?? approvedList[0] ?? null
      : approvedList[0] ?? null;

    const recentOrders = [...orders]
      .sort((a, b) => b.orderedAt.getTime() - a.orderedAt.getTime())
      .slice(0, 25);
    const recentRevenueRp = recentOrders.reduce((s, o) => s + o.totalNetRp, 0);
    const totalQuotaUsed = upsells.reduce((s, u) => s + u.usedQuota, 0);
    const totalQuotaMax = upsells.reduce((s, u) => s + u.maxQuota, 0);

    const evaluation = approval
      ? buildPostApprovalEvaluation(approval, { menus, ingredients, orders, upsellRules: upsells })
      : null;

    const safeSlug = (store?.slug ?? 'toko').replace(/[^a-z0-9-]/gi, '');
    const filename = `Laporan-Eksekutif-NALARIS-${safeSlug}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');

    await renderExecutiveReportPdf(
      {
        store,
        printedAt: new Date(),
        recentOrdersCount: recentOrders.length,
        recentRevenueRp,
        totalQuotaUsed,
        totalQuotaMax,
        approval,
        evaluation,
        promos,
        upsells,
        mlTelemetry,
      },
      res
    );
  });

  // 9. Post-Execution Evaluation (transaksi nyata sejak keputusan, sampai Hari+3)
  app.get(
    '/api/evaluations/:approvalId',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const storeRepo = getStoreRepo(req);
      const approvalId = String(req.params.approvalId ?? '');
      const approval = await storeRepo.getApprovalById(approvalId);
      if (!approval) {
        sendError(res, 404, 'APPROVAL_NOT_FOUND', 'Data approval tidak ditemukan.');
        return;
      }
      const [menus, ingredients, upsells, orders] = await Promise.all([
        storeRepo.getMenus(),
        storeRepo.getIngredients(),
        storeRepo.getUpsellRules(['ACTIVE', 'PAUSED', 'EXHAUSTED']),
        storeRepo.getOrders(),
      ]);
      const report = buildPostApprovalEvaluation(approval, {
        menus,
        ingredients,
        orders,
        upsellRules: upsells,
      });
      // Snapshot hanya disimpan saat jendela Hari+3 sudah selesai, supaya GET tidak terus menulis ke DB.
      if (report.isFinal && !approval.evaluationSnapshot) {
        await storeRepo.saveEvaluationSnapshot(
          approval.id,
          report as unknown as Record<string, unknown>
        );
      }
      res.json({
        approval_id: report.approvalId,
        is_simulation: report.isSimulation,
        banner_label: report.bannerLabel,
        mode: report.mode,
        horizon_label: report.horizonLabel,
        is_final: report.isFinal,
        window_start: report.windowStart,
        window_end: report.windowEnd,
        orders_in_window: report.ordersInWindow,
        revenue_in_window_rp: report.revenueInWindowRp,
        upsell_conversion_projected_pct: report.upsellConversionProjectedPct,
        upsell_conversion_actual_pct: report.upsellConversionActualPct,
        upsell_taken_count: report.upsellTakenCount,
        waste_saved_liters: report.wasteSavedLiters,
        waste_saved_rp: report.wasteSavedRp,
        blended_margin_pct: report.blendedMarginPct,
        baseline_margin_pct: report.baselineMarginPct,
        regular_sales_change_pct: report.regularSalesChangePct,
        anti_cannibalization_status: report.antiCannibalizationStatus,
        anti_cannibalization_note: report.antiCannibalizationNote,
        metrics: report.metrics,
      });
    }
  );

  // POS Integration: Preview supported CSV presets & webhook payload templates
  app.get(
    '/api/integrations/pos/preview',
    authMiddleware,
    async (req: AuthedRequest, res: Response) => {
      const storeRepo = getStoreRepo(req);
      const [store, menus, approved] = await Promise.all([
        storeRepo.getStoreById(storeRepo.storeId),
        storeRepo.getMenus(),
        storeRepo.getApprovedApprovals(1),
      ]);
      const latestApproval = approved[0] ?? null;
      const preview = buildSampleWebhookPreview({ store, menus, latestApproval });
      res.json({
        supported_csv_presets: POS_CSV_PRESETS,
        ...preview,
      });
    }
  );

  // POS Integration: Inbound transaction sync (JSON webhook receiver)
  app.post(
    '/api/integrations/pos/sync',
    authMiddleware,
    publicRateLimit,
    async (req: AuthedRequest, res: Response) => {
      const parsed = posSyncInboundSchema.safeParse(req.body);
      if (!parsed.success) {
        sendError(
          res,
          400,
          'VALIDATION_ERROR',
          parsed.error.issues[0]?.message ?? 'Payload sinkronisasi POS tidak valid.',
          parsed.error.issues
        );
        return;
      }

      const storeRepo = getStoreRepo(req);
      const menus = await storeRepo.getMenus();
      const menuByCode = new Map(menus.map((m) => [m.code.toLowerCase(), m]));
      const menuByName = new Map(menus.map((m) => [m.name.toLowerCase(), m]));

      const validOrders: {
        receiptId: string;
        salesChannel: 'DIRECT_WEB' | 'GOFOOD' | 'GRABFOOD' | 'SHOPEEFOOD';
        isNewCustomer: boolean;
        orderedAt: Date;
        items: { menuCode: string; qty: number }[];
      }[] = [];
      const unmatchedSet = new Set<string>();
      let validItems = 0;

      for (const order of parsed.data.orders) {
        const orderedAt = new Date(order.ordered_at);
        if (Number.isNaN(orderedAt.getTime())) {
          sendError(
            res,
            400,
            'VALIDATION_ERROR',
            `Format tanggal ordered_at tidak valid pada struk ${order.receipt_id}.`
          );
          return;
        }

        const matchedItems: { menuCode: string; qty: number }[] = [];
        for (const item of order.items) {
          const key = item.menu_code.trim().toLowerCase();
          const matched = menuByCode.get(key) ?? menuByName.get(key);
          if (!matched) {
            unmatchedSet.add(item.menu_code);
            continue;
          }
          const existing = matchedItems.find((it) => it.menuCode === matched.code);
          if (existing) existing.qty += item.qty;
          else matchedItems.push({ menuCode: matched.code, qty: item.qty });
        }

        if (matchedItems.length > 0) {
          validItems += matchedItems.reduce((sum, it) => sum + it.qty, 0);
          validOrders.push({
            receiptId: order.receipt_id,
            salesChannel: order.sales_channel,
            isNewCustomer: order.is_new_customer,
            orderedAt,
            items: matchedItems,
          });
        }
      }

      const unmatchedMenus = Array.from(unmatchedSet).slice(0, 10);
      if (validOrders.length === 0) {
        sendError(
          res,
          400,
          'POS_SYNC_NO_MATCHED_ITEMS',
          unmatchedMenus.length > 0
            ? `Tidak ada item yang cocok dengan katalog toko (tidak dikenal: ${unmatchedMenus.slice(0, 3).join(', ')}).`
            : 'Tidak ada item transaksi valid pada payload.'
        );
        return;
      }

      if (parsed.data.dry_run) {
        res.json({
          dry_run: true,
          source_pos: parsed.data.source_pos,
          valid_orders: validOrders.length,
          valid_items: validItems,
          unmatched_menus: unmatchedMenus,
        });
        return;
      }

      const saved = await storeRepo.importOrders(validOrders);
      invalidateWhatIfBaselineCache(storeRepo.storeId);
      res.status(201).json({
        dry_run: false,
        source_pos: parsed.data.source_pos,
        imported_orders: saved.importedOrders,
        imported_items: saved.importedItems,
        skipped_receipts: saved.skippedReceipts,
        unmatched_menus: unmatchedMenus,
      });
    }
  );

  app.use('/api', (_req: Request, res: Response) => {
    sendError(res, 404, 'NOT_FOUND', 'Endpoint tidak ditemukan.');
  });

  // Generic error handler
  app.use((err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
    const bodyErrorType =
      typeof err === 'object' && err !== null && 'type' in err ? String((err as { type: unknown }).type) : '';
    if (bodyErrorType === 'entity.parse.failed') {
      sendError(res, 400, 'INVALID_JSON', 'Format JSON pada permintaan tidak valid.');
      return;
    }
    if (bodyErrorType === 'entity.too.large') {
      sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Ukuran data melebihi batas 1 MB.');
      return;
    }
    if (err instanceof StoreNotFoundError) {
      sendError(res, 404, err.code, err.message);
      return;
    }
    if (err instanceof StoreConflictError) {
      sendError(res, 409, err.code, err.message);
      return;
    }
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
