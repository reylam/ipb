import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  checkoutSchema,
  classifyMenusKasavanaSmith,
  computeMenuEconomics,
  createAgentRunSchema,
  createBatchSchema,
  createIngredientSchema,
  createMenuSchema,
  decisionSchema,
  loginSchema,
  presetLoadBodySchema,
  presetModeSchema,
  registerSchema,
  round2,
  storefrontConfigQuerySchema,
  updateIngredientSchema,
  updateMenuSchema,
  updateStoreSchema,
} from '@app/shared';
import {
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
  /** Defaults to true for Prisma (Supabase) production mode, false for isolated unit tests. */
  requireAuth?: boolean;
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

function getCurrentWibHour(): number {
  return (new Date().getUTCHours() + 7) % 24;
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
  requireAuth = repo.kind === 'prisma',
}: AppDependencies) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(
    cors({
      origin: process.env.CORS_ORIGIN?.split(',') ?? true,
    })
  );
  app.use(express.json());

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
      model: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
      timestamp: new Date().toISOString(),
    });
  });

  // 2. Auth: Register SME + Create Store + Optional Starter Catalog
  app.post('/api/auth/register', async (req: Request, res: Response) => {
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
  app.post('/api/auth/login', async (req: Request, res: Response) => {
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
    if (!found || !verifyPassword(parsed.data.password, found.passwordHash)) {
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
    const [store, ingredients, batches, menus] = await Promise.all([
      repo.getStoreById(storeRepo.storeId),
      storeRepo.getIngredients(),
      storeRepo.getBatches(),
      storeRepo.getMenus(),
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

  // Legacy preset endpoint kept for backward compatibility with unit tests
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
    res.json({
      ...result,
      clear_feedback_memory: clearMemory,
    });
  });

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
      orders,
      activePromos,
      activeUpsells,
      anomalies,
      latestRun,
      recentRuns,
      rejectionMemory,
    ] = await Promise.all([
      repo.getStoreById(storeRepo.storeId),
      storeRepo.getActivePreset(),
      storeRepo.getIngredients(),
      storeRepo.getBatches(),
      storeRepo.getMenus(),
      storeRepo.getOrders(),
      storeRepo.getPromoRules(['ACTIVE']),
      storeRepo.getUpsellRules(['ACTIVE']),
      detectStoreAnomalies(storeRepo),
      storeRepo.getLatestAgentRun(),
      storeRepo.getRecentAgentRuns(10),
      storeRepo.getRecentRejectionReasons(5),
    ]);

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

    const daySpan = orders.length > 0
      ? Math.max(
          1,
          Math.min(
            60,
            Math.round(
              (Math.max(...orders.map((o) => o.orderedAt.getTime())) -
                Math.min(...orders.map((o) => o.orderedAt.getTime()))) /
                (24 * 60 * 60 * 1000)
            ) || 1
          )
        )
      : 60;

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
      store: store ? serializeStore(store) : null,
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
      latest_run_id: latestRun?.id ?? null,
      pending_approval_run_id: pendingApprovalRun?.id ?? null,
    });
  });

  // 3b. List recent agent runs
  app.get('/api/agent/runs', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const storeRepo = getStoreRepo(req);
    const runs = await storeRepo.getRecentAgentRuns(12);
    const enriched = await Promise.all(
      runs.map(async (r) => {
        const apr = await storeRepo.getApprovalByRunId(r.id);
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
      })
    );
    res.json({ runs: enriched });
  });

  // 4. Trigger Agent Investigation
  app.post('/api/agent/runs', authMiddleware, async (req: AuthedRequest, res: Response) => {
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

  // 5. Polling Agent Trace + HITL Proposal
  app.get('/api/agent/runs/:runId', authMiddleware, async (req: AuthedRequest, res: Response) => {
    const storeRepo = getStoreRepo(req);
    const runId = String(req.params.runId ?? '');
    const run = await storeRepo.getAgentRun(runId);
    if (!run) {
      sendError(res, 404, 'RUN_NOT_FOUND', 'Siklus agen tidak ditemukan.');
      return;
    }
    const approval = await storeRepo.getApprovalByRunId(run.id);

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
            const replanRun = await runAgentInvestigation(
              storeRepo,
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

  // Shared storefront config builder
  const buildStorefrontPayload = async (
    storeRepo: StoreRepository,
    simHour: number
  ) => {
    const [menus, activePromos, activeUpsells] = await Promise.all([
      storeRepo.getMenus(),
      storeRepo.getPromoRules(['ACTIVE']),
      storeRepo.getUpsellRules(['ACTIVE']),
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

  app.post('/api/toko/:slug/checkout', async (req: Request, res: Response) => {
    const slug = String(req.params.slug ?? '');
    const store = await repo.getStoreBySlug(slug);
    if (!store) {
      sendError(res, 404, 'STORE_NOT_FOUND', 'Toko tidak ditemukan.');
      return;
    }
    const parsed = checkoutSchema.safeParse({
      ...req.body,
      sim_hour: getCurrentWibHour(),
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

  // 7b. Storefront endpoints kept for existing test suite compatibility
  app.get('/api/storefront/config', async (req: Request, res: Response) => {
    const parsed = storefrontConfigQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      sendError(res, 400, 'VALIDATION_ERROR', 'Parameter simHour harus 0-23.');
      return;
    }
    res.json(await buildStorefrontPayload(repo, parsed.data.simHour));
  });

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

  // 9. Post-Execution Evaluation (Day+3 Simulation)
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
      const report = buildDay3Simulation(approval);
      await storeRepo.saveEvaluationSnapshot(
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
