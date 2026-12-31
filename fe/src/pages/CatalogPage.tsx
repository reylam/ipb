import { Fragment, useEffect, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { ArrowUpRight, Check, ChevronDown, Copy, Download, Loader2, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import {
  Card,
  ChoiceChips,
  PHOTOS,
  PageHeader,
  PillTabs,
  ProgressBar,
  menuPhoto,
  storeInitials,
  usePageTitle,
} from '@/components/ds';
import { Skeleton } from '@/components/ui/Skeleton';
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
import { downloadIngredientXlsxTemplate, parseIngredientsSpreadsheetFile } from '@/lib/ingredientSheet';
import { cn } from '@/lib/utils';
import {
  api,
  ApiError,
  type CatalogIngredientDto,
  type ParsedIngredientImportDto,
  type PosCsvPreset,
  type WasteReasonCode,
} from '@/services/api';

const POS_CSV_PRESET_OPTIONS: { value: PosCsvPreset; label: string }[] = [
  { value: 'AUTO', label: 'Deteksi otomatis' },
  { value: 'MOKA', label: 'Moka POS' },
  { value: 'MAJOO', label: 'Majoo' },
  { value: 'QASIR', label: 'Qasir' },
  { value: 'OLSERA', label: 'Olsera' },
  { value: 'NALARIS', label: 'Standar Nalaris' },
];

const POS_CSV_PRESET_LABELS: Record<Exclude<PosCsvPreset, 'AUTO'>, string> = {
  NALARIS: 'Standar Nalaris',
  MOKA: 'Moka POS',
  MAJOO: 'Majoo',
  QASIR: 'Qasir',
  OLSERA: 'Olsera',
};

const WASTE_REASON_ID: Record<WasteReasonCode, string> = {
  OVER_ORDERING: 'Pemesanan berlebih',
  LOW_TRAFFIC: 'Trafik rendah',
  STORAGE_ISSUE: 'Penyimpanan',
  SUPPLIER_DEFECT: 'Kualitas pemasok',
  OVER_PREP: 'Produksi berlebih',
};

const WASTE_REASON_OPTIONS: { value: WasteReasonCode; label: string }[] = (
  Object.keys(WASTE_REASON_ID) as WasteReasonCode[]
).map((value) => ({ value, label: WASTE_REASON_ID[value] }));

const UNIT_OPTIONS: { value: ParsedIngredientImportDto['unit']; label: string }[] = [
  { value: 'g', label: 'Gram (g)' },
  { value: 'ml', label: 'Mililiter (ml)' },
  { value: 'pcs', label: 'Buah (pcs)' },
  { value: 'lbr', label: 'Lembar (lbr)' },
];

const CATEGORY_LABEL_ID: Record<MenuCategory, string> = {
  MAIN_DRINK: 'Minuman',
  FOOD_SNACK: 'Makanan',
  DESSERT: 'Dessert',
  ADD_ON: 'Tambahan',
};

const BUSINESS_TYPE_ID: Record<BusinessType, string> = {
  COFFEE_SHOP: 'Kedai kopi',
  BAKERY_PASTRY: 'Bakery & pastry',
  FAST_CASUAL: 'Makanan cepat saji',
  BEVERAGE_BAR: 'Kedai minuman',
  CUSTOM: 'Usaha F&B lain',
};

type MenuGroup = 'all' | 'food' | 'drink' | 'other';
const MENU_GROUPS: { key: MenuGroup; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'food', label: 'Makanan' },
  { key: 'drink', label: 'Minuman' },
  { key: 'other', label: 'Lainnya' },
];

const WEBHOOK_STORAGE_KEY = 'nalaris_webhook_url';
const INGREDIENT_PREVIEW_ROWS = 10;

type TabKey = 'ingredients' | 'menus' | 'profile';
type CatalogIngredient = CatalogIngredientDto;

function earliestExpiry(ing: CatalogIngredient): string | null {
  const active = ing.batches.filter((b) => b.remaining_qty > 0);
  return active.reduce<string | null>((min, b) => (min === null || b.expires_at < min ? b.expires_at : min), null);
}

function formatShortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

const SOON_EXPIRY_MS = 2 * 86_400_000;

/**
 * Status risiko stok per bahan. Flag is_critical hanya menandai bahan prioritas yang dilindungi agen,
 * bukan kondisi darurat, jadi tidak dipakai di sini.
 */
function ingredientStatus(ing: CatalogIngredient): { label: string; cls: string; action: boolean } {
  if (ing.batches.length === 0 || ing.usable_qty <= 0) return { label: 'Cek stok', cls: 'bg-n-soft text-n-royal', action: true };
  const now = Date.now();
  const blocked = ing.batches.some(
    (b) => b.remaining_qty > 0 && (b.status === 'EXPIRED_BLOCKED' || new Date(b.expires_at).getTime() <= now)
  );
  if (blocked) return { label: 'Cek batch', cls: 'bg-n-soft text-n-royal', action: true };
  const soon = ing.batches.some((b) => {
    const t = new Date(b.expires_at).getTime();
    return b.status === 'AVAILABLE' && b.remaining_qty > 0 && t > now && t - now <= SOON_EXPIRY_MS;
  });
  if (soon) return { label: 'Segera pakai', cls: 'bg-n-warn-bg text-n-warn', action: false };
  return { label: 'Aman', cls: 'bg-n-success-bg text-n-success', action: false };
}

function Field({
  label,
  htmlFor,
  children,
  className,
  big = false,
}: {
  label: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
  big?: boolean;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className={big ? 'block text-[17px] font-medium text-n-muted' : 'n-label block'}>
        {label}
      </label>
      <div className={big ? 'mt-3' : 'mt-2'}>{children}</div>
    </div>
  );
}

export default function CatalogPage() {
  const { store, setStore } = useAuth();
  const queryClient = useQueryClient();
  const { pushToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get('tab');
  const tab: TabKey = tabParam === 'menus' || tabParam === 'profile' ? tabParam : 'ingredients';
  const setTab = (next: TabKey) => {
    setSearchParams(next === 'ingredients' ? {} : { tab: next }, { replace: true });
    setSearchTerm('');
  };
  const [ingView, setIngView] = useState<'list' | 'add'>('list');
  usePageTitle(ingView === 'add' ? 'Tambah bahan' : 'Katalog & Stok');

  // Add ingredient state
  const [ingName, setIngName] = useState('');
  const [ingUnit, setIngUnit] = useState<'ml' | 'g' | 'pcs' | 'lbr'>('g');
  const [ingCost, setIngCost] = useState('');
  const [ingShelf, setIngShelf] = useState('7');
  const [ingInitStock, setIngInitStock] = useState('');

  // Quick inline price edit
  const [editingIngId, setEditingIngId] = useState<string | null>(null);
  const [editingIngCost, setEditingIngCost] = useState('');
  const [showAllIngredients, setShowAllIngredients] = useState(false);
  const [expandedIngIds, setExpandedIngIds] = useState<Record<string, boolean>>({});
  const toggleIngExpand = (id: string) =>
    setExpandedIngIds((prev) => ({ ...prev, [id]: !prev[id] }));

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
  const [draftRecipes, setDraftRecipes] = useState<{ ingredient_code: string; qty_per_serving: number }[]>([]);

  // Store profile state
  const [storeName, setStoreName] = useState(store?.name ?? '');
  const [storeType, setStoreType] = useState<BusinessType>(store?.business_type ?? 'COFFEE_SHOP');
  const [storeCity, setStoreCity] = useState(store?.city ?? '');
  const [webhookUrl, setWebhookUrl] = useState(() => {
    try {
      return localStorage.getItem(WEBHOOK_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  });
  const [copied, setCopied] = useState(false);
  const [menuGroup, setMenuGroup] = useState<MenuGroup>('all');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const profilePhoto = storeType === 'BAKERY_PASTRY' ? PHOTOS.croissant : (menuPhoto('es kopi') ?? PHOTOS.latte);

  const catalogQuery = useQuery({
    queryKey: ['catalog', store?.id],
    queryFn: api.getCatalog,
    staleTime: 60_000,
  });

  const wasteSummary = catalogQuery.data?.waste_summary;
  const logWasteMutation = useMutation({
    mutationFn: (p: { batchId: string; reason: WasteReasonCode }) => api.logBatchWaste(p.batchId, { reason: p.reason }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['catalog'] });
      pushToast({ variant: 'success', title: 'Waste cause updated', description: 'Root-cause breakdown recalculated.' });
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
      setIngView('list');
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
    mutationFn: ({ id, cost }: { id: string; cost: number }) => api.updateIngredient(id, { current_unit_cost_rp: cost }),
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
  const storefrontPath = store ? `/toko/${store.slug}` : '';
  const storefrontUrl = store ? `${window.location.origin}${storefrontPath}` : '';

  useEffect(() => {
    if (!storefrontUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    QRCode.toDataURL(storefrontUrl, { width: 240, margin: 1, color: { dark: '#102653', light: '#FFFFFF' } })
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
  const [csvFile, setCsvFile] = useState<File | null>(null);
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
  const [lastSavedImport, setLastSavedImport] = useState<{ rows: ParsedIngredientImportDto[]; total: number } | null>(null);
  const [searchTerm, setSearchTerm] = useState('');

  const fetchSheetMutation = useMutation({
    mutationFn: api.fetchIngredientSheet,
    onSuccess: (res) => {
      setImportPreviewRows(res.items);
      setImportSourceLabel(`Google Sheets · ${res.items.length} baris`);
      pushToast({
        variant: 'success',
        title: `${res.items.length} bahan dibaca dari Google Sheets`,
        description: 'Periksa atau ubah data di pratinjau sebelum menyimpan.',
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
    onSuccess: async (res, rows) => {
      setLastSavedImport({ rows, total: res.total_processed });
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
      setImportSourceLabel(`${file.name} · ${rows.length} baris`);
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

  const updatePreviewRow = (idx: number, patch: Partial<ParsedIngredientImportDto>) => {
    setImportPreviewRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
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
      setCsvDetail({ preset: res.detected_preset, mapped, unmatched: res.unmatched_menus });
      setCsvSummary(msg);
      setCsvFile(null);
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

  const handleCsvFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    setCsvFile(file);
    setCsvSummary(null);
    setCsvDetail(null);
  };

  const submitCsv = async () => {
    if (!csvFile) return;
    const text = await csvFile.text();
    importCsvMutation.mutate({ csvText: text, preset: csvPreset });
  };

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
        pushToast({ variant: 'success', title: 'Payload POS valid', description: msg });
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ['overview'] });
      await queryClient.invalidateQueries({ queryKey: ['catalog'] });
      await queryClient.invalidateQueries({ queryKey: ['operations-live'] });
      const msg = `${res.imported_orders ?? 0} struk (${res.imported_items ?? 0} item) tersinkronisasi dari ${res.source_pos}${res.skipped_receipts ? `, ${res.skipped_receipts} duplikat dilewati` : ''}.`;
      setSyncStatus(msg);
      pushToast({ variant: 'success', title: 'Sinkronisasi POS berhasil', description: msg });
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
      window.setTimeout(() => setCopiedPayload(false), 1800);
      pushToast({ variant: 'success', title: 'JSON disalin', description: 'Payload siap ditempel ke alat integrasi POS atau webhook.' });
    } catch {
      pushToast({ variant: 'error', title: 'Gagal menyalin', description: 'Salin teks JSON secara manual.' });
    }
  };

  const ingredients = catalogQuery.data?.ingredients ?? [];
  const menus = catalogQuery.data?.menus ?? [];

  const downloadSampleCsv = () => {
    const sampleMenus = menus.slice(0, 3);
    const now = new Date();
    const nowIso = now.toISOString();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    const suffix = Date.now().toString().slice(-4);
    const items = sampleMenus.length > 0 ? sampleMenus : [{ code: 'M01', name: 'Menu Contoh' }];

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

  const q = searchTerm.trim().toLowerCase();
  const filteredIngredients = q
    ? ingredients.filter((i) => i.name.toLowerCase().includes(q) || i.code.toLowerCase().includes(q))
    : ingredients;
  const filteredMenus = q
    ? menus.filter((m) => m.name.toLowerCase().includes(q) || m.code.toLowerCase().includes(q))
    : menus;
  const totalBatches = ingredients.reduce((sum, i) => sum + i.batches.length, 0);
  const avgMenuMarginPct =
    menus.length > 0 ? Math.round((menus.reduce((sum, m) => sum + m.cm_pct, 0) / menus.length) * 10) / 10 : 0;
  const ingredientByCode = new Map(ingredients.map((i) => [i.code, i]));

  const scrollToId = (id: string) => {
    window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30);
  };

  const tabs = (
    <PillTabs
      items={[
        { key: 'ingredients', label: 'Bahan baku & batch', active: tab === 'ingredients', onClick: () => setTab('ingredients') },
        { key: 'menus', label: 'Menu & resep', active: tab === 'menus', onClick: () => setTab('menus') },
        { key: 'rnd', label: 'R&D menu', active: false, to: '/rnd' },
        { key: 'profile', label: 'Profil toko', active: tab === 'profile', onClick: () => setTab('profile') },
      ]}
    />
  );

  const storeLink = store ? (
    <a href={storefrontPath} target="_blank" rel="noreferrer" className="n-btn-soft px-8">
      Lihat toko
      <ArrowUpRight className="h-4 w-4" />
    </a>
  ) : null;

  const headerActions =
    tab === 'ingredients' ? (
      ingView === 'add' || lastSavedImport ? (
        storeLink
      ) : (
        <>
          <button type="button" onClick={() => scrollToId('impor-bahan')} className="n-btn-soft px-[30px]">
            Impor bahan
          </button>
          <button type="button" onClick={() => setIngView('add')} className="n-btn-primary px-6">
            <Plus className="h-4 w-4" />
            Tambah bahan
          </button>
        </>
      )
    ) : tab === 'menus' ? (
      <button
        type="button"
        onClick={() => {
          scrollToId('tambah-menu');
          window.setTimeout(() => document.getElementById('menu-name')?.focus(), 400);
        }}
        className="n-btn-primary px-9"
      >
        <Plus className="h-4 w-4" />
        Tambah menu
      </button>
    ) : (
      storeLink
    );

  const head = (
    <div className="space-y-4 pb-1">
      <PageHeader title="Katalog & Stok" storeName={store?.name} actions={headerActions} />
      {tabs}
    </div>
  );

  const searchBox = (placeholder: string, id: string) => (
    <div className="relative w-full">
      <Search className="pointer-events-none absolute left-5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-n-faint" />
      <label htmlFor={id} className="sr-only">
        {placeholder}
      </label>
      <input
        id={id}
        type="search"
        value={searchTerm}
        onChange={(e) => setSearchTerm(e.target.value)}
        placeholder={placeholder}
        className="h-[43px] w-full rounded-full bg-white pl-11 pr-4 text-[15px] font-medium text-n-navy outline-none ring-n-royal/30 placeholder:text-n-muted focus:ring-2"
      />
    </div>
  );

  /* ---------- D15a: Tambah bahan ---------- */
  if (tab === 'ingredients' && ingView === 'add') {
    return (
      <div className="space-y-5">
        {head}
        <Card title="Ingredient">
          <form onSubmit={handleAddIng} className="mt-5 space-y-[18px]">
            <Field label="Nama bahan" htmlFor="ing-name">
              <input
                id="ing-name"
                name="ingName"
                type="text"
                required
                autoFocus
                value={ingName}
                onChange={(e) => setIngName(e.target.value)}
                placeholder="Oat Milk"
                className="n-input"
              />
            </Field>
            <Field label="Unit" htmlFor="ing-unit">
              <select
                id="ing-unit"
                name="ingUnit"
                value={ingUnit}
                onChange={(e) => setIngUnit(e.target.value as typeof ingUnit)}
                className="n-input"
              >
                {UNIT_OPTIONS.map((u) => (
                  <option key={u.value} value={u.value}>
                    {u.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Biaya satuan (Rp)" htmlFor="ing-cost">
              <input
                id="ing-cost"
                name="ingCost"
                type="number"
                min="1"
                required
                value={ingCost}
                onChange={(e) => setIngCost(e.target.value)}
                placeholder="32"
                className="n-input tabular-nums"
              />
            </Field>
            <Field label="Shelf Life (d)" htmlFor="ing-shelf">
              <input
                id="ing-shelf"
                name="ingShelf"
                type="number"
                min="1"
                value={ingShelf}
                onChange={(e) => setIngShelf(e.target.value)}
                placeholder="7"
                className="n-input tabular-nums"
              />
            </Field>
            <Field label={`Stok awal (${ingUnit}, opsional)`} htmlFor="ing-init-stock">
              <input
                id="ing-init-stock"
                name="ingInitStock"
                type="number"
                min="0"
                value={ingInitStock}
                onChange={(e) => setIngInitStock(e.target.value)}
                placeholder="2000"
                className="n-input tabular-nums"
              />
            </Field>
            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
              <button type="submit" disabled={addIngMutation.isPending} className="n-btn-primary">
                {addIngMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Simpan bahan
              </button>
              <button type="button" onClick={() => setIngView('list')} className="n-btn-soft">
                Batal
              </button>
            </div>
          </form>
        </Card>
      </div>
    );
  }

  /* ---------- D15s: hasil impor tersimpan ---------- */
  if (tab === 'ingredients' && lastSavedImport && importPreviewRows.length === 0) {
    return (
      <div className="space-y-5">
        {head}
        <Card title="Pratinjau impor">
          <p className="mt-5 text-[14px] font-bold text-n-success">
            {lastSavedImport.total} bahan disimpan
          </p>
          <ul className="mt-4 space-y-2 text-[14px] font-medium text-n-muted">
            {lastSavedImport.rows.slice(0, 8).map((r, i) => (
              <li key={`${r.name}-${i}`} className="tabular-nums">
                {r.name}
                <span className="mx-3">·</span>
                {formatQty(r.initial_stock_qty, r.unit)}
                <span className="mx-3">·</span>
                {formatRp(r.current_unit_cost_rp)}/{r.unit}
              </li>
            ))}
            {lastSavedImport.rows.length > 8 && <li>+{lastSavedImport.rows.length - 8} lainnya</li>}
          </ul>
          <button type="button" onClick={() => setLastSavedImport(null)} className="n-btn-primary mt-5 w-full">
            Katalog &amp; Stok
          </button>
        </Card>
      </div>
    );
  }

  if (catalogQuery.isLoading) {
    return (
      <div className="space-y-5">
        {head}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,674fr)_minmax(0,410fr)]">
          <Skeleton className="h-[540px] rounded-card" />
          <div className="space-y-5">
            <Skeleton className="h-[192px] rounded-card" />
            <Skeleton className="h-[300px] rounded-card" />
          </div>
        </div>
      </div>
    );
  }

  if (catalogQuery.isError) {
    return (
      <div className="space-y-5">
        {head}
        <Card title="Gagal memuat katalog">
          <p className="mt-3 text-[14px] font-bold text-n-danger">
            {catalogQuery.error instanceof ApiError ? catalogQuery.error.message : 'Koneksi ke toko terputus.'}
          </p>
          <button type="button" onClick={() => void catalogQuery.refetch()} className="n-btn-primary mt-5 w-full">
            Coba lagi
          </button>
        </Card>
      </div>
    );
  }

  /* ---------- D16: Menu & resep ---------- */
  if (tab === 'menus') {
    const groupOf = (c: MenuCategory): MenuGroup =>
      c === 'MAIN_DRINK' ? 'drink' : c === 'ADD_ON' ? 'other' : 'food';
    const shownMenus = filteredMenus.filter((m) => menuGroup === 'all' || groupOf(m.category) === menuGroup);
    return (
      <div className="space-y-5">
        {head}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <ChoiceChips
            items={MENU_GROUPS.map((g) => ({
              key: g.key,
              label: g.label,
              active: menuGroup === g.key,
              onClick: () => setMenuGroup(g.key),
            }))}
          />
          <div className="sm:w-[344px]">{searchBox('Cari menu, kategori, atau SKU', 'menu-search')}</div>
        </div>

        {shownMenus.length === 0 ? (
          <Card title={menus.length === 0 ? 'Belum ada menu' : 'Menu tidak ditemukan'}>
            <p className="mt-3 n-card-sub">
              {menus.length === 0 ? 'Tambahkan menu pertama beserta resepnya di bawah.' : 'Coba kata kunci atau kategori lain.'}
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {shownMenus.map((m) => {
              const photo = menuPhoto(m.name);
              const recipeNames = m.recipes
                .map((r) => ingredientByCode.get(r.ingredient_code)?.name)
                .filter((n): n is string => Boolean(n));
              const open = openMenuId === m.id;
              return (
                <article key={m.id} className="flex flex-col overflow-hidden rounded-card border border-n-line bg-white">
                  <div className="h-[160px] overflow-hidden bg-n-soft">
                    {photo ? (
                      <img src={photo} alt={m.name} className="h-full w-full object-cover" loading="lazy" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-[40px] font-bold text-n-royal">
                        {storeInitials(m.name)}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col px-[22px] pb-5 pt-4">
                    <h3 className="text-[21px] font-bold leading-[27px] text-n-navy">{m.name}</h3>
                    <p className="mt-2 line-clamp-2 min-h-[40px] text-[15px] font-medium leading-5 text-n-muted">
                      {recipeNames.length > 0 ? `${recipeNames.join(', ')}.` : `${CATEGORY_LABEL_ID[m.category]} · resep belum diisi.`}
                    </p>
                    {open && (
                      <div className="mt-3 rounded-tile bg-n-cream px-4 py-3 text-[13px] font-medium text-n-muted">
                        <p className="tabular-nums">
                          HPP {formatRp(m.hpp_rp)} · margin{' '}
                          <span className={m.cm_pct < 15 ? 'font-bold text-n-danger' : 'font-bold text-n-success'}>
                            {formatPct(m.cm_pct)}
                          </span>
                        </p>
                        <button
                          type="button"
                          onClick={() => deleteMenuMutation.mutate(m.id)}
                          disabled={deleteMenuMutation.isPending}
                          className="mt-2 inline-flex items-center gap-1.5 font-bold text-n-danger hover:underline"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Hapus menu
                        </button>
                      </div>
                    )}
                    <div className="mt-auto flex items-center justify-between pt-5">
                      <span className="text-[19px] font-bold tabular-nums text-n-royal">{formatRp(m.base_price_rp)}</span>
                      <button
                        type="button"
                        onClick={() => setOpenMenuId(open ? null : m.id)}
                        aria-expanded={open}
                        aria-label={`Rincian ${m.name}`}
                        className="flex h-[34px] w-[34px] items-center justify-center rounded-full border-2 border-n-royal/70 text-n-royal transition-colors hover:bg-n-soft"
                      >
                        <ArrowUpRight className={cn('h-4 w-4 transition-transform', open && 'rotate-90')} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
          <Card title="Menu & resep" subtitle={`${menus.length} menu aktif`}>
            <div className="mt-5">
              {menus.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-4 py-[17px] text-[16px]">
                  <span className="min-w-0 truncate font-medium text-n-muted">{m.name}</span>
                  <span className="shrink-0 font-bold tabular-nums text-n-navy">{formatRp(m.base_price_rp)}</span>
                </div>
              ))}
            </div>
            <p className="mt-6 text-[17px] font-medium text-n-muted">Rata-rata margin kontribusi</p>
            <p className="mt-2 text-[40px] font-bold leading-[51px] tracking-[-0.02em] tabular-nums text-n-royal">
              {formatPct(avgMenuMarginPct)}
            </p>
          </Card>

          <Card title="Tambah menu baru" className="scroll-mt-6" >
            <form id="tambah-menu" onSubmit={handleAddMenu} className="mt-5 scroll-mt-24 space-y-5">
              <Field label="Nama menu" htmlFor="menu-name">
                <input
                  id="menu-name"
                  name="menuName"
                  type="text"
                  value={menuName}
                  onChange={(e) => setMenuName(e.target.value)}
                  placeholder="Latte Gula Aren"
                  className="n-input"
                />
              </Field>
              <div className="grid grid-cols-2 gap-3.5">
                <Field label="Kategori" htmlFor="menu-cat">
                  <select
                    id="menu-cat"
                    name="menuCategory"
                    value={menuCat}
                    onChange={(e) => setMenuCat(e.target.value as MenuCategory)}
                    className="n-input"
                  >
                    {(Object.keys(CATEGORY_META) as MenuCategory[]).map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABEL_ID[c]}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Harga jual" htmlFor="menu-price">
                  <input
                    id="menu-price"
                    name="menuPrice"
                    type="number"
                    min="500"
                    value={menuPrice}
                    onChange={(e) => setMenuPrice(e.target.value)}
                    placeholder="24000"
                    className="n-input tabular-nums"
                  />
                </Field>
              </div>
              <Field label="Kemasan / biaya lain (Rp)" htmlFor="menu-other-cost">
                <input
                  id="menu-other-cost"
                  name="menuOtherCost"
                  type="number"
                  min="0"
                  value={menuOtherCost}
                  onChange={(e) => setMenuOtherCost(e.target.value)}
                  placeholder="1500"
                  className="n-input tabular-nums"
                />
              </Field>

              {ingredients.length > 0 && (
                <div>
                  <p className="text-[19px] font-bold text-n-navy">Komposisi resep</p>
                  <div className="mt-3">
                    {draftRecipes.map((r) => {
                      const ing = ingredientByCode.get(r.ingredient_code);
                      return (
                        <div key={r.ingredient_code} className="flex items-center justify-between gap-3 py-3 text-[16px]">
                          <span className="truncate font-medium text-n-muted">{ing?.name ?? r.ingredient_code}</span>
                          <span className="flex shrink-0 items-center gap-2 font-bold tabular-nums text-n-navy">
                            {r.qty_per_serving.toLocaleString('id-ID')} {ing?.unit ?? ''}
                            <button
                              type="button"
                              onClick={() => setDraftRecipes((prev) => prev.filter((d) => d.ingredient_code !== r.ingredient_code))}
                              className="flex h-7 w-7 items-center justify-center rounded-full text-n-faint hover:bg-n-danger-bg hover:text-n-danger"
                              aria-label={`Hapus ${ing?.name ?? r.ingredient_code} dari resep`}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </span>
                        </div>
                      );
                    })}
                    <div className="mt-2 grid grid-cols-[1fr_96px] gap-2">
                      <select
                        aria-label="Bahan resep"
                        value={recipeIngCode}
                        onChange={(e) => setRecipeIngCode(e.target.value)}
                        className="n-input"
                      >
                        <option value="">Pilih bahan</option>
                        {ingredients.map((i) => (
                          <option key={i.code} value={i.code}>
                            {i.name} ({i.unit})
                          </option>
                        ))}
                      </select>
                      <input
                        aria-label="Takaran per porsi"
                        type="number"
                        min="0"
                        step="any"
                        value={recipeQty}
                        onChange={(e) => setRecipeQty(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addDraftRecipe();
                          }
                        }}
                        placeholder="Takaran"
                        className="n-input tabular-nums"
                      />
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={addDraftRecipe}
                  disabled={!recipeIngCode || !Number(recipeQty)}
                  className="n-btn-soft"
                >
                  Tambah bahan
                </button>
                <button type="submit" disabled={addMenuMutation.isPending} className="n-btn-primary">
                  {addMenuMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Simpan menu
                </button>
              </div>
            </form>
          </Card>
        </div>
      </div>
    );
  }

  /* ---------- D17: Profil toko ---------- */
  if (tab === 'profile') {
    return (
      <div className="space-y-5">
        {head}
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,651fr)_minmax(0,379fr)] lg:gap-12">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              try {
                if (webhookUrl.trim()) localStorage.setItem(WEBHOOK_STORAGE_KEY, webhookUrl.trim());
                else localStorage.removeItem(WEBHOOK_STORAGE_KEY);
              } catch {
                // ignore storage errors
              }
              updateStoreMutation.mutate({
                name: storeName.trim(),
                business_type: storeType,
                city: storeCity.trim() || null,
              });
            }}
          >
            <div className="flex items-center gap-6 sm:gap-11">
              <div className="h-[120px] w-[120px] shrink-0 overflow-hidden rounded-full bg-n-soft sm:h-[193px] sm:w-[193px]">
                {profilePhoto ? (
                  <img src={profilePhoto} alt="" className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full items-center justify-center text-[48px] font-bold text-n-royal">
                    {storeInitials(storeName || store?.name || 'T')}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <label htmlFor="profile-store-name" className="sr-only">
                  Nama toko
                </label>
                <input
                  id="profile-store-name"
                  type="text"
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="w-full rounded-field bg-transparent text-[28px] font-bold tracking-[-0.02em] text-n-navy outline-none focus:bg-white focus:ring-2 focus:ring-n-royal/30 sm:text-[38px]"
                />
                <p className="mt-3 text-[15px] font-medium leading-6 text-n-muted sm:text-[17px]">
                  {BUSINESS_TYPE_ID[storeType]}
                  {storeCity.trim() ? ` di ${storeCity.trim()}` : ''}. {menus.length} menu aktif, {ingredients.length} bahan terpantau.
                </p>
              </div>
            </div>

            <div className="mt-10 space-y-5">
              <Field label="Lokasi" htmlFor="profile-store-city" big>
                <input
                  id="profile-store-city"
                  type="text"
                  value={storeCity}
                  onChange={(e) => setStoreCity(e.target.value)}
                  placeholder="Kota atau alamat toko"
                  className="n-input h-[62px] rounded-tile border-n-line bg-white px-6 text-[18px]"
                />
              </Field>
              <Field label="Jenis Toko" htmlFor="profile-store-type" big>
                <select
                  id="profile-store-type"
                  value={storeType}
                  onChange={(e) => setStoreType(e.target.value as BusinessType)}
                  className="n-input h-[62px] rounded-tile border-n-line bg-white px-6 text-[18px]"
                >
                  {(Object.keys(BUSINESS_TYPE_META) as BusinessType[]).map((k) => (
                    <option key={k} value={k}>
                      {BUSINESS_TYPE_ID[k]}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Webhook URL" htmlFor="profile-webhook" big>
                <input
                  id="profile-webhook"
                  type="url"
                  value={webhookUrl}
                  onChange={(e) => setWebhookUrl(e.target.value)}
                  placeholder="https://..."
                  className="n-input h-[62px] rounded-tile border-n-line bg-white px-6 text-[18px]"
                />
              </Field>
            </div>
            <button type="submit" disabled={updateStoreMutation.isPending} className="n-btn-primary mt-9 h-12 px-10 text-[15px]">
              {updateStoreMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Simpan perubahan
            </button>
          </form>

          {store && (
            <section>
              <h2 className="text-[27px] font-bold text-n-navy">QR toko</h2>
              <div className="mt-5 rounded-card bg-n-dark p-6">
                <div className="flex aspect-square items-center justify-center rounded-tile bg-white p-6">
                  {qrDataUrl ? (
                    <img src={qrDataUrl} alt={`QR halaman toko ${store.name}`} className="h-full w-full object-contain" />
                  ) : (
                    <Skeleton className="h-full w-full rounded-field" />
                  )}
                </div>
              </div>
              <div className="mt-7 grid grid-cols-2 gap-5">
                <a href={storefrontPath} target="_blank" rel="noreferrer" className="n-btn-primary h-12 text-[15px]">
                  <ArrowUpRight className="h-4 w-4" />
                  Buka toko
                </a>
                {qrDataUrl ? (
                  <a href={qrDataUrl} download={`qr-toko-${store.slug}.png`} className="n-btn-primary h-12 text-[15px]">
                    <Download className="h-4 w-4" />
                    Unduh QR
                  </a>
                ) : (
                  <span className="n-btn-primary h-12 opacity-55">Unduh QR</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => void copyLink()}
                className="mt-6 text-left text-[18px] font-medium text-n-muted hover:text-n-royal"
                title="Salin tautan toko"
              >
                {storefrontPath}
                <span className="ml-3 text-[13px] font-bold text-n-royal">{copied ? 'Tersalin' : 'Salin tautan'}</span>
              </button>
              <a href={storefrontPath} target="_blank" rel="noreferrer" className="n-btn-soft mt-5 h-12 px-10 text-[15px]">
                Lihat halaman toko
              </a>
            </section>
          )}
        </div>

        <Card title="Impor transaksi POS" className="p-7">
          <p className="mt-5 text-[17px] font-medium leading-6 text-n-muted">
            Unggah file CSV dari kasir untuk memperbarui riwayat pesanan, matriks menu, dan proyeksi stok.
          </p>
          <p className="mt-6 n-label">Format kasir</p>
          <ChoiceChips
            className="mt-3"
            items={POS_CSV_PRESET_OPTIONS.map((opt) => ({
              key: opt.value,
              label: opt.label,
              active: csvPreset === opt.value,
              onClick: () => setCsvPreset(opt.value),
            }))}
          />
          <div className="mt-7 flex flex-wrap gap-4">
            <label className="n-btn-soft h-12 cursor-pointer px-10 text-[15px]">
              <span className="max-w-[220px] truncate">{csvFile ? csvFile.name : 'Pilih file CSV'}</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={handleCsvFile}
                disabled={importCsvMutation.isPending}
                className="sr-only"
              />
            </label>
            <button
              type="button"
              onClick={() => void submitCsv()}
              disabled={!csvFile || importCsvMutation.isPending}
              className="n-btn-primary h-12 px-10 text-[15px]"
            >
              {importCsvMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Impor transaksi
            </button>
          </div>
          {csvSummary && (
            <div className="mt-5 space-y-1.5 rounded-tile bg-n-success-bg px-4 py-3 text-[13px] text-n-success">
              <p className="text-[14px] font-bold">{csvSummary}</p>
              {csvDetail && (
                <p>
                  Format terdeteksi: <span className="font-bold">{POS_CSV_PRESET_LABELS[csvDetail.preset]}</span>
                  {csvDetail.mapped.length > 0 ? ` · Kolom dipetakan: ${csvDetail.mapped.join(', ')}` : ''}
                </p>
              )}
              {csvDetail && csvDetail.unmatched.length > 0 && (
                <p className="text-n-warn">Menu belum dikenali di katalog: {csvDetail.unmatched.join(', ')}</p>
              )}
            </div>
          )}
          <p className="mt-5 text-[13px] font-medium text-n-muted">
            Format aktif:{' '}
            {csvPreset === 'AUTO' ? 'deteksi otomatis (Moka, Majoo, Qasir, Olsera, Standar)' : POS_CSV_PRESET_LABELS[csvPreset]}.{' '}
            <button type="button" onClick={downloadSampleCsv} className="font-bold text-n-royal hover:underline">
              Unduh contoh CSV
            </button>
          </p>
        </Card>

        <Card
          title="Integrasi POS & webhook"
          subtitle="Kontrak JSON untuk sinkronisasi transaksi kasir yang masuk dan notifikasi webhook saat pemilik menyetujui keputusan."
          className="p-7"
        >
          <ChoiceChips
            className="mt-6"
            items={[
              { key: 'inbound', label: 'Sinkronisasi POS masuk', active: webhookTab === 'inbound', onClick: () => setWebhookTab('inbound') },
              { key: 'outbound', label: 'Webhook persetujuan', active: webhookTab === 'outbound', onClick: () => setWebhookTab('outbound') },
            ]}
          />
          {posPreviewQuery.isLoading ? (
            <Skeleton className="mt-5 h-44 w-full rounded-tile" />
          ) : posPreviewQuery.data ? (
            (() => {
              const preview = posPreviewQuery.data;
              const activePayload =
                webhookTab === 'inbound'
                  ? preview.inbound_pos_sync.sample_payload
                  : preview.outbound_hitl_webhook.sample_payload;
              return (
                <div className="mt-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-tile bg-n-cream px-4 py-3 text-[13px]">
                    {webhookTab === 'inbound' ? (
                      <div className="flex min-w-0 flex-wrap items-center gap-2 font-mono text-n-navy">
                        <span className="rounded-full bg-n-royal px-2.5 py-0.5 text-[11px] font-bold text-white">
                          {preview.inbound_pos_sync.method}
                        </span>
                        <span className="break-all">{preview.inbound_pos_sync.endpoint}</span>
                        <span className="text-n-haze">·</span>
                        <span className="text-n-muted">{preview.inbound_pos_sync.auth_header}</span>
                      </div>
                    ) : (
                      <div className="flex min-w-0 flex-wrap items-center gap-2 text-n-navy">
                        <span className="rounded-full bg-n-success px-2.5 py-0.5 font-mono text-[11px] font-bold text-white">
                          {preview.outbound_hitl_webhook.event}
                        </span>
                        <span>{preview.outbound_hitl_webhook.transport}</span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleCopyPayload(activePayload)}
                      className="n-chip bg-white text-n-royal hover:bg-n-soft"
                    >
                      {copiedPayload ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copiedPayload ? 'Disalin' : 'Salin JSON'}
                    </button>
                  </div>

                  <pre className="max-h-72 overflow-auto rounded-tile bg-n-dark p-4 font-mono text-[12px] leading-relaxed text-n-cloud">
                    {JSON.stringify(activePayload, null, 2)}
                  </pre>

                  {webhookTab === 'inbound' && (
                    <div className="flex flex-wrap items-center gap-3">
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
                        className="n-btn-soft"
                      >
                        {syncPosMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                        Validasi payload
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
                        className="n-btn-primary"
                      >
                        {syncPosMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                        Uji kirim transaksi
                      </button>
                    </div>
                  )}

                  {syncStatus && webhookTab === 'inbound' && (
                    <p className="rounded-tile bg-n-success-bg px-4 py-3 text-[13px] font-bold text-n-success">{syncStatus}</p>
                  )}
                </div>
              );
            })()
          ) : (
            <p className="mt-5 rounded-tile bg-n-cream p-4 text-[13px] text-n-muted">Pratinjau integrasi belum tersedia saat ini.</p>
          )}
        </Card>
      </div>
    );
  }

  /* ---------- D15: Bahan baku & batch ---------- */
  const visibleIngredients = showAllIngredients || q ? filteredIngredients : filteredIngredients.slice(0, INGREDIENT_PREVIEW_ROWS);
  const priorityIngCount = ingredients.filter((i) => i.is_critical).length;
  const blockedItems = wasteSummary?.items ?? [];
  const wasteByBatchId = new Map(blockedItems.map((item) => [item.batch_id, item]));
  const nowMs = Date.now();

  return (
    <div className="space-y-5">
      {head}

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,674fr)_minmax(0,410fr)]">
        <Card
          title="Bahan baku"
          actions={
            <span className="pt-1 text-[14px] font-medium tabular-nums text-n-muted">
              {ingredients.length} bahan<span className="mx-2">/</span>
              {totalBatches} batch
            </span>
          }
        >
          {ingredients.length > INGREDIENT_PREVIEW_ROWS && <div className="mt-4">{searchBox('Cari bahan', 'ing-search')}</div>}
          {filteredIngredients.length === 0 ? (
            <p className="mt-4 n-card-sub">
              {ingredients.length === 0 ? 'Belum ada bahan. Tambahkan satu atau impor dari spreadsheet.' : 'Tidak ada bahan yang cocok.'}
            </p>
          ) : (
            <div className="-mx-1 mt-5 overflow-x-auto">
              <table className="w-full sm:min-w-[560px] border-separate border-spacing-0 text-left">
                <thead>
                  <tr className="text-[13px] font-medium text-n-muted">
                    <th className="rounded-l-field bg-n-cream py-3 pl-3 font-medium">Bahan</th>
                    <th className="hidden bg-n-cream py-3 font-medium sm:table-cell">Kedaluwarsa</th>
                    <th className="bg-n-cream py-3 font-medium">Stok tersedia</th>
                    <th className="rounded-r-field bg-n-cream py-3 pr-3 text-center font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleIngredients.map((ing, idx) => {
                    const status = ingredientStatus(ing);
                    const expiry = earliestExpiry(ing);
                    const isExpanded = Boolean(expandedIngIds[ing.id]);
                    const sortedBatches = [...ing.batches].sort(
                      (a, b) => new Date(a.expires_at).getTime() - new Date(b.expires_at).getTime()
                    );
                    const firstUsableBatchId =
                      sortedBatches.find(
                        (b) =>
                          b.status === 'AVAILABLE' &&
                          b.remaining_qty > 0 &&
                          new Date(b.expires_at).getTime() > nowMs
                      )?.id ?? null;
                    return (
                      <Fragment key={ing.id}>
                        <tr className="group">
                          <td className={cn('py-[13px] pl-3 pr-2 sm:pr-3', idx > 0 && 'border-t border-n-divider')}>
                            <button
                              type="button"
                              onClick={() => toggleIngExpand(ing.id)}
                              aria-expanded={isExpanded}
                              className="flex flex-wrap items-center gap-2 text-left transition-colors hover:text-n-royal focus:outline-none"
                            >
                              <span className="text-[15px] font-bold text-n-navy group-hover:text-n-royal">{ing.name}</span>
                              <span className="inline-flex items-center gap-1 rounded-full bg-n-soft px-2 py-0.5 text-[11px] font-bold tabular-nums text-n-royal">
                                {ing.batches.length} batch
                                <ChevronDown
                                  className={cn(
                                    'h-3 w-3 transition-transform ease-out',
                                    isExpanded && 'rotate-180'
                                  )}
                                  style={{ transitionDuration: '250ms' }}
                                />
                              </span>
                            </button>
                            {expiry && <span className="block text-[12px] font-medium tabular-nums text-n-muted sm:hidden">Kedaluwarsa {formatShortDate(expiry)}</span>}
                            {editingIngId === ing.id ? (
                              <span className="mt-1 inline-flex items-center gap-1">
                                <label htmlFor={`cost-${ing.id}`} className="sr-only">
                                  Harga {ing.name}
                                </label>
                                <input
                                  id={`cost-${ing.id}`}
                                  type="number"
                                  min="1"
                                  autoFocus
                                  value={editingIngCost}
                                  onChange={(e) => setEditingIngCost(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter')
                                      updateIngMutation.mutate({ id: ing.id, cost: Math.max(1, Math.round(Number(editingIngCost))) });
                                    if (e.key === 'Escape') setEditingIngId(null);
                                  }}
                                  className="h-7 w-20 rounded-full border border-n-royal bg-white px-2.5 text-right text-[12px] font-bold tabular-nums outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => updateIngMutation.mutate({ id: ing.id, cost: Math.max(1, Math.round(Number(editingIngCost))) })}
                                  className="flex h-7 w-7 items-center justify-center rounded-full bg-n-royal text-white"
                                  aria-label="Simpan harga"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingIngId(null)}
                                  className="flex h-7 w-7 items-center justify-center rounded-full bg-n-soft text-n-royal"
                                  aria-label="Batal ubah harga"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </span>
                            ) : (
                              <span className="mt-0.5 flex items-center gap-2 text-[12px] font-medium text-n-faint">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingIngId(ing.id);
                                    setEditingIngCost(String(ing.current_unit_cost_rp));
                                  }}
                                  className="tabular-nums hover:text-n-royal hover:underline"
                                  title="Ubah harga bahan"
                                >
                                  {formatRp(ing.current_unit_cost_rp)}/{ing.unit}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => deleteIngMutation.mutate(ing.id)}
                                  className="opacity-0 transition-opacity hover:text-n-danger focus:opacity-100 group-hover:opacity-100"
                                  aria-label={`Hapus ${ing.name}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </span>
                            )}
                          </td>
                          <td className={cn('hidden py-[13px] text-[15px] font-medium tabular-nums text-n-muted sm:table-cell', idx > 0 && 'border-t border-n-divider')}>
                            {expiry ? formatShortDate(expiry) : '·'}
                          </td>
                          <td
                            className={cn(
                              'py-[13px] text-[15px] font-medium tabular-nums',
                              ing.usable_qty <= 0 ? 'text-n-muted' : 'text-n-navy',
                              idx > 0 && 'border-t border-n-divider'
                            )}
                          >
                            {ing.batches.length > 0 ? formatQty(ing.usable_qty, ing.unit) : '·'}
                          </td>
                          <td className={cn('py-[13px] pr-1 text-center', idx > 0 && 'border-t border-n-divider')}>
                            {status.action ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setBatchIngId(ing.id);
                                  scrollToId('tambah-batch');
                                }}
                                className={cn('inline-flex h-[30px] items-center whitespace-nowrap sm:min-w-[96px] justify-center rounded-full px-4 text-[13px] font-bold', status.cls)}
                              >
                                {status.label}
                              </button>
                            ) : (
                              <span className={cn('inline-flex h-[30px] items-center whitespace-nowrap sm:min-w-[96px] justify-center rounded-full px-4 text-[13px] font-bold', status.cls)}>
                                {status.label}
                              </span>
                            )}
                          </td>
                        </tr>
                        <tr>
                          <td colSpan={4} className="p-0">
                            <div
                              className={cn(
                                'grid transition-all ease-out',
                                isExpanded ? 'grid-rows-[1fr] opacity-100' : 'pointer-events-none grid-rows-[0fr] opacity-0'
                              )}
                              style={{ transitionDuration: '250ms' }}
                              aria-hidden={!isExpanded}
                            >
                              <div className="overflow-hidden">
                                <div className="px-3 pb-4 pt-1">
                                  <div className="rounded-tile border border-n-line bg-n-cream p-4">
                                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="text-[13px] font-bold text-n-navy">
                                          Rincian batch {ing.name}
                                        </span>
                                        <span className="rounded-full border border-n-line bg-white px-2.5 py-0.5 text-[11px] font-semibold text-n-muted">
                                          Urutan FEFO
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        tabIndex={isExpanded ? 0 : -1}
                                        onClick={() => {
                                          setBatchIngId(ing.id);
                                          scrollToId('tambah-batch');
                                        }}
                                        className="inline-flex h-7 items-center rounded-full border border-n-line bg-white px-3 text-[12px] font-bold text-n-royal transition-colors hover:bg-n-soft"
                                      >
                                        + Tambah batch
                                      </button>
                                    </div>
                                    {sortedBatches.length === 0 ? (
                                      <p className="rounded-field border border-n-line bg-white px-4 py-3 text-[13px] font-medium text-n-muted">
                                        Belum ada batch tercatat untuk bahan ini.
                                      </p>
                                    ) : (
                                      <div className="space-y-2.5">
                                        {sortedBatches.map((b, bIdx) => {
                                          const expMs = new Date(b.expires_at).getTime();
                                          const rawDte = Math.round((expMs - nowMs) / 86_400_000);
                                          const isExpiredOrBlocked =
                                            b.status === 'EXPIRED_BLOCKED' || expMs <= nowMs;
                                          const isFefoFirst = !isExpiredOrBlocked && b.id === firstUsableBatchId;
                                          const dteText =
                                            rawDte < 0
                                              ? `Lewat ${Math.abs(rawDte)} hari`
                                              : rawDte === 0
                                                ? 'Hari ini'
                                                : `Sisa ${rawDte} hari`;
                                          const batchWaste = wasteByBatchId.get(b.id);
                                          let batchStatusLabel = 'Aman';
                                          let batchStatusCls = 'bg-n-success-bg text-n-success';
                                          if (isExpiredOrBlocked) {
                                            batchStatusLabel = 'Kedaluwarsa / Diblokir';
                                            batchStatusCls = 'bg-n-danger-bg text-n-danger';
                                          } else if (b.remaining_qty <= 0) {
                                            batchStatusLabel = 'Habis';
                                            batchStatusCls = 'border border-n-line bg-white text-n-muted';
                                          } else if (isFefoFirst) {
                                            batchStatusLabel = 'Dipakai lebih dulu (FEFO)';
                                            batchStatusCls = 'bg-n-soft text-n-royal';
                                          }
                                          return (
                                            <div
                                              key={b.id}
                                              className="flex flex-col gap-2.5 rounded-field border border-n-line bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                                            >
                                              <div className="min-w-0">
                                                <p className="text-[13px] font-bold text-n-navy">
                                                  Batch #{bIdx + 1} · {b.batch_code}
                                                </p>
                                                <p className="mt-0.5 text-[12px] font-medium tabular-nums text-n-muted">
                                                  Sisa {formatQty(b.remaining_qty, ing.unit)} · {formatShortDate(b.expires_at)} · {dteText}
                                                </p>
                                              </div>
                                              <div className="flex flex-wrap items-center gap-2">
                                                <span className={cn('inline-flex h-7 items-center whitespace-nowrap rounded-full px-3 text-[12px] font-bold', batchStatusCls)}>
                                                  {batchStatusLabel}
                                                </span>
                                                {isExpiredOrBlocked && (
                                                  <select
                                                    aria-label={`Catat penyebab waste ${b.batch_code}`}
                                                    tabIndex={isExpanded ? 0 : -1}
                                                    value={batchWaste?.reason ?? ''}
                                                    disabled={logWasteMutation.isPending}
                                                    onChange={(e) => {
                                                      const val = e.target.value as WasteReasonCode;
                                                      if (!val) return;
                                                      logWasteMutation.mutate({ batchId: b.id, reason: val });
                                                    }}
                                                    className="h-7 rounded-full border-0 bg-n-soft px-3 text-[12px] font-bold text-n-royal outline-none focus:ring-2 focus:ring-n-royal/30"
                                                  >
                                                    <option value="">Catat waste</option>
                                                    {WASTE_REASON_OPTIONS.map((opt) => (
                                                      <option key={opt.value} value={opt.value}>
                                                        {opt.label}
                                                      </option>
                                                    ))}
                                                  </select>
                                                )}
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          </td>
                        </tr>
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
              {!q && filteredIngredients.length > INGREDIENT_PREVIEW_ROWS && (
                <button type="button" onClick={() => setShowAllIngredients((v) => !v)} className="n-link mt-4 px-1">
                  {showAllIngredients ? 'Tampilkan lebih sedikit' : `Lihat semua ${filteredIngredients.length} bahan`}
                </button>
              )}
            </div>
          )}
        </Card>

        <div className="space-y-5">
          <section className="rounded-card bg-n-banner p-6 text-white">
            <p className="text-[16px] font-medium">Kerugian bahan terbuang</p>
            <p className="mt-2 text-[40px] font-bold leading-[52px] tracking-[-0.02em] tabular-nums">
              {formatRp(wasteSummary?.total_waste_rp ?? 0)}
            </p>
            <p className="mt-4 text-[15px] font-medium text-n-mint">
              {!wasteSummary || wasteSummary.expired_batch_count === 0
                ? 'Belum ada batch kedaluwarsa tercatat.'
                : `${wasteSummary.expired_batch_count} batch diblokir${wasteSummary.top_reason ? ` · terbanyak ${WASTE_REASON_ID[wasteSummary.top_reason].toLowerCase()}` : ''}`}
            </p>
          </section>

          <Card title="Penyebab bahan terbuang">
            {!wasteSummary || wasteSummary.by_reason.length === 0 ? (
              <p className="mt-4 n-card-sub">Penyebab muncul setelah ada batch kedaluwarsa yang dicatat.</p>
            ) : (
              <div className="mt-6 space-y-[18px]">
                {wasteSummary.by_reason.map((r) => (
                  <div key={r.reason}>
                    <div className="flex items-center justify-between text-[14px] font-medium text-n-navy">
                      <span>{WASTE_REASON_ID[r.reason]}</span>
                      <span className="font-bold tabular-nums">{Math.round(r.share_pct)}%</span>
                    </div>
                    <ProgressBar value={r.share_pct} className="mt-2" />
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <Card title="Impor bahan baku" subtitle="Unggah Excel, CSV, atau gunakan tautan Google Sheets." className="scroll-mt-6">
            <form
              id="impor-bahan"
              onSubmit={(e) => {
                e.preventDefault();
                if (!sheetUrl.trim()) return;
                fetchSheetMutation.mutate(sheetUrl.trim());
              }}
              className="mt-6 scroll-mt-24"
            >
              <Field label="Tautan Google Sheets" htmlFor="catalog-sheet-url">
                <input
                  id="catalog-sheet-url"
                  name="sheetUrl"
                  type="url"
                  value={sheetUrl}
                  onChange={(e) => setSheetUrl(e.target.value)}
                  placeholder="https://docs.google.com/spreadsheets/…"
                  className="n-input"
                />
              </Field>
              <div className="mt-8 grid grid-cols-2 gap-3">
                <label className="n-btn-soft cursor-pointer">
                  Pilih file
                  <input
                    id="catalog-xlsx-upload"
                    name="ingredientSpreadsheet"
                    type="file"
                    accept=".xlsx,.xls,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    onChange={(e) => void handleIngredientFile(e)}
                    className="sr-only"
                  />
                </label>
                <button type="submit" disabled={fetchSheetMutation.isPending || !sheetUrl.trim()} className="n-btn-primary">
                  {fetchSheetMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Ambil data
                </button>
              </div>
              <button
                type="button"
                onClick={() => downloadIngredientXlsxTemplate(store?.slug)}
                className="n-link mt-4"
              >
                Unduh template .xlsx
              </button>
            </form>
          </Card>

          {importPreviewRows.length > 0 && (
            <Card
              title="Pratinjau impor"
              subtitle={
                <>
                  Periksa atau ubah nilai sebelum disimpan ke katalog.
                  {importSourceLabel && <span className="mt-1 block text-[12px] text-n-faint">{importSourceLabel}</span>}
                </>
              }
            >
              <div className="mt-5 max-h-[560px] space-y-5 overflow-y-auto pr-1">
                {importPreviewRows.map((row, idx) => (
                  <fieldset key={idx} className={cn('space-y-3', idx > 0 && 'border-t border-n-divider pt-5')}>
                    <legend className="sr-only">Baris {idx + 1}</legend>
                    <div className="flex items-end gap-2">
                      <Field label="Bahan" htmlFor={`prev-name-${idx}`} className="min-w-0 flex-1">
                        <input
                          id={`prev-name-${idx}`}
                          type="text"
                          value={row.name}
                          onChange={(e) => updatePreviewRow(idx, { name: e.target.value })}
                          className="n-input"
                        />
                      </Field>
                      <button
                        type="button"
                        onClick={() => setImportPreviewRows((prev) => prev.filter((_, i) => i !== idx))}
                        className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-n-danger-bg text-n-danger"
                        aria-label={`Hapus baris ${row.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <Field label="Harga satuan (Rp) / unit" htmlFor={`prev-cost-${idx}`}>
                      <div className="grid grid-cols-[1fr_120px] gap-2">
                        <input
                          id={`prev-cost-${idx}`}
                          type="number"
                          min={1}
                          value={row.current_unit_cost_rp}
                          onChange={(e) => updatePreviewRow(idx, { current_unit_cost_rp: Math.max(1, Number(e.target.value) || 1) })}
                          className="n-input tabular-nums"
                        />
                        <select
                          aria-label="Unit"
                          value={row.unit}
                          onChange={(e) => updatePreviewRow(idx, { unit: e.target.value as ParsedIngredientImportDto['unit'] })}
                          className="n-input"
                        >
                          {UNIT_OPTIONS.map((u) => (
                            <option key={u.value} value={u.value}>
                              {u.value}
                            </option>
                          ))}
                        </select>
                      </div>
                    </Field>
                    <div className="grid grid-cols-2 gap-2">
                      <Field label="Shelf Life (d)" htmlFor={`prev-shelf-${idx}`}>
                        <input
                          id={`prev-shelf-${idx}`}
                          type="number"
                          min={1}
                          max={365}
                          value={row.default_shelf_life_days}
                          onChange={(e) => {
                            const days = Math.max(1, Number(e.target.value) || 1);
                            updatePreviewRow(idx, { default_shelf_life_days: days, initial_dte_days: days });
                          }}
                          className="n-input tabular-nums"
                        />
                      </Field>
                      <Field label={`Stok awal (${row.unit})`} htmlFor={`prev-stock-${idx}`}>
                        <input
                          id={`prev-stock-${idx}`}
                          type="number"
                          min={0}
                          value={row.initial_stock_qty}
                          onChange={(e) => updatePreviewRow(idx, { initial_stock_qty: Math.max(0, Number(e.target.value) || 0) })}
                          className="n-input tabular-nums"
                        />
                      </Field>
                    </div>
                  </fieldset>
                ))}
              </div>
              <div className="mt-5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={batchImportMutation.isPending}
                  onClick={() => batchImportMutation.mutate(importPreviewRows)}
                  className="n-btn-primary"
                >
                  {batchImportMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Simpan {importPreviewRows.length} bahan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setImportPreviewRows([]);
                    setImportSourceLabel(null);
                  }}
                  className="n-btn-soft"
                >
                  Batal
                </button>
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card title="Ringkasan persediaan">
            <div className="mt-5 space-y-[27px] text-[14px]">
              {[
                { label: 'Bahan terdaftar', value: ingredients.length },
                { label: 'Batch aktif', value: totalBatches },
                { label: 'Bahan prioritas', value: priorityIngCount },
              ].map((r) => (
                <div key={r.label} className="flex items-center justify-between">
                  <span className="font-medium text-n-muted">{r.label}</span>
                  <span className="font-bold tabular-nums text-n-navy">{r.value}</span>
                </div>
              ))}
            </div>
          </Card>

          {blockedItems.length > 0 && wasteSummary && (
            <Card title="Batch yang diblokir">
              <div className="mt-4">
                {blockedItems.map((item) => (
                  <div key={item.batch_id} className="border-t border-n-divider py-3.5 first:border-t-0 first:pt-1">
                    <div className="flex items-center justify-between gap-3">
                      <span className="min-w-0 truncate text-[16px] font-bold text-n-navy">{item.ingredient_name}</span>
                      <span className="shrink-0 text-[14px] font-bold tabular-nums text-n-navy">{formatRp(item.waste_value_rp)}</span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[14px] font-medium tabular-nums text-n-muted">
                        {item.batch_code} · {formatQty(item.qty, item.unit)}
                      </span>
                      <label htmlFor={`waste-${item.batch_id}`} className="sr-only">
                        Penyebab {item.batch_code}
                      </label>
                      <select
                        id={`waste-${item.batch_id}`}
                        value={item.reason}
                        disabled={logWasteMutation.isPending}
                        onChange={(e) => logWasteMutation.mutate({ batchId: item.batch_id, reason: e.target.value as WasteReasonCode })}
                        className="h-8 rounded-full border-0 bg-n-soft px-3 text-[12px] font-bold text-n-royal outline-none focus:ring-2 focus:ring-n-royal/30"
                      >
                        {WASTE_REASON_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-n-divider pt-4">
                <span className="text-[15px] font-bold text-n-navy">Total nilai batch</span>
                <span className="text-[21px] font-bold tabular-nums text-n-danger">{formatRp(wasteSummary.total_waste_rp)}</span>
              </div>
            </Card>
          )}

          {ingredients.length > 0 && (
            <Card title="Tambah batch baru" subtitle="Catat stok masuk beserta tanggal kedaluwarsa untuk FEFO." className="scroll-mt-6">
              <form id="tambah-batch" onSubmit={handleAddBatch} className="mt-5 scroll-mt-24 space-y-4">
                <Field label="Bahan" htmlFor="batch-ing">
                  <select
                    id="batch-ing"
                    name="batchIngredient"
                    value={batchIngId}
                    onChange={(e) => setBatchIngId(e.target.value)}
                    className="n-input"
                  >
                    <option value="">Pilih bahan</option>
                    {ingredients.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </select>
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field label="Jumlah" htmlFor="batch-qty">
                    <input
                      id="batch-qty"
                      name="batchQty"
                      type="number"
                      min="1"
                      value={batchQty}
                      onChange={(e) => setBatchQty(e.target.value)}
                      placeholder="2000"
                      className="n-input tabular-nums"
                    />
                  </Field>
                  <Field label="Tanggal kedaluwarsa" htmlFor="batch-expiry">
                    <input
                      id="batch-expiry"
                      name="batchExpiry"
                      type="date"
                      value={batchExpiry}
                      onChange={(e) => setBatchExpiry(e.target.value)}
                      className="n-input"
                    />
                  </Field>
                </div>
                <button type="submit" disabled={addBatchMutation.isPending} className="n-btn-primary w-full">
                  {addBatchMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Catat batch masuk
                </button>
              </form>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
