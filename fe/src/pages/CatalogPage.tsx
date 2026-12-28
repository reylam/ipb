import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Link2,
  Loader2,
  PackagePlus,
  Plus,
  Search,
  Store,
  Trash2,
  Upload,
  Utensils,
  X,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/Skeleton';
import Reveal from '@/components/ui/Reveal';
import { useToast } from '@/components/ui/Toast';
import { useAuth } from '@/context/AuthContext';
import {
  BUSINESS_TYPE_META,
  CATEGORY_META,
  formatPct,
  formatQty,
  formatRp,
  type BusinessType,
  type MenuCategory,
} from '@/lib/formatters';
import {
  downloadIngredientXlsxTemplate,
  parseIngredientsSpreadsheetFile,
} from '@/lib/ingredientSheet';
import { cn } from '@/lib/utils';
import {
  api,
  ApiError,
  type ParsedIngredientImportDto,
  type PosCsvPreset,
  type WasteReasonCode,
} from '@/services/api';

const POS_CSV_PRESET_OPTIONS: { value: PosCsvPreset; label: string }[] = [
  { value: 'AUTO', label: 'Deteksi Otomatis' },
  { value: 'MOKA', label: 'Moka POS' },
  { value: 'MAJOO', label: 'Majoo' },
  { value: 'QASIR', label: 'Qasir' },
  { value: 'OLSERA', label: 'Olsera' },
  { value: 'NALARIS', label: 'Standar NALARIS' },
];

const POS_CSV_PRESET_LABELS: Record<Exclude<PosCsvPreset, 'AUTO'>, string> = {
  NALARIS: 'Standar NALARIS',
  MOKA: 'Moka POS',
  MAJOO: 'Majoo',
  QASIR: 'Qasir',
  OLSERA: 'Olsera',
};

const WASTE_REASON_OPTIONS: { value: WasteReasonCode; label: string }[] = [
  { value: 'OVER_ORDERING', label: 'Over-Ordering' },
  { value: 'LOW_TRAFFIC', label: 'Low Traffic / Weather' },
  { value: 'STORAGE_ISSUE', label: 'Storage / Chiller Issue' },
  { value: 'SUPPLIER_DEFECT', label: 'Supplier Quality Defect' },
  { value: 'OVER_PREP', label: 'Over-Prep' },
];

type TabKey = 'ingredients' | 'menus' | 'profile';

export default function CatalogPage() {
  const { store, setStore } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [tab, setTab] = useState<TabKey>('ingredients');

  // Add ingredient state
  const [ingName, setIngName] = useState('');
  const [ingUnit, setIngUnit] = useState<'ml' | 'g' | 'pcs' | 'lbr'>('g');
  const [ingCost, setIngCost] = useState('');
  const [ingShelf, setIngShelf] = useState('7');
  const [ingInitStock, setIngInitStock] = useState('');

  // Quick inline price edit
  const [editingIngId, setEditingIngId] = useState<string | null>(null);
  const [editingIngCost, setEditingIngCost] = useState('');

  // Add batch state
  const [batchIngId, setBatchIngId] = useState('');
  const [batchQty, setBatchQty] = useState('');
  const [batchExpiry, setBatchExpiry] = useState('');

  // Add menu state
  const [menuName, setMenuName] = useState('');
  const [menuCat, setMenuCat] = useState<MenuCategory>('MAIN_DRINK');
  const [menuPrice, setMenuPrice] = useState('');
  const [menuOtherCost, setMenuOtherCost] = useState('0');
  const [recipeIngCode, setRecipeIngCode] = useState('');
  const [recipeQty, setRecipeQty] = useState('');
  const [draftRecipes, setDraftRecipes] = useState<
    { ingredient_code: string; qty_per_serving: number }[]
  >([]);

  // Store profile state
  const [storeName, setStoreName] = useState(store?.name ?? '');
  const [storeType, setStoreType] = useState<BusinessType>(
    store?.business_type ?? 'COFFEE_SHOP'
  );
  const [storeCity, setStoreCity] = useState(store?.city ?? '');
  const [copied, setCopied] = useState(false);

  const catalogQuery = useQuery({
    queryKey: ['catalog', store?.id],
    queryFn: api.getCatalog,
    staleTime: 60_000,
  });

  const wasteSummary = catalogQuery.data?.waste_summary;
  const logWasteMutation = useMutation({
    mutationFn: (p: { batchId: string; reason: WasteReasonCode }) =>
      api.logBatchWaste(p.batchId, { reason: p.reason }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['catalog'] });
      pushToast({
        variant: 'success',
        title: 'Waste cause updated',
        description: 'Root-cause breakdown recalculated.',
      });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Unable to update waste cause',
        description: err instanceof ApiError ? err.message : 'Please try again.',
      });
    },
  });

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['catalog'] });
    await queryClient.invalidateQueries({ queryKey: ['overview'] });
    await queryClient.invalidateQueries({ queryKey: ['operations-live'] });
  };

  const addIngMutation = useMutation({
    mutationFn: api.createIngredient,
    onSuccess: async () => {
      setIngName('');
      setIngCost('');
      setIngInitStock('');
      await invalidateAll();
      pushToast({ variant: 'success', title: 'Bahan baku ditambahkan' });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Gagal menambah bahan',
        description: err instanceof ApiError ? err.message : 'Periksa input Anda.',
      });
    },
  });

  const updateIngMutation = useMutation({
    mutationFn: ({ id, cost }: { id: string; cost: number }) =>
      api.updateIngredient(id, { current_unit_cost_rp: cost }),
    onSuccess: async () => {
      setEditingIngId(null);
      await invalidateAll();
      pushToast({
        variant: 'success',
        title: 'Harga bahan diperbarui',
        description: 'HPP & margin seluruh menu terkait otomatis dihitung ulang.',
      });
    },
  });

  const deleteIngMutation = useMutation({
    mutationFn: api.deleteIngredient,
    onSuccess: async () => {
      await invalidateAll();
      pushToast({ variant: 'info', title: 'Bahan baku dihapus' });
    },
  });

  const addBatchMutation = useMutation({
    mutationFn: api.createBatch,
    onSuccess: async () => {
      setBatchQty('');
      setBatchExpiry('');
      setBatchIngId('');
      await invalidateAll();
      pushToast({ variant: 'success', title: 'Stok batch baru dicatat' });
    },
  });

  const addMenuMutation = useMutation({
    mutationFn: api.createMenu,
    onSuccess: async () => {
      setMenuName('');
      setMenuPrice('');
      setMenuOtherCost('0');
      setDraftRecipes([]);
      await invalidateAll();
      pushToast({ variant: 'success', title: 'Menu baru ditambahkan' });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Gagal menambah menu',
        description: err instanceof ApiError ? err.message : 'Periksa input Anda.',
      });
    },
  });

  const deleteMenuMutation = useMutation({
    mutationFn: api.deleteMenu,
    onSuccess: async () => {
      await invalidateAll();
      pushToast({ variant: 'info', title: 'Menu dihapus' });
    },
  });

  const updateStoreMutation = useMutation({
    mutationFn: api.updateStore,
    onSuccess: async (res) => {
      setStore(res.store);
      await invalidateAll();
      pushToast({ variant: 'success', title: 'Profil usaha disimpan' });
    },
  });

  const handleAddIng = (e: FormEvent) => {
    e.preventDefault();
    const costNum = Number(ingCost);
    if (!ingName.trim() || !costNum || costNum <= 0) return;
    addIngMutation.mutate({
      name: ingName.trim(),
      unit: ingUnit,
      current_unit_cost_rp: Math.round(costNum),
      default_shelf_life_days: Math.max(1, Number(ingShelf) || 7),
      initial_stock_qty: Number(ingInitStock) > 0 ? Number(ingInitStock) : undefined,
    });
  };

  const handleAddBatch = (e: FormEvent) => {
    e.preventDefault();
    if (!batchIngId || !Number(batchQty) || !batchExpiry) return;
    addBatchMutation.mutate({
      ingredient_id: batchIngId,
      remaining_qty: Number(batchQty),
      expires_at: new Date(batchExpiry).toISOString(),
    });
  };

  const handleAddMenu = (e: FormEvent) => {
    e.preventDefault();
    const price = Number(menuPrice);
    if (!menuName.trim() || !price) return;
    addMenuMutation.mutate({
      name: menuName.trim(),
      category: menuCat,
      base_price_rp: Math.round(price),
      other_cost_rp: Math.max(0, Math.round(Number(menuOtherCost) || 0)),
      recipes: draftRecipes,
    });
  };

  const addDraftRecipe = () => {
    const qty = Number(recipeQty);
    if (!recipeIngCode || !qty || qty <= 0) return;
    setDraftRecipes((prev) => [
      ...prev.filter((r) => r.ingredient_code !== recipeIngCode),
      { ingredient_code: recipeIngCode, qty_per_serving: qty },
    ]);
    setRecipeQty('');
  };

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const storefrontUrl = store ? `${window.location.origin}/toko/${store.slug}` : '';

  useEffect(() => {
    if (!storefrontUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(storefrontUrl, {
      width: 220,
      margin: 1,
      color: { dark: '#7C5649', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [storefrontUrl]);

  const copyLink = async () => {
    if (!storefrontUrl) return;
    await navigator.clipboard.writeText(storefrontUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const [csvSummary, setCsvSummary] = useState<string | null>(null);
  const [csvDetail, setCsvDetail] = useState<{
    preset: Exclude<PosCsvPreset, 'AUTO'>;
    mapped: string[];
    unmatched: string[];
  } | null>(null);
  const [csvPreset, setCsvPreset] = useState<PosCsvPreset>('AUTO');
  const [webhookTab, setWebhookTab] = useState<'inbound' | 'outbound'>('inbound');
  const [copiedPayload, setCopiedPayload] = useState(false);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [sheetUrl, setSheetUrl] = useState('');
  const [importPreviewRows, setImportPreviewRows] = useState<ParsedIngredientImportDto[]>([]);
  const [importSourceLabel, setImportSourceLabel] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const fetchSheetMutation = useMutation({
    mutationFn: api.fetchIngredientSheet,
    onSuccess: (res) => {
      setImportPreviewRows(res.items);
      setImportSourceLabel(`Google Sheets (${res.items.length} baris siap diatur)`);
      pushToast({
        variant: 'success',
        title: `${res.items.length} bahan dibaca dari Google Sheets`,
        description: 'Periksa atau ubah data di tabel pratinjau sebelum menyimpan.',
      });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Gagal membaca Google Sheets',
        description: err instanceof ApiError ? err.message : 'Pastikan tautan dapat diakses publik.',
      });
    },
  });

  const batchImportMutation = useMutation({
    mutationFn: api.batchImportIngredients,
    onSuccess: async (res) => {
      setImportPreviewRows([]);
      setImportSourceLabel(null);
      setSheetUrl('');
      await queryClient.invalidateQueries({ queryKey: ['catalog'] });
      await queryClient.invalidateQueries({ queryKey: ['overview'] });
      pushToast({
        variant: 'success',
        title: `${res.total_processed} bahan baku tersimpan`,
        description: `${res.created_count} bahan baru ditambahkan, ${res.updated_count} bahan diperbarui.`,
      });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Gagal menyimpan impor bahan',
        description: err instanceof ApiError ? err.message : 'Periksa kembali nilai angka tiap baris.',
      });
    },
  });

  const handleIngredientFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const rows = await parseIngredientsSpreadsheetFile(file);
      setImportPreviewRows(rows);
      setImportSourceLabel(`${file.name} (${rows.length} baris siap diatur)`);
      pushToast({
        variant: 'success',
        title: `${rows.length} bahan terbaca dari ${file.name}`,
        description: 'Anda dapat mengedit satuan, harga, dan stok awal sebelum menyimpan.',
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        title: 'Gagal membaca file spreadsheet',
        description: err instanceof Error ? err.message : 'Format file tidak didukung.',
      });
    }
  };

  const updatePreviewRow = (
    idx: number,
    patch: Partial<ParsedIngredientImportDto>
  ) => {
    setImportPreviewRows((prev) =>
      prev.map((r, i) => (i === idx ? { ...r, ...patch } : r))
    );
  };
  const importCsvMutation = useMutation({
    mutationFn: (vars: { csvText: string; preset: PosCsvPreset }) =>
      api.importOrdersCsv(vars.csvText, { preset: vars.preset }),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['overview'] });
      await queryClient.invalidateQueries({ queryKey: ['catalog'] });
      await queryClient.invalidateQueries({ queryKey: ['operations-live'] });
      const skipped = res.skipped_receipts ?? 0;
      const msg = `${res.imported_orders ?? 0} struk (${res.imported_items ?? 0} item) berhasil diimpor${skipped > 0 ? `, ${skipped} duplikat dilewati` : ''}.`;
      const mapped = Object.entries(res.mapped_columns)
        .filter((entry): entry is [string, string] => Boolean(entry[1]))
        .map(([key, col]) => `${key}: ${col}`);
      setCsvSummary(msg);
      setCsvDetail({
        preset: res.detected_preset,
        mapped,
        unmatched: res.unmatched_menus,
      });
      pushToast({ variant: 'success', title: 'Impor Transaksi POS Berhasil', description: msg });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Gagal impor CSV',
        description: err instanceof ApiError ? err.message : 'Format CSV tidak valid.',
      });
    },
  });

  const posPreviewQuery = useQuery({
    queryKey: ['pos-integration-preview', store?.id],
    queryFn: api.getPosIntegrationPreview,
    enabled: tab === 'profile',
    staleTime: 30_000,
  });

  const syncPosMutation = useMutation({
    mutationFn: api.syncPosOrders,
    onSuccess: async (res) => {
      if (res.dry_run) {
        const msg = `Validasi berhasil (${res.source_pos}): ${res.valid_orders ?? 0} struk dan ${res.valid_items ?? 0} item siap diterima.`;
        setSyncStatus(msg);
        pushToast({ variant: 'success', title: 'Payload POS Valid', description: msg });
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ['overview'] });
      await queryClient.invalidateQueries({ queryKey: ['catalog'] });
      await queryClient.invalidateQueries({ queryKey: ['operations-live'] });
      const msg = `${res.imported_orders ?? 0} struk (${res.imported_items ?? 0} item) tersinkronisasi dari ${res.source_pos}${res.skipped_receipts ? `, ${res.skipped_receipts} duplikat dilewati` : ''}.`;
      setSyncStatus(msg);
      pushToast({ variant: 'success', title: 'Sinkronisasi POS Berhasil', description: msg });
    },
    onError: (err) => {
      pushToast({
        variant: 'error',
        title: 'Gagal sinkronisasi POS',
        description: err instanceof ApiError ? err.message : 'Payload tidak valid.',
      });
    },
  });

  const handleCopyPayload = async (data: unknown) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setCopiedPayload(true);
      setTimeout(() => setCopiedPayload(false), 1800);
      pushToast({ variant: 'success', title: 'JSON disalin', description: 'Payload siap ditempel ke alat integrasi POS atau webhook.' });
    } catch {
      pushToast({ variant: 'error', title: 'Gagal menyalin', description: 'Salin teks JSON secara manual.' });
    }
  };

  const handleCsvFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    importCsvMutation.mutate({ csvText: text, preset: csvPreset });
  };

  const downloadSampleCsv = () => {
    const sampleMenus = menus.slice(0, 3);
    const now = new Date();
    const nowIso = now.toISOString();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    const suffix = Date.now().toString().slice(-4);
    const fallbackMenu = [{ code: 'M01', name: 'Menu Contoh' }];
    const items = sampleMenus.length > 0 ? sampleMenus : fallbackMenu;

    let rows: string[];
    let presetFileTag = 'nalaris';

    if (csvPreset === 'MOKA') {
      presetFileTag = 'moka';
      rows = [
        'Receipt Number,Items,Quantity,Date,Time,Sales Type',
        ...items.map((m, idx) => `MK-${suffix}-${idx + 1},"${m.name}",${idx === 0 ? 2 : 1},${dd}/${mm}/${yyyy},14:3${idx},${idx === 0 ? 'Dine In' : 'GoFood'}`),
      ];
    } else if (csvPreset === 'MAJOO') {
      presetFileTag = 'majoo';
      rows = [
        'No. Struk,Nama Produk,Jumlah,Tanggal Transaksi,Tipe Order',
        ...items.map((m, idx) => `MJ-${suffix}-${idx + 1},"${m.name}",${idx === 0 ? 2 : 1},${dd}/${mm}/${yyyy} 14:3${idx},${idx === 0 ? 'Kasir' : 'GrabFood'}`),
      ];
    } else if (csvPreset === 'QASIR') {
      presetFileTag = 'qasir';
      rows = [
        'Kode Transaksi,Nama Barang,Kuantitas,Waktu Transaksi,Tipe Pesanan',
        ...items.map((m, idx) => `QS-${suffix}-${idx + 1},"${m.name}",${idx === 0 ? 2 : 1},${dd}-${mm}-${yyyy} 14:3${idx}:00,${idx === 0 ? 'Take Away' : 'ShopeeFood'}`),
      ];
    } else if (csvPreset === 'OLSERA') {
      presetFileTag = 'olsera';
      rows = [
        'Order No,Product Name,Qty,Order Date,Sales Channel',
        ...items.map((m, idx) => `OL-${suffix}-${idx + 1},"${m.name}",${idx === 0 ? 2 : 1},${yyyy}-${mm}-${dd} 14:3${idx},${idx === 0 ? 'POS' : 'GoFood'}`),
      ];
    } else {
      rows = [
        'receipt_id,menu_code,qty,ordered_at,is_new_customer,sales_channel',
        ...items.map((m, idx) => `POS-${suffix}-${idx + 1},${m.code},${idx === 0 ? 2 : 1},${nowIso},${idx === 0 ? 'true' : 'false'},DIRECT_WEB`),
      ];
    }

    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `template-pos-${presetFileTag}-${store?.slug ?? 'toko'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const ingredients = catalogQuery.data?.ingredients ?? [];
  const menus = catalogQuery.data?.menus ?? [];
  const q = searchTerm.trim().toLowerCase();
  const filteredIngredients = q
    ? ingredients.filter(
        (i) => i.name.toLowerCase().includes(q) || i.code.toLowerCase().includes(q)
      )
    : ingredients;
  const filteredMenus = q
    ? menus.filter(
        (m) => m.name.toLowerCase().includes(q) || m.code.toLowerCase().includes(q)
      )
    : menus;
  const totalBatches = ingredients.reduce((sum, i) => sum + i.batches.length, 0);
  const avgMenuMarginPct =
    menus.length > 0
      ? Math.round(
          (menus.reduce((sum, m) => sum + m.cm_pct, 0) / menus.length) * 10
        ) / 10
      : 0;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-slate-900">
          Catalog &amp; Stock
        </h1>
        <p className="mt-0.5 text-[12.5px] text-slate-500">
          Manage raw ingredients, perishable expiry batches, menu recipes (BOM), and store settings.
        </p>
      </header>

      {/* Single-Layer Segmented Summary Bar */}
      <section className="grid grid-cols-1 divide-y divide-slate-200/80 rounded-xl border border-slate-200/80 bg-white sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="px-5 py-3.5">
          <p className="text-[12px] text-slate-500">Tracked Ingredients</p>
          <p className="mt-1 text-[22px] font-semibold tabular-nums text-slate-900">
            {ingredients.length}{' '}
            <span className="text-[12px] font-normal text-slate-400">
              · {totalBatches} batches
            </span>
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-[12px] text-slate-500">Active Menu SKUs</p>
          <p className="mt-1 text-[22px] font-semibold tabular-nums text-slate-900">
            {menus.length}{' '}
            <span className="text-[12px] font-normal text-slate-400">live on storefront</span>
          </p>
        </div>
        <div className="px-5 py-3.5">
          <p className="text-[12px] text-slate-500">Avg Contribution Margin</p>
          <p className="mt-1 text-[22px] font-semibold tabular-nums text-[#7C5649]">
            {formatPct(avgMenuMarginPct)}
          </p>
        </div>
      </section>

      {/* Clean Underline Tabs (sticky on scroll) */}
      <div className="no-scrollbar sticky top-14 z-20 -mx-5 flex gap-6 overflow-x-auto border-b border-slate-200 bg-[#FAF8F1]/95 px-5 pt-3 text-[13px] font-medium backdrop-blur-sm sm:-mx-8 sm:px-8 lg:top-0">
        {(
          [
            { key: 'ingredients', label: `Ingredients & Stock (${ingredients.length})`, icon: PackagePlus },
            { key: 'menus', label: `Menus & Recipes (${menus.length})`, icon: Utensils },
            { key: 'profile', label: 'Store Profile', icon: Store },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap pb-3 transition',
              tab === key
                ? 'text-[#7C5649]'
                : 'text-slate-500 hover:text-slate-900'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
            {tab === key && (
              <span className="absolute inset-x-0 -bottom-px h-0.5 bg-[#7C5649]" />
            )}
          </button>
        ))}
        <Link
          to="/rnd"
          className="relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap pb-3 text-[#6B5E56] transition hover:text-[#7C5649]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>R&amp;D Menu</span>
        </Link>
      </div>

      {catalogQuery.isLoading ? (
        <Skeleton className="h-72 w-full rounded-2xl" />
      ) : tab === 'ingredients' ? (
        <Reveal key="ingredients">
        <div className="space-y-5">
          {/* Bulk Import Ingredients via XLSX / CSV / Google Sheets + Editable Preview */}
          <section className="rounded-[16px] border border-slate-200/80 bg-white p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-[15px] font-medium text-[#2B211C]">
                  <FileSpreadsheet className="h-4 w-4 text-[#7C5649]" />
                  <span>Bulk Import Ingredients (Excel .xlsx / Google Sheets)</span>
                </h2>
                <p className="mt-0.5 text-[12px] text-[#797C86]">
                  Upload an Excel/CSV file or paste a public Google Sheets link, edit values in the preview table, and save in bulk.
                </p>
              </div>
              <button
                type="button"
                onClick={() => downloadIngredientXlsxTemplate(store?.slug)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-[12px] font-medium text-[#2B211C] transition hover:border-slate-300 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Download .xlsx Template</span>
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 lg:grid-cols-12">
              <div className="flex items-center lg:col-span-4">
                <label className="flex h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-[10px] bg-[#7C5649] px-4 text-[12.5px] font-medium text-white transition hover:bg-[#634237]">
                  <Upload className="h-4 w-4" />
                  <span>Choose .xlsx / .csv File</span>
                  <input
                    id="catalog-xlsx-upload"
                    name="ingredientSpreadsheet"
                    type="file"
                    accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={(e) => void handleIngredientFile(e)}
                    className="hidden"
                  />
                </label>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!sheetUrl.trim()) return;
                  fetchSheetMutation.mutate(sheetUrl.trim());
                }}
                className="flex gap-2 lg:col-span-8"
              >
                <div className="relative min-w-0 flex-1">
                  <Link2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <label htmlFor="catalog-sheet-url" className="sr-only">
                    Public Google Sheets URL
                  </label>
                  <input
                    id="catalog-sheet-url"
                    name="sheetUrl"
                    type="url"
                    value={sheetUrl}
                    onChange={(e) => setSheetUrl(e.target.value)}
                    placeholder="Paste public Google Sheets URL (https://docs.google.com/spreadsheets/d/...)"
                    className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] pl-9 pr-3 text-[12.5px] text-[#2B211C] placeholder:text-[#94A3B8] focus:border-[#7C5649] focus:bg-white focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={fetchSheetMutation.isPending || !sheetUrl.trim()}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[10px] border border-[#7C5649] bg-[#F2ECE7] px-4 text-[12.5px] font-medium text-[#7C5649] transition hover:bg-[#7C5649] hover:text-white disabled:opacity-50"
                >
                  {fetchSheetMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Fetch Sheet</span>
                </button>
              </form>
            </div>

            {importPreviewRows.length > 0 && (
              <div className="mt-4 rounded-xl border border-[#DFD3C8] bg-[#F5F3E6] p-4">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-[#7C5649]">
                      Import Preview &amp; Inline Editor ({importSourceLabel})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Review or edit values below before saving to your store catalog.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setImportPreviewRows([]);
                        setImportSourceLabel(null);
                      }}
                      className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-600 hover:bg-slate-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Cancel</span>
                    </button>
                    <button
                      type="button"
                      disabled={batchImportMutation.isPending}
                      onClick={() => batchImportMutation.mutate(importPreviewRows)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#7C5649] px-3.5 text-[11px] font-medium text-white hover:bg-[#634237] disabled:opacity-60"
                    >
                      {batchImportMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      <span>Save {importPreviewRows.length} Ingredients</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
                  <table className="w-full min-w-[640px] text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                      <tr>
                        <th className="px-2.5 py-2 text-left font-medium">Ingredient Name</th>
                        <th className="px-2 py-2 text-left font-medium">Unit</th>
                        <th className="px-2 py-2 text-right font-medium">Unit Cost (Rp)</th>
                        <th className="px-2 py-2 text-right font-medium">Shelf Life (d)</th>
                        <th className="px-2 py-2 text-right font-medium">Initial Stock</th>
                        <th className="px-2 py-2 text-center font-medium">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {importPreviewRows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-2.5 py-1.5">
                            <input
                              type="text"
                              value={row.name}
                              onChange={(e) => updatePreviewRow(idx, { name: e.target.value })}
                              className="w-full rounded-md border border-slate-200 px-2 py-1 text-xs font-medium"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <select
                              value={row.unit}
                              onChange={(e) =>
                                updatePreviewRow(idx, {
                                  unit: e.target.value as ParsedIngredientImportDto['unit'],
                                })
                              }
                              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs"
                            >
                              <option value="ml">ml</option>
                              <option value="g">g</option>
                              <option value="pcs">pcs</option>
                              <option value="lbr">lbr</option>
                            </select>
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="number"
                              min={1}
                              value={row.current_unit_cost_rp}
                              onChange={(e) =>
                                updatePreviewRow(idx, {
                                  current_unit_cost_rp: Math.max(1, Number(e.target.value) || 1),
                                })
                              }
                              className="w-24 rounded-md border border-slate-200 px-2 py-1 text-right text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="number"
                              min={1}
                              max={365}
                              value={row.default_shelf_life_days}
                              onChange={(e) => {
                                const days = Math.max(1, Number(e.target.value) || 1);
                                updatePreviewRow(idx, {
                                  default_shelf_life_days: days,
                                  initial_dte_days: days,
                                });
                              }}
                              className="w-16 rounded-md border border-slate-200 px-2 py-1 text-right text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="number"
                              min={0}
                              value={row.initial_stock_qty}
                              onChange={(e) =>
                                updatePreviewRow(idx, {
                                  initial_stock_qty: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-24 rounded-md border border-slate-200 px-2 py-1 text-right text-xs tabular-nums"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setImportPreviewRows((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                              aria-label="Hapus baris"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>

          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* Left: Ingredient Table */}
          <section className="rounded-[16px] border border-slate-200/80 bg-white p-5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-slate-900">Ingredients List</h2>
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search ingredients..."
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#FAF8F1] pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#7C5649] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
            {filteredIngredients.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-[#FAF8F1] p-6 text-center text-xs text-slate-500">
                {ingredients.length === 0
                  ? 'No ingredients yet. Add one using the form or import a spreadsheet.'
                  : 'No ingredients match your search.'}
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[540px] text-xs tabular-nums">
                  <thead className="border-b border-slate-200 text-[11px] text-slate-500">
                    <tr>
                      <th className="py-2.5 text-left font-medium">Ingredient</th>
                      <th className="py-2.5 text-right font-medium">Unit Cost</th>
                      <th className="py-2.5 text-right font-medium">Usable Stock</th>
                      <th className="py-2.5 text-right font-medium">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredIngredients.map((ing) => (
                      <tr key={ing.id}>
                        <td className="py-3">
                          <p className="font-semibold text-slate-900">{ing.name}</p>
                          <p className="text-[11px] text-slate-400">
                            {ing.code} • {ing.batches.length} batch
                          </p>
                        </td>
                        <td className="py-3 text-right">
                          {editingIngId === ing.id ? (
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="number"
                                min="1"
                                value={editingIngCost}
                                onChange={(e) => setEditingIngCost(e.target.value)}
                                className="w-20 rounded-lg border border-[#7C5649] bg-[#F5F3E6] px-2 py-1 text-right text-xs font-bold"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateIngMutation.mutate({
                                    id: ing.id,
                                    cost: Math.max(1, Math.round(Number(editingIngCost))),
                                  })
                                }
                                className="rounded-lg bg-[#7C5649] p-1.5 text-white"
                                aria-label="Simpan harga"
                              >
                                <Check className="h-3 w-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingIngId(ing.id);
                                setEditingIngCost(String(ing.current_unit_cost_rp));
                              }}
                              className="rounded-md px-2 py-1 font-bold text-[#7C5649] hover:bg-[#E9F1FD]"
                              title="Klik untuk ubah harga bahan"
                            >
                              {formatRp(ing.current_unit_cost_rp)}/{ing.unit}
                            </button>
                          )}
                        </td>
                        <td className="py-3 text-right font-semibold text-slate-700">
                          {formatQty(ing.usable_qty, ing.unit)}
                        </td>
                        <td className="py-3 text-right">
                          <button
                            type="button"
                            onClick={() => deleteIngMutation.mutate(ing.id)}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            aria-label={`Hapus ${ing.name}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Expired Stock & Waste Root-Cause Analysis */}
            <div className="mt-6 border-t border-slate-100 pt-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-[14px] font-semibold text-slate-900">
                    Expired Stock &amp; Waste Analysis
                  </h3>
                  <p className="mt-0.5 text-[11.5px] text-slate-500">
                    Expired batches are locked from production and tracked strictly as waste.
                  </p>
                </div>
                {wasteSummary && wasteSummary.expired_batch_count > 0 && (
                  <span className="rounded-md bg-rose-50 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-rose-700">
                    {formatRp(wasteSummary.total_waste_rp)} · {wasteSummary.expired_batch_count} blocked
                  </span>
                )}
              </div>

              {!wasteSummary || wasteSummary.expired_batch_count === 0 ? (
                <p className="mt-3 rounded-xl border border-slate-200/80 bg-[#FAF8F1] px-4 py-3 text-xs text-slate-600">
                  Zero expired batches recorded. All active stock is within safe shelf life.
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-4 py-3 text-xs text-amber-900">
                    <p className="font-semibold">
                      Top cause: {wasteSummary.top_reason_label}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-amber-800">
                      {wasteSummary.prevention_tip}
                    </p>
                  </div>

                  <div className="space-y-2">
                    {wasteSummary.items.map((item) => (
                      <div
                        key={item.batch_id}
                        className="flex flex-col justify-between gap-2 rounded-xl border border-slate-200/80 bg-[#FAF8F1] px-3.5 py-2.5 sm:flex-row sm:items-center"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-slate-900">
                            {item.ingredient_name}{' '}
                            <span className="font-normal text-slate-400">
                              · {item.batch_code}
                            </span>
                          </p>
                          <p className="mt-0.5 text-[11px] tabular-nums text-slate-500">
                            {formatQty(item.qty, item.unit)} · Loss {formatRp(item.waste_value_rp)}
                          </p>
                        </div>
                        <select
                          value={item.reason}
                          disabled={logWasteMutation.isPending}
                          onChange={(e) =>
                            logWasteMutation.mutate({
                              batchId: item.batch_id,
                              reason: e.target.value as WasteReasonCode,
                            })
                          }
                          aria-label={`Waste cause for ${item.batch_code}`}
                          className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-[11.5px] font-medium text-slate-700 focus:border-[#7C5649] focus:outline-none"
                        >
                          {WASTE_REASON_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Right: Add Ingredient & Restock Batch Forms */}
          <div className="space-y-4 lg:col-span-4">
            <form
              onSubmit={handleAddIng}
              className="space-y-3 rounded-[16px] border border-slate-200/80 bg-white p-5"
            >
              <h3 className="text-[14px] font-medium text-[#2B211C]">Add Raw Ingredient</h3>
              <div>
                <label htmlFor="ing-name" className="mb-1 block text-[11px] font-medium text-[#797C86]">
                  Ingredient name
                </label>
                <input
                  id="ing-name"
                  name="ingName"
                  type="text"
                  value={ingName}
                  onChange={(e) => setIngName(e.target.value)}
                  placeholder="e.g. Fresh Milk"
                  className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-xs text-[#2B211C] focus:border-[#7C5649] focus:bg-white focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="ing-unit" className="mb-1 block text-[11px] font-medium text-[#797C86]">
                    Unit
                  </label>
                  <select
                    id="ing-unit"
                    name="ingUnit"
                    value={ingUnit}
                    onChange={(e) => setIngUnit(e.target.value as typeof ingUnit)}
                    className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-2.5 text-xs text-[#2B211C] focus:border-[#7C5649] focus:bg-white focus:outline-none"
                  >
                    <option value="g">Gram (g)</option>
                    <option value="ml">Milliliter (ml)</option>
                    <option value="pcs">Pieces (pcs)</option>
                    <option value="lbr">Sheets (lbr)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="ing-cost" className="mb-1 block text-[11px] font-medium text-[#797C86]">
                    Cost (Rp / unit)
                  </label>
                  <input
                    id="ing-cost"
                    name="ingCost"
                    type="number"
                    min="1"
                    value={ingCost}
                    onChange={(e) => setIngCost(e.target.value)}
                    placeholder="e.g. 20"
                    className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-xs text-[#2B211C] tabular-nums focus:border-[#7C5649] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="ing-shelf" className="mb-1 block text-[11px] font-medium text-[#797C86]">
                    Shelf life (days)
                  </label>
                  <input
                    id="ing-shelf"
                    name="ingShelf"
                    type="number"
                    min="1"
                    value={ingShelf}
                    onChange={(e) => setIngShelf(e.target.value)}
                    placeholder="7"
                    className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-xs text-[#2B211C] tabular-nums focus:border-[#7C5649] focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="ing-init-stock" className="mb-1 block text-[11px] font-medium text-[#797C86]">
                    Initial stock (opt.)
                  </label>
                  <input
                    id="ing-init-stock"
                    name="ingInitStock"
                    type="number"
                    min="0"
                    value={ingInitStock}
                    onChange={(e) => setIngInitStock(e.target.value)}
                    placeholder="0"
                    className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-xs text-[#2B211C] tabular-nums focus:border-[#7C5649] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={addIngMutation.isPending}
                className="flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] bg-[#7C5649] text-xs font-medium text-white transition hover:bg-[#634237] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>Save Ingredient</span>
              </button>
            </form>

            {ingredients.length > 0 && (
              <form
                onSubmit={handleAddBatch}
                className="space-y-3 rounded-[16px] border border-slate-200/80 bg-white p-5"
              >
                <h3 className="text-[14px] font-semibold text-slate-900">Restock New Batch</h3>
                <div>
                  <label htmlFor="batch-ing" className="mb-1 block text-[11px] font-medium text-slate-500">
                    Ingredient
                  </label>
                  <select
                    id="batch-ing"
                    name="batchIngredient"
                    value={batchIngId}
                    onChange={(e) => setBatchIngId(e.target.value)}
                    className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-xs text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
                  >
                    <option value="">Select ingredient...</option>
                    {ingredients.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="batch-qty" className="mb-1 block text-[11px] font-medium text-slate-500">
                      Quantity
                    </label>
                    <input
                      id="batch-qty"
                      name="batchQty"
                      type="number"
                      min="1"
                      value={batchQty}
                      onChange={(e) => setBatchQty(e.target.value)}
                      placeholder="e.g. 2000"
                      className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-xs tabular-nums text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="batch-expiry" className="mb-1 block text-[11px] font-medium text-slate-500">
                      Expiry date
                    </label>
                    <input
                      id="batch-expiry"
                      name="batchExpiry"
                      type="date"
                      value={batchExpiry}
                      onChange={(e) => setBatchExpiry(e.target.value)}
                      className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-2.5 text-xs text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={addBatchMutation.isPending}
                  className="flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] border border-[#7C5649] bg-[#F2ECE7] text-xs font-medium text-[#7C5649] transition hover:bg-[#7C5649] hover:text-white disabled:opacity-50"
                >
                  <PackagePlus className="h-4 w-4" />
                  <span>Record Incoming Batch</span>
                </button>
              </form>
            )}
          </div>
        </div>
        </div>
        </Reveal>
      ) : tab === 'menus' ? (
        <div key="menus" className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          <section className="rounded-[16px] border border-slate-200/80 bg-white p-5 lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-[15px] font-semibold text-slate-900">Menus &amp; Contribution Margin</h2>
              <div className="relative w-full sm:w-56">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search menus..."
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#FAF8F1] pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#7C5649] focus:bg-white focus:outline-none"
                />
              </div>
            </div>
            {filteredMenus.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-[#FAF8F1] p-6 text-center text-xs text-slate-500">
                {menus.length === 0
                  ? 'No menu items registered yet. Add your first SKU on the right.'
                  : 'No menus match your search.'}
              </p>
            ) : (
              <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {filteredMenus.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-slate-200/80 bg-[#FAF8F1] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          className={cn(
                            'inline-block rounded-md border px-2 py-0.5 text-[10px] font-medium',
                            CATEGORY_META[m.category].badgeClass
                          )}
                        >
                          {CATEGORY_META[m.category].label}
                        </span>
                        <p className="mt-1.5 truncate text-[14px] font-semibold text-slate-900">
                          {m.name}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteMenuMutation.mutate(m.id)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label={`Delete ${m.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-slate-200/60 bg-white p-2.5 text-[11px] tabular-nums">
                      <div>
                        <p className="text-slate-400">Price</p>
                        <p className="font-semibold text-slate-900">{formatRp(m.base_price_rp)}</p>
                      </div>
                      <div>
                        <p className="text-slate-400">HPP</p>
                        <p className="font-semibold text-slate-700">{formatRp(m.hpp_rp)}</p>
                      </div>
                      <div>
                        <p className="text-slate-400">Margin</p>
                        <p className={cn('font-semibold', m.cm_pct < 15 ? 'text-rose-600' : 'text-emerald-700')}>
                          {formatPct(m.cm_pct)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <form
            onSubmit={handleAddMenu}
            className="h-fit space-y-3 rounded-[16px] border border-slate-200/80 bg-white p-5 lg:sticky lg:top-16 lg:col-span-4 lg:max-h-[calc(100vh-5rem)] lg:overflow-y-auto"
          >
            <h3 className="text-[14px] font-semibold text-slate-900">Add New Menu</h3>
            <div>
              <label htmlFor="menu-name" className="mb-1 block text-[11px] font-medium text-slate-500">
                Menu name
              </label>
              <input
                id="menu-name"
                name="menuName"
                type="text"
                value={menuName}
                onChange={(e) => setMenuName(e.target.value)}
                placeholder="e.g. Iced Caramel Latte"
                className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-xs text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="menu-cat" className="mb-1 block text-[11px] font-medium text-slate-500">
                Category
              </label>
              <select
                id="menu-cat"
                name="menuCategory"
                value={menuCat}
                onChange={(e) => setMenuCat(e.target.value as MenuCategory)}
                className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-xs text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
              >
                <option value="MAIN_DRINK">Main Drinks</option>
                <option value="FOOD_SNACK">Snacks &amp; Sides</option>
                <option value="DESSERT">Desserts</option>
                <option value="ADD_ON">Add-ons</option>
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="menu-price" className="mb-1 block text-[11px] font-medium text-slate-500">
                  Selling price (Rp)
                </label>
                <input
                  id="menu-price"
                  name="menuPrice"
                  type="number"
                  min="500"
                  value={menuPrice}
                  onChange={(e) => setMenuPrice(e.target.value)}
                  placeholder="24000"
                  className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-xs tabular-nums text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="menu-other-cost" className="mb-1 block text-[11px] font-medium text-slate-500">
                  Packaging / other
                </label>
                <input
                  id="menu-other-cost"
                  name="menuOtherCost"
                  type="number"
                  min="0"
                  value={menuOtherCost}
                  onChange={(e) => setMenuOtherCost(e.target.value)}
                  placeholder="1500"
                  className="h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-xs tabular-nums text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
                />
              </div>
            </div>

            {ingredients.length > 0 && (
              <div className="space-y-2 rounded-xl border border-slate-200/70 bg-[#FAF8F1] p-3">
                <p className="text-[11px] font-semibold text-slate-700">Recipe / BOM (Optional)</p>
                <div className="flex gap-1.5">
                  <select
                    value={recipeIngCode}
                    onChange={(e) => setRecipeIngCode(e.target.value)}
                    className="h-9 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-900"
                  >
                    <option value="">Select ingredient...</option>
                    {ingredients.map((i) => (
                      <option key={i.code} value={i.code}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min="1"
                    value={recipeQty}
                    onChange={(e) => setRecipeQty(e.target.value)}
                    placeholder="Qty"
                    className="h-9 w-16 rounded-lg border border-slate-200 bg-white px-2 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={addDraftRecipe}
                    className="h-9 rounded-lg bg-[#7C5649] px-2.5 text-xs font-semibold text-white hover:bg-[#634237]"
                  >
                    +
                  </button>
                </div>
                {draftRecipes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {draftRecipes.map((r) => (
                      <span
                        key={r.ingredient_code}
                        className="rounded-md bg-[#F2ECE7] px-2 py-0.5 text-[10px] font-medium text-[#7C5649]"
                      >
                        {r.ingredient_code}: {r.qty_per_serving}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={addMenuMutation.isPending}
              className="flex h-10 w-full items-center justify-center gap-1.5 rounded-[10px] bg-[#7C5649] text-xs font-medium text-white transition hover:bg-[#634237] disabled:opacity-50"
            >
              {addMenuMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>Save Menu</span>
            </button>
          </form>
        </div>
      ) : (
        <Reveal key="profile">
        <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateStoreMutation.mutate({
                name: storeName.trim(),
                business_type: storeType,
                city: storeCity.trim() || null,
              });
            }}
            className="space-y-4 rounded-[16px] border border-slate-200/80 bg-white p-6"
          >
            <h2 className="text-[15px] font-semibold text-slate-900">Store Profile</h2>
            <div>
              <label htmlFor="profile-store-name" className="text-xs font-medium text-slate-600">
                Store name
              </label>
              <input
                id="profile-store-name"
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="mt-1 h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-sm text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="profile-store-type" className="text-xs font-medium text-slate-600">
                Business format
              </label>
              <select
                id="profile-store-type"
                value={storeType}
                onChange={(e) => setStoreType(e.target.value as BusinessType)}
                className="mt-1 h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-sm text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
              >
                {Object.entries(BUSINESS_TYPE_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="profile-store-city" className="text-xs font-medium text-slate-600">
                City
              </label>
              <input
                id="profile-store-city"
                type="text"
                value={storeCity}
                onChange={(e) => setStoreCity(e.target.value)}
                className="mt-1 h-10 w-full rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 text-sm text-slate-900 focus:border-[#7C5649] focus:bg-white focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={updateStoreMutation.isPending}
              className="flex h-10 items-center justify-center rounded-[10px] bg-[#7C5649] px-5 text-xs font-medium text-white transition hover:bg-[#634237]"
            >
              Save Changes
            </button>
          </form>

          <div className="space-y-4 rounded-[16px] border border-slate-200/80 bg-white p-6">
            <h2 className="text-[15px] font-semibold text-slate-900">
              Public Customer Storefront
            </h2>
            <p className="text-xs leading-relaxed text-slate-500">
              Share this link or QR code with your customers. Approved promos and smart upsells publish here automatically.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={storefrontUrl}
                className="h-10 min-w-0 flex-1 rounded-[10px] border border-slate-200 bg-[#FAF8F1] px-3 font-mono text-xs text-slate-700"
              />
              <button
                type="button"
                onClick={() => void copyLink()}
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-[10px] border border-[#DFD3C8] bg-[#F2ECE7] px-3.5 text-xs font-medium text-[#7C5649] hover:bg-[#7C5649] hover:text-white"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            {store && (
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200/80 bg-[#FAF8F1] p-4">
                {qrDataUrl && (
                  <img
                    src={qrDataUrl}
                    alt={`Storefront QR Code for ${store.name}`}
                    className="h-28 w-28 shrink-0 rounded-xl border border-[#DFD3C8] bg-white p-1.5"
                  />
                )}
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="text-xs font-semibold text-slate-900">
                    Table Tent &amp; Counter QR Code
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Scan from any phone to open your live menu, off-peak promos, and smart upsells with no login required.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/toko/${store.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#7C5649] px-3.5 text-xs font-medium text-white transition hover:bg-[#634237]"
                    >
                      <span>Open Storefront</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    {qrDataUrl && (
                      <a
                        href={qrDataUrl}
                        download={`qr-store-${store.slug}.png`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#DFD3C8] bg-white px-3.5 text-xs font-medium text-[#7C5649] hover:bg-[#F2ECE7]"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download QR PNG</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="space-y-4 rounded-[16px] border border-slate-200/80 bg-white p-6 md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-slate-900">
                  Impor Transaksi POS (CSV)
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Unggah file ekspor CSV dari kasir Anda untuk memperbarui matriks menu Kasavana-Smith dan proyeksi stok otomatis.
                </p>
              </div>
              <button
                type="button"
                onClick={downloadSampleCsv}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#DFD3C8] bg-[#F2ECE7] px-3.5 text-xs font-medium text-[#7C5649] hover:bg-[#7C5649] hover:text-white"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Unduh Template CSV</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {POS_CSV_PRESET_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setCsvPreset(opt.value)}
                  className={cn(
                    'rounded-full border px-3 py-1 text-xs font-medium transition',
                    csvPreset === opt.value
                      ? 'border-[#7C5649] bg-[#7C5649] text-white'
                      : 'border-slate-200 bg-[#FAF8F1] text-slate-600 hover:border-[#7C5649] hover:text-[#7C5649]'
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-[10px] bg-[#7C5649] px-4 text-xs font-medium text-white transition hover:bg-[#634237]">
                {importCsvMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                <span>Unggah File CSV POS</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => void handleCsvFile(e)}
                  disabled={importCsvMutation.isPending}
                  className="hidden"
                />
              </label>
              <span className="font-mono text-[11px] text-slate-500">
                Format aktif: {csvPreset === 'AUTO' ? 'Deteksi otomatis (Moka, Majoo, Qasir, Olsera, Standar)' : POS_CSV_PRESET_LABELS[csvPreset]}
              </span>
            </div>

            {csvSummary && (
              <div className="space-y-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900">
                <p className="font-semibold">{csvSummary}</p>
                {csvDetail && (
                  <p className="text-[11px] text-emerald-800">
                    Preset terdeteksi: <span className="font-semibold">{POS_CSV_PRESET_LABELS[csvDetail.preset]}</span>
                    {csvDetail.mapped.length > 0 ? ` · Kolom dipetakan: ${csvDetail.mapped.join(', ')}` : ''}
                  </p>
                )}
                {csvDetail && csvDetail.unmatched.length > 0 && (
                  <p className="text-[11px] text-amber-800">
                    Menu belum dikenali di katalog: {csvDetail.unmatched.join(', ')}
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-4 rounded-[16px] border border-slate-200/80 bg-white p-6 md:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold text-slate-900">
                  Integrasi POS &amp; Pratinjau Payload Webhook
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Kontrak JSON untuk sinkronisasi transaksi kasir masuk dan notifikasi webhook keluar saat keputusan disetujui pemilik.
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-[10px] border border-slate-200 bg-[#FAF8F1] p-1">
                <button
                  type="button"
                  onClick={() => setWebhookTab('inbound')}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-medium transition',
                    webhookTab === 'inbound'
                      ? 'bg-[#7C5649] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Sinkronisasi POS Masuk
                </button>
                <button
                  type="button"
                  onClick={() => setWebhookTab('outbound')}
                  className={cn(
                    'rounded-lg px-3 py-1.5 text-xs font-medium transition',
                    webhookTab === 'outbound'
                      ? 'bg-[#7C5649] text-white'
                      : 'text-slate-600 hover:text-slate-900'
                  )}
                >
                  Webhook Persetujuan HITL
                </button>
              </div>
            </div>

            {posPreviewQuery.isLoading ? (
              <Skeleton className="h-44 w-full rounded-xl" />
            ) : posPreviewQuery.data ? (
              (() => {
                const preview = posPreviewQuery.data;
                const activePayload =
                  webhookTab === 'inbound'
                    ? preview.inbound_pos_sync.sample_payload
                    : preview.outbound_hitl_webhook.sample_payload;
                return (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-[#FAF8F1] px-3.5 py-2 text-[11.5px]">
                      {webhookTab === 'inbound' ? (
                        <div className="flex flex-wrap items-center gap-2 font-mono text-slate-700">
                          <span className="rounded bg-[#7C5649] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            {preview.inbound_pos_sync.method}
                          </span>
                          <span>{preview.inbound_pos_sync.endpoint}</span>
                          <span className="text-slate-400">·</span>
                          <span className="text-slate-500">{preview.inbound_pos_sync.auth_header}</span>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 text-slate-700">
                          <span className="rounded bg-emerald-700 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
                            {preview.outbound_hitl_webhook.event}
                          </span>
                          <span>{preview.outbound_hitl_webhook.transport}</span>
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopyPayload(activePayload)}
                        className="inline-flex h-7 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-[11px] font-medium text-slate-700 transition hover:border-[#7C5649] hover:text-[#7C5649]"
                      >
                        {copiedPayload ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                        <span>{copiedPayload ? 'Disalin' : 'Salin JSON'}</span>
                      </button>
                    </div>

                    <pre className="max-h-72 overflow-auto rounded-xl border border-slate-200 bg-[#1F1A17] p-4 font-mono text-[11px] leading-relaxed text-[#F5EFE6]">
                      {JSON.stringify(activePayload, null, 2)}
                    </pre>

                    {webhookTab === 'inbound' && (
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={syncPosMutation.isPending}
                          onClick={() =>
                            syncPosMutation.mutate({
                              ...preview.inbound_pos_sync.sample_payload,
                              dry_run: true,
                              orders: preview.inbound_pos_sync.sample_payload.orders.map((o) => ({
                                ...o,
                                ordered_at: new Date().toISOString(),
                              })),
                            })
                          }
                          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#DFD3C8] bg-[#F2ECE7] px-3.5 text-xs font-medium text-[#7C5649] transition hover:bg-[#7C5649] hover:text-white disabled:opacity-50"
                        >
                          {syncPosMutation.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Check className="h-3.5 w-3.5" />
                          )}
                          <span>Validasi Payload</span>
                        </button>
                        <button
                          type="button"
                          disabled={syncPosMutation.isPending}
                          onClick={() =>
                            syncPosMutation.mutate({
                              ...preview.inbound_pos_sync.sample_payload,
                              dry_run: false,
                              orders: preview.inbound_pos_sync.sample_payload.orders.map((o) => ({
                                ...o,
                                receipt_id: `POS-SYNC-${Date.now().toString(36).toUpperCase()}`,
                                ordered_at: new Date().toISOString(),
                              })),
                            })
                          }
                          className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-[#7C5649] px-3.5 text-xs font-medium text-white transition hover:bg-[#634237] disabled:opacity-50"
                        >
                          {syncPosMutation.isPending ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" />
                          )}
                          <span>Uji Kirim Transaksi</span>
                        </button>
                      </div>
                    )}

                    {syncStatus && webhookTab === 'inbound' && (
                      <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
                        {syncStatus}
                      </p>
                    )}
                  </div>
                );
              })()
            ) : (
              <p className="rounded-xl border border-dashed border-slate-200 bg-[#FAF8F1] p-4 text-xs text-slate-500">
                Pratinjau integrasi belum tersedia saat ini.
              </p>
            )}
          </div>
        </div>
        </Reveal>
      )}
    </div>
  );
}
