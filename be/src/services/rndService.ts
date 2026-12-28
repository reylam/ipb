import { GoogleGenAI } from '@google/genai';
import { round2, type BusinessType, type MenuCategory } from '../shared/index.js';
import type { StoreRepository } from '../repositories/types.js';

export interface MarketTrendItem {
  id: string;
  title: string;
  businessTypes: BusinessType[];
  momentum: 'NAIK_PESAT' | 'STABIL_TINGGI' | 'EMERGING';
  demandSignal: string;
  priceBandRp: string;
  targetMarginPct: number;
  summary: string;
  keyIngredients: string[];
  suggestedGoal: string;
}

export interface RndIngredientSpec {
  name: string;
  existing_code?: string;
  is_existing: boolean;
  unit: 'ml' | 'g' | 'pcs' | 'lbr';
  unit_cost_rp: number;
  shelf_life_days: number;
  qty_per_serving: number;
  initial_stock_qty: number;
}

export interface RndProductConcept {
  id: string;
  name: string;
  category: MenuCategory;
  trendTag: string;
  pitch: string;
  targetCustomer: string;
  base_price_rp: number;
  other_cost_rp: number;
  packaging_cost_rp: number;
  hpp_rp: number;
  cm_rp: number;
  cm_pct: number;
  reusesExistingStockCount: number;
  ingredients: RndIngredientSpec[];
}

export interface RndIdeationResult {
  used_ai: boolean;
  store_name: string;
  business_type: BusinessType;
  existing_ingredient_count: number;
  overstock_opportunity: string | null;
  selected_trend: MarketTrendItem | null;
  concepts: RndProductConcept[];
}

const MARKET_TRENDS: MarketTrendItem[] = [
  {
    id: 'oat-sea-salt-latte',
    title: 'Kopi Susu Oat & Sea Salt Cream',
    businessTypes: ['COFFEE_SHOP', 'BEVERAGE_BAR', 'CUSTOM'],
    momentum: 'NAIK_PESAT',
    demandSignal: 'Permintaan tinggi di kalangan pekerja muda dan mahasiswa',
    priceBandRp: 'Rp22.000 - Rp32.000',
    targetMarginPct: 62,
    summary:
      'Latte berbasis susu oat dan topping sea salt cream punya daya beli kuat sekaligus menurunkan risiko ketergantungan pada fluktuasi harga susu segar.',
    keyIngredients: ['Biji Kopi Espresso', 'Susu Oat', 'Gula Aren / Karamel', 'Whipping Cream'],
    suggestedGoal: 'Rancang 3 menu kopi oat atau sea salt modern dengan contribution margin di atas 60%',
  },
  {
    id: 'ceremonial-matcha-fusion',
    title: 'Matcha Fusion & Dirty Matcha',
    businessTypes: ['COFFEE_SHOP', 'BEVERAGE_BAR', 'BAKERY_PASTRY', 'CUSTOM'],
    momentum: 'STABIL_TINGGI',
    demandSignal: 'Permintaan berulang kuat pada jam sepi sore (14.00 - 17.00)',
    priceBandRp: 'Rp24.000 - Rp34.000',
    targetMarginPct: 64,
    summary:
      'Perpaduan matcha dengan stroberi, kelapa, atau espresso mendorong volume sore hari tanpa mengkanibalisasi kopi hitam reguler.',
    keyIngredients: ['Bubuk Matcha', 'Susu Segar / Oat', 'Puree Stroberi', 'Gula Cair'],
    suggestedGoal: 'Buat seri minuman matcha fusion dan pendamping sore dengan HPP efisien',
  },
  {
    id: 'burnt-cheesecake-mini',
    title: 'Mini Burnt Cheesecake & Soft Cookie',
    businessTypes: ['BAKERY_PASTRY', 'COFFEE_SHOP', 'CUSTOM'],
    momentum: 'NAIK_PESAT',
    demandSignal: 'Attach rate tinggi sebagai upsell pendamping minuman utama',
    priceBandRp: 'Rp16.000 - Rp28.000',
    targetMarginPct: 58,
    summary:
      'Porsi satuan membuat harga lebih terjangkau sekaligus mempercepat perputaran stok cream cheese dan whipping cream.',
    keyIngredients: ['Cream Cheese', 'Whipping Cream', 'Telur', 'Tepung Pastry', 'Cokelat Dark'],
    suggestedGoal: 'Rancang konsep dessert porsi satuan yang optimal untuk smart upsell pendamping kopi',
  },
  {
    id: 'sourdough-cromboloni-savory',
    title: 'Croissant Gurih & Roti Panggang Artisan',
    businessTypes: ['BAKERY_PASTRY', 'FAST_CASUAL', 'COFFEE_SHOP'],
    momentum: 'STABIL_TINGGI',
    demandSignal: 'Konversi kuat untuk sarapan dan makan siang ringan',
    priceBandRp: 'Rp24.000 - Rp38.000',
    targetMarginPct: 56,
    summary:
      'Menu gurih seperti Smoked Beef Cheese Croissant atau Garlic Cream Toast menaikkan nilai keranjang rata-rata di jam pagi dan makan siang.',
    keyIngredients: ['Croissant Dough', 'Keju Cheddar / Mozzarella', 'Butter', 'Smoked Beef / Ayam'],
    suggestedGoal: 'Kembangkan menu pastry gurih dan toast untuk paket sarapan dan makan siang',
  },
  {
    id: 'rice-bowl-sambal-nusantara',
    title: 'Rice Bowl Sambal Matah & Salted Egg',
    businessTypes: ['FAST_CASUAL', 'CUSTOM'],
    momentum: 'NAIK_PESAT',
    demandSignal: 'Favorit dine-in cepat dan aplikasi pesan antar',
    priceBandRp: 'Rp24.000 - Rp35.000',
    targetMarginPct: 55,
    summary:
      'Format mangkuk ringkas menjaga waktu saji di bawah 5 menit dengan kontrol takaran protein dan saus khas yang presisi.',
    keyIngredients: ['Beras Pulen', 'Dada Ayam Fillet', 'Saus Telur Asin / Sambal Matah', 'Telur'],
    suggestedGoal: 'Rancang 3 rice bowl cepat saji dengan biaya bahan baku di bawah Rp12.000 per porsi',
  },
  {
    id: 'low-sugar-botanical-tea',
    title: 'Teh Buah Sparkling & Botanikal Rendah Gula',
    businessTypes: ['BEVERAGE_BAR', 'COFFEE_SHOP', 'FAST_CASUAL', 'CUSTOM'],
    momentum: 'EMERGING',
    demandSignal: 'Bertumbuh di segmen pelanggan siang hari yang sadar kesehatan',
    priceBandRp: 'Rp16.000 - Rp24.000',
    targetMarginPct: 70,
    summary:
      'Minuman berbasis teh dan buah segar menghasilkan contribution margin tertinggi (68% - 75%) tanpa risiko kenaikan harga susu.',
    keyIngredients: ['Teh Jasmine / Earl Grey', 'Sirup Yuzu / Leci', 'Air Soda', 'Daun Mint & Lemon'],
    suggestedGoal: 'Buat minuman teh buah segar tanpa susu dengan contribution margin di atas 68%',
  },
];

export function getMarketTrends(businessType?: BusinessType): MarketTrendItem[] {
  if (!businessType) return MARKET_TRENDS;
  const prioritized = [
    ...MARKET_TRENDS.filter((t) => t.businessTypes.includes(businessType)),
    ...MARKET_TRENDS.filter((t) => !t.businessTypes.includes(businessType)),
  ];
  return prioritized;
}

function computeConceptEconomics(
  concept: Omit<RndProductConcept, 'hpp_rp' | 'cm_rp' | 'cm_pct' | 'reusesExistingStockCount'>
): RndProductConcept {
  const recipeCost = concept.ingredients.reduce(
    (sum, ing) => sum + ing.qty_per_serving * ing.unit_cost_rp,
    0
  );
  const hpp = Math.round(recipeCost + concept.other_cost_rp + concept.packaging_cost_rp);
  const basePrice = Math.max(hpp + 2000, Math.round(concept.base_price_rp / 500) * 500);
  const cm = basePrice - hpp;
  const cmPct = basePrice > 0 ? round2((cm / basePrice) * 100) : 0;
  const reuses = concept.ingredients.filter((i) => i.is_existing).length;

  return {
    ...concept,
    base_price_rp: basePrice,
    hpp_rp: hpp,
    cm_rp: cm,
    cm_pct: cmPct,
    reusesExistingStockCount: reuses,
  };
}

function matchExistingIngredient(
  name: string,
  existing: { code: string; name: string; unit: string; currentUnitCostRp: number; defaultShelfLifeDay: number }[]
) {
  const lower = name.toLowerCase();
  return existing.find((e) => {
    const eLower = e.name.toLowerCase();
    const firstWord = eLower.split(' ')[0] ?? '';
    return (
      eLower === lower ||
      lower.includes(eLower) ||
      eLower.includes(lower) ||
      (firstWord.length >= 4 && lower.includes(firstWord))
    );
  });
}

function buildDeterministicConcepts(params: {
  businessType: BusinessType;
  goalText: string;
  trend: MarketTrendItem | null;
  targetPriceRp?: number;
  targetMarginPct: number;
  existingIngredients: {
    code: string;
    name: string;
    unit: string;
    currentUnitCostRp: number;
    defaultShelfLifeDay: number;
  }[];
}): RndProductConcept[] {
  const { businessType, goalText, trend, targetPriceRp, targetMarginPct, existingIngredients } = params;
  const lowerGoal = `${goalText} ${trend?.title ?? ''}`.toLowerCase();

  const resolveIng = (
    fallbackName: string,
    unit: 'ml' | 'g' | 'pcs' | 'lbr',
    unitCostRp: number,
    shelfLifeDays: number,
    qtyPerServing: number,
    initialStockQty: number
  ): RndIngredientSpec => {
    const matched = matchExistingIngredient(fallbackName, existingIngredients);
    if (matched) {
      return {
        name: matched.name,
        existing_code: matched.code,
        is_existing: true,
        unit: (['ml', 'g', 'pcs', 'lbr'].includes(matched.unit) ? matched.unit : unit) as RndIngredientSpec['unit'],
        unit_cost_rp: matched.currentUnitCostRp,
        shelf_life_days: matched.defaultShelfLifeDay,
        qty_per_serving: qtyPerServing,
        initial_stock_qty: 0,
      };
    }
    return {
      name: fallbackName,
      is_existing: false,
      unit,
      unit_cost_rp: unitCostRp,
      shelf_life_days: shelfLifeDays,
      qty_per_serving: qtyPerServing,
      initial_stock_qty: initialStockQty,
    };
  };

  const priceFor = (hpp: number, preferred: number) => {
    if (targetPriceRp) return targetPriceRp;
    const marginPrice = Math.ceil(hpp / (1 - targetMarginPct / 100) / 1000) * 1000;
    return Math.max(preferred, marginPrice);
  };

  const rawBlueprints: Omit<RndProductConcept, 'hpp_rp' | 'cm_rp' | 'cm_pct' | 'reusesExistingStockCount'>[] = [];

  if (
    lowerGoal.includes('rice') ||
    lowerGoal.includes('ayam') ||
    lowerGoal.includes('nasi') ||
    lowerGoal.includes('makan') ||
    businessType === 'FAST_CASUAL'
  ) {
    rawBlueprints.push(
      {
        id: 'rnd-1',
        name: 'Crispy Chicken Sambal Matah Bowl',
        category: 'FOOD_SNACK',
        trendTag: trend?.title ?? 'Rice Bowl Nusantara',
        pitch: 'Porsi cepat saji < 5 menit dengan aroma serai & jeruk limau segar, kuat untuk makan siang & delivery.',
        targetCustomer: 'Pekerja kantoran & mahasiswa',
        base_price_rp: priceFor(11200, 26000),
        other_cost_rp: 1500,
        packaging_cost_rp: 1500,
        ingredients: [
          resolveIng('Beras Pulen', 'g', 16, 60, 150, 15000),
          resolveIng('Dada Ayam Fillet', 'g', 55, 2, 95, 5000),
          resolveIng('Minyak & Bumbu Sambal Matah', 'g', 45, 4, 25, 1500),
        ],
      },
      {
        id: 'rnd-2',
        name: 'Creamy Salted Egg Chicken Bowl',
        category: 'FOOD_SNACK',
        trendTag: trend?.title ?? 'Salted Egg Comfort',
        pitch: 'Menu margin tinggi yang konsisten disukai pelanggan baru dan mudah dipaketkan dengan es teh segar.',
        targetCustomer: 'Pelanggan dine-in & pesan antar',
        base_price_rp: priceFor(12600, 29000),
        other_cost_rp: 1500,
        packaging_cost_rp: 1500,
        ingredients: [
          resolveIng('Beras Pulen', 'g', 16, 60, 150, 15000),
          resolveIng('Dada Ayam Fillet', 'g', 55, 2, 90, 5000),
          resolveIng('Saus Telur Asin', 'g', 95, 5, 30, 1500),
        ],
      },
      {
        id: 'rnd-3',
        name: 'Sparkling Yuzu Jasmine Tea',
        category: 'MAIN_DRINK',
        trendTag: 'Low-Sugar Botanical Tea',
        pitch: 'Pendamping segar bermargin > 70% yang menaikkan AOV setiap pesanan rice bowl tanpa memperlambat dapur.',
        targetCustomer: 'Pembeli paket makan siang',
        base_price_rp: priceFor(5200, 16000),
        other_cost_rp: 800,
        packaging_cost_rp: 1200,
        ingredients: [
          resolveIng('Teh Melati Seduh', 'ml', 6, 3, 180, 5000),
          resolveIng('Sirup Yuzu', 'ml', 85, 30, 25, 1000),
        ],
      }
    );
  } else if (
    lowerGoal.includes('roti') ||
    lowerGoal.includes('pastry') ||
    lowerGoal.includes('cake') ||
    lowerGoal.includes('cookie') ||
    businessType === 'BAKERY_PASTRY'
  ) {
    rawBlueprints.push(
      {
        id: 'rnd-1',
        name: 'Mini Basque Burnt Cheesecake',
        category: 'DESSERT',
        trendTag: trend?.title ?? 'Mini Burnt Cheesecake',
        pitch: 'Porsi personal siap ambil di etalase dengan tampilan karamelisasi menarik dan perputaran cream cheese cepat.',
        targetCustomer: 'Pencinta dessert & pelanggan kafe',
        base_price_rp: priceFor(10900, 26000),
        other_cost_rp: 1500,
        packaging_cost_rp: 1500,
        ingredients: [
          resolveIng('Cream Cheese', 'g', 130, 7, 40, 2000),
          resolveIng('Whipping Cream', 'ml', 55, 5, 35, 3000),
          resolveIng('Telur Ayam', 'pcs', 2200, 10, 0.5, 30),
        ],
      },
      {
        id: 'rnd-2',
        name: 'Smoked Beef & Cheddar Croissant',
        category: 'FOOD_SNACK',
        trendTag: 'Savory Pastry',
        pitch: 'Menu sarapan gurih bernilai keranjang tinggi, ideal dipasangkan dengan kopi hitam atau latte.',
        targetCustomer: 'Komuter pagi & pekerja WFC',
        base_price_rp: priceFor(12200, 28000),
        other_cost_rp: 1500,
        packaging_cost_rp: 1200,
        ingredients: [
          resolveIng('Tepung & Butter Pastry', 'g', 52, 5, 95, 5000),
          resolveIng('Smoked Beef', 'lbr', 2800, 5, 1, 40),
          resolveIng('Keju Cheddar Slice', 'lbr', 1800, 14, 1, 40),
        ],
      },
      {
        id: 'rnd-3',
        name: 'Matcha Almond Soft Cookie',
        category: 'DESSERT',
        trendTag: 'Matcha Fusion',
        pitch: 'Kue panggang cepat berumur simpan lebih panjang (4 hari), cocok sebagai add-on kasir.',
        targetCustomer: 'Pembeli impulsif & camilan sore',
        base_price_rp: priceFor(7400, 18000),
        other_cost_rp: 1000,
        packaging_cost_rp: 800,
        ingredients: [
          resolveIng('Tepung Terigu Protein Sedang', 'g', 15, 60, 50, 5000),
          resolveIng('Butter Unsalted', 'g', 165, 14, 18, 2000),
          resolveIng('Bubuk Matcha', 'g', 450, 90, 4, 500),
        ],
      }
    );
  } else {
    rawBlueprints.push(
      {
        id: 'rnd-1',
        name: 'Sea Salt Oat Caramel Latte',
        category: 'MAIN_DRINK',
        trendTag: trend?.title ?? 'Oat & Sea Salt Coffee',
        pitch: 'Signature kopi susu creamy rendah ketergantungan susu sapi dengan persepsi harga premium.',
        targetCustomer: 'Pekerja muda & mahasiswa',
        base_price_rp: priceFor(10300, 26000),
        other_cost_rp: 1000,
        packaging_cost_rp: 1500,
        ingredients: [
          resolveIng('Biji Kopi Espresso', 'g', 280, 30, 14, 2000),
          resolveIng('Oat Milk', 'ml', 28, 10, 130, 6000),
          resolveIng('Sirup Karamel & Sea Salt', 'ml', 75, 45, 15, 1000),
        ],
      },
      {
        id: 'rnd-2',
        name: 'Strawberry Cloud Matcha',
        category: 'MAIN_DRINK',
        trendTag: 'Matcha Fusion',
        pitch: 'Visual 3 lapis fotogenik yang mendorong pembelian sore hari dan organik di media sosial.',
        targetCustomer: 'Gen Z & pelanggan jam sepi 14.00–17.00',
        base_price_rp: priceFor(9600, 25000),
        other_cost_rp: 1000,
        packaging_cost_rp: 1500,
        ingredients: [
          resolveIng('Bubuk Matcha', 'g', 450, 90, 5, 500),
          resolveIng('Susu Segar', 'ml', 20, 4, 130, 6000),
          resolveIng('Puree Stroberi', 'ml', 80, 14, 30, 1500),
        ],
      },
      {
        id: 'rnd-3',
        name: 'Sparkling Yuzu Espresso Tonic',
        category: 'MAIN_DRINK',
        trendTag: 'Low-Sugar Botanical',
        pitch: 'Kopi segar tanpa susu sama sekali, lindungi margin saat harga susu naik dengan CM di atas 65%.',
        targetCustomer: 'Pecinta kopi hitam & cuaca panas',
        base_price_rp: priceFor(8100, 23000),
        other_cost_rp: 800,
        packaging_cost_rp: 1500,
        ingredients: [
          resolveIng('Biji Kopi Espresso', 'g', 280, 30, 14, 2000),
          resolveIng('Sirup Yuzu', 'ml', 85, 30, 20, 1000),
          resolveIng('Air Soda / Tonic', 'ml', 12, 30, 120, 6000),
        ],
      }
    );
  }

  return rawBlueprints.map(computeConceptEconomics);
}

export async function ideateRndProducts(
  repo: StoreRepository,
  params: {
    goalText: string;
    trendId?: string;
    targetPriceRp?: number;
    targetMarginPct?: number;
  }
): Promise<RndIdeationResult> {
  const [store, ingredients, batches, menus] = await Promise.all([
    repo.getStoreById(repo.storeId),
    repo.getIngredients(),
    repo.getBatches(),
    repo.getMenus(),
  ]);

  const businessType: BusinessType = store?.businessType ?? 'COFFEE_SHOP';
  const storeName = store?.name ?? 'Usaha Anda';
  const selectedTrend = params.trendId
    ? MARKET_TRENDS.find((t) => t.id === params.trendId) ?? null
    : null;
  const targetMarginPct = params.targetMarginPct ?? 60;

  // Detect any soon-expiring stock (DTE <= 2 days) as an R&D reuse hint
  const now = Date.now();
  const soonExpiring = batches
    .filter((b) => b.status === 'AVAILABLE' && b.remainingQty > 0)
    .map((b) => ({
      code: b.ingredientCode,
      dte: (b.expiresAt.getTime() - now) / 86_400_000,
    }))
    .filter((x) => x.dte > 0 && x.dte <= 2)
    .sort((a, b) => a.dte - b.dte)[0];
  const overstockIng = soonExpiring
    ? ingredients.find((i) => i.code === soonExpiring.code)
    : null;
  const overstockOpportunity = overstockIng
    ? `Bahan ${overstockIng.name} mendekati kedaluwarsa (DTE <= 2 hari), cocok diprioritaskan pada resep R&D baru.`
    : null;

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    try {
      const ai = new GoogleGenAI({ apiKey });
      const model = process.env.GEMINI_MODEL ?? 'gemini-2.5-flash';
      const prompt = [
        `Kamu adalah Konsultan R&D Produk F&B Indonesia untuk usaha "${storeName}" (jenis: ${businessType}).`,
        `Tujuan pemilik: "${params.goalText}".`,
        selectedTrend ? `Tren acuan: ${selectedTrend.title} (${selectedTrend.summary}).` : '',
        params.targetPriceRp ? `Target harga jual sekitar Rp${params.targetPriceRp}.` : '',
        `Target margin kontribusi minimal ${targetMarginPct}%.`,
        ingredients.length > 0
          ? `Bahan yang SUDAH ada di toko (prioritaskan pemakaian ulang jika cocok): ${ingredients
              .slice(0, 15)
              .map((i) => `${i.code}:${i.name}(${i.unit}, Rp${i.currentUnitCostRp}/${i.unit})`)
              .join(', ')}.`
          : 'Toko ini baru berdiri (0 bahan baku), susun resep dari bahan yang mudah didapat UMKM Indonesia.',
        menus.length > 0
          ? `Menu yang sudah ada (jangan duplikat): ${menus.slice(0, 15).map((m) => m.name).join(', ')}.`
          : '',
        `Balas HANYA JSON valid berbentuk { "concepts": [ ...3 item... ] } dengan struktur tiap item:`,
        `{ "name": string, "category": "MAIN_DRINK"|"FOOD_SNACK"|"DESSERT"|"ADD_ON", "trendTag": string, "pitch": string (1 kalimat), "targetCustomer": string, "base_price_rp": integer, "other_cost_rp": integer, "packaging_cost_rp": integer, "ingredients": [{ "name": string, "unit": "ml"|"g"|"pcs"|"lbr", "unit_cost_rp": integer (harga per 1 ml/g/pcs/lbr), "shelf_life_days": integer, "qty_per_serving": number, "initial_stock_qty": number }] }.`,
      ]
        .filter(Boolean)
        .join('\n');

      const res = await ai.models.generateContent({
        model,
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        config: {
          responseMimeType: 'application/json',
          temperature: 0.5,
        },
      });

      const parsed = JSON.parse(res.text ?? '{}') as {
        concepts?: {
          name?: string;
          category?: MenuCategory;
          trendTag?: string;
          pitch?: string;
          targetCustomer?: string;
          base_price_rp?: number;
          other_cost_rp?: number;
          packaging_cost_rp?: number;
          ingredients?: {
            name?: string;
            unit?: 'ml' | 'g' | 'pcs' | 'lbr';
            unit_cost_rp?: number;
            shelf_life_days?: number;
            qty_per_serving?: number;
            initial_stock_qty?: number;
          }[];
        }[];
      };

      if (Array.isArray(parsed.concepts) && parsed.concepts.length > 0) {
        const concepts = parsed.concepts.slice(0, 3).map((c, idx) => {
          const mappedIngs: RndIngredientSpec[] = (c.ingredients ?? [])
            .filter((i) => i.name && Number(i.qty_per_serving) > 0)
            .slice(0, 6)
            .map((i) => {
              const matched = matchExistingIngredient(i.name!, ingredients);
              const unit: RndIngredientSpec['unit'] =
                matched && ['ml', 'g', 'pcs', 'lbr'].includes(matched.unit)
                  ? (matched.unit as RndIngredientSpec['unit'])
                  : (['ml', 'g', 'pcs', 'lbr'].includes(String(i.unit))
                      ? (i.unit as RndIngredientSpec['unit'])
                      : 'g');
              return {
                name: matched ? matched.name : String(i.name),
                existing_code: matched?.code,
                is_existing: Boolean(matched),
                unit,
                unit_cost_rp: matched
                  ? matched.currentUnitCostRp
                  : Math.max(1, Math.round(Number(i.unit_cost_rp) || 30)),
                shelf_life_days: matched
                  ? matched.defaultShelfLifeDay
                  : Math.max(1, Math.min(365, Math.round(Number(i.shelf_life_days) || 7))),
                qty_per_serving: Math.max(0.5, Number(i.qty_per_serving) || 10),
                initial_stock_qty: matched
                  ? 0
                  : Math.max(0, Math.round(Number(i.initial_stock_qty) || 1000)),
              };
            });

          return computeConceptEconomics({
            id: `rnd-ai-${idx + 1}`,
            name: String(c.name ?? `Produk R&D ${idx + 1}`),
            category: (['MAIN_DRINK', 'FOOD_SNACK', 'DESSERT', 'ADD_ON'].includes(String(c.category))
              ? c.category
              : 'MAIN_DRINK') as MenuCategory,
            trendTag: String(c.trendTag ?? selectedTrend?.title ?? 'R&D Produk Baru'),
            pitch: String(c.pitch ?? 'Konsep produk baru dengan perhitungan margin deterministik.'),
            targetCustomer: String(c.targetCustomer ?? 'Pelanggan utama toko'),
            base_price_rp: Math.max(5000, Math.round(Number(c.base_price_rp) || 24000)),
            other_cost_rp: Math.max(0, Math.round(Number(c.other_cost_rp) || 1000)),
            packaging_cost_rp: Math.max(0, Math.round(Number(c.packaging_cost_rp) || 1200)),
            ingredients: mappedIngs,
          });
        });

        if (concepts.every((c) => c.ingredients.length > 0)) {
          return {
            used_ai: true,
            store_name: storeName,
            business_type: businessType,
            existing_ingredient_count: ingredients.length,
            overstock_opportunity: overstockOpportunity,
            selected_trend: selectedTrend,
            concepts,
          };
        }
      }
    } catch {
      // Safe deterministic fallback below
    }
  }

  return {
    used_ai: false,
    store_name: storeName,
    business_type: businessType,
    existing_ingredient_count: ingredients.length,
    overstock_opportunity: overstockOpportunity,
    selected_trend: selectedTrend,
    concepts: buildDeterministicConcepts({
      businessType,
      goalText: params.goalText,
      trend: selectedTrend,
      targetPriceRp: params.targetPriceRp,
      targetMarginPct,
      existingIngredients: ingredients,
    }),
  };
}

export async function applyRndProductToCatalog(
  repo: StoreRepository,
  payload: {
    name: string;
    category: MenuCategory;
    base_price_rp: number;
    other_cost_rp: number;
    packaging_cost_rp: number;
    ingredients: {
      name: string;
      existing_code?: string;
      unit: 'ml' | 'g' | 'pcs' | 'lbr';
      unit_cost_rp: number;
      shelf_life_days: number;
      qty_per_serving: number;
      initial_stock_qty?: number;
    }[];
  }
) {
  const existing = await repo.getIngredients();
  const byCode = new Map(existing.map((i) => [i.code.toLowerCase(), i]));
  const byName = new Map(existing.map((i) => [i.name.toLowerCase(), i]));

  const createdIngredients: string[] = [];
  const recipes: { ingredientCode: string; qtyPerServing: number }[] = [];

  for (const ing of payload.ingredients) {
    let found =
      (ing.existing_code ? byCode.get(ing.existing_code.toLowerCase()) : undefined) ??
      byName.get(ing.name.toLowerCase());

    if (!found) {
      found = await repo.createIngredient({
        name: ing.name,
        unit: ing.unit,
        currentUnitCostRp: ing.unit_cost_rp,
        defaultShelfLifeDay: ing.shelf_life_days,
        isCritical: true,
        initialStockQty: ing.initial_stock_qty ?? (ing.unit === 'ml' || ing.unit === 'g' ? 2000 : 20),
        initialDteDays: ing.shelf_life_days,
      });
      byCode.set(found.code.toLowerCase(), found);
      byName.set(found.name.toLowerCase(), found);
      createdIngredients.push(found.name);
    }

    const existingRecipe = recipes.find((r) => r.ingredientCode === found!.code);
    if (existingRecipe) {
      existingRecipe.qtyPerServing += ing.qty_per_serving;
    } else {
      recipes.push({
        ingredientCode: found.code,
        qtyPerServing: ing.qty_per_serving,
      });
    }
  }

  const menu = await repo.createMenu({
    name: payload.name,
    category: payload.category,
    basePriceRp: payload.base_price_rp,
    otherCostRp: payload.other_cost_rp,
    packagingCostRp: payload.packaging_cost_rp,
    packagingIncludedInHpp: true,
    productionMode: 'MADE_TO_ORDER',
    prepTimeMinutes: 3,
    isActive: true,
    recipes,
  });

  return { menu, createdIngredients };
}
