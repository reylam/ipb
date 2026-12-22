import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  PackagePlus,
  Plus,
  Store,
  Trash2,
  Utensils,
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
import { cn } from '@/lib/utils';
import { api, ApiError } from '@/services/api';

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
    staleTime: 10_000,
  });

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ['catalog'] });
    await queryClient.invalidateQueries({ queryKey: ['overview'] });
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

  const storefrontUrl = store ? `${window.location.origin}/toko/${store.slug}` : '';

  const copyLink = async () => {
    if (!storefrontUrl) return;
    await navigator.clipboard.writeText(storefrontUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const ingredients = catalogQuery.data?.ingredients ?? [];
  const menus = catalogQuery.data?.menus ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight text-[#043FA5]">
          Katalog &amp; Stok
        </h1>
        <p className="mt-0.5 text-xs font-medium text-slate-500">
          Kelola bahan baku, stok batch kedaluwarsa, resep menu (BOM), dan profil toko Anda.
        </p>
      </div>

      {/* Tabs */}
      <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1 text-xs font-semibold shadow-sm">
        {(
          [
            { key: 'ingredients', label: `Bahan & Stok (${ingredients.length})`, icon: PackagePlus },
            { key: 'menus', label: `Menu & Resep (${menus.length})`, icon: Utensils },
            { key: 'profile', label: 'Profil Usaha', icon: Store },
          ] as const
        ).map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 transition',
              tab === key
                ? 'bg-[#043FA5] text-white shadow-sm'
                : 'text-slate-600 hover:bg-slate-50 hover:text-[#043FA5]'
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {catalogQuery.isLoading ? (
        <Skeleton className="h-72 w-full rounded-2xl" />
      ) : tab === 'ingredients' ? (
        <Reveal key="ingredients">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left: Ingredient Table */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-8">
            <h2 className="text-sm font-bold text-[#043FA5]">Daftar Bahan Baku</h2>
            {ingredients.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-[#F4F7FC] p-6 text-center text-xs text-slate-500">
                Belum ada bahan baku. Tambahkan melalui formulir di samping.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full min-w-[540px] text-xs tabular-nums">
                  <thead className="border-b border-slate-200 text-[11px] text-slate-500">
                    <tr>
                      <th className="py-2.5 text-left font-semibold">Bahan</th>
                      <th className="py-2.5 text-right font-semibold">Harga / Satuan</th>
                      <th className="py-2.5 text-right font-semibold">Stok Layak</th>
                      <th className="py-2.5 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {ingredients.map((ing) => (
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
                                className="w-20 rounded-lg border border-[#043FA5] bg-[#F4F7FC] px-2 py-1 text-right text-xs font-bold"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  updateIngMutation.mutate({
                                    id: ing.id,
                                    cost: Math.max(1, Math.round(Number(editingIngCost))),
                                  })
                                }
                                className="rounded-lg bg-[#043FA5] p-1.5 text-white"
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
                              className="rounded-md px-2 py-1 font-bold text-[#043FA5] hover:bg-[#E9F1FD]"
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
          </section>

          {/* Right: Add Ingredient & Restock Batch Forms */}
          <div className="space-y-4 lg:col-span-4">
            <form
              onSubmit={handleAddIng}
              className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <h3 className="text-sm font-bold text-[#043FA5]">Tambah Bahan Baku</h3>
              <input
                type="text"
                value={ingName}
                onChange={(e) => setIngName(e.target.value)}
                placeholder="Nama bahan (mis. Susu Segar)"
                className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={ingUnit}
                  onChange={(e) => setIngUnit(e.target.value as typeof ingUnit)}
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs"
                >
                  <option value="g">Gram (g)</option>
                  <option value="ml">Mililiter (ml)</option>
                  <option value="pcs">Pcs</option>
                  <option value="lbr">Lembar (lbr)</option>
                </select>
                <input
                  type="number"
                  min="1"
                  value={ingCost}
                  onChange={(e) => setIngCost(e.target.value)}
                  placeholder="Rp / satuan"
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min="1"
                  value={ingShelf}
                  onChange={(e) => setIngShelf(e.target.value)}
                  placeholder="Umur simpan (hari)"
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs"
                />
                <input
                  type="number"
                  min="0"
                  value={ingInitStock}
                  onChange={(e) => setIngInitStock(e.target.value)}
                  placeholder="Stok awal (opsional)"
                  className="min-h-[40px] rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={addIngMutation.isPending}
                className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#043FA5] text-xs font-bold text-white hover:bg-[#033285] disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>Simpan Bahan</span>
              </button>
            </form>

            {ingredients.length > 0 && (
              <form
                onSubmit={handleAddBatch}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <h3 className="text-sm font-bold text-[#043FA5]">Restok Batch Baru</h3>
                <select
                  value={batchIngId}
                  onChange={(e) => setBatchIngId(e.target.value)}
                  className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs"
                >
                  <option value="">Pilih bahan baku...</option>
                  {ingredients.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.unit})
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="1"
                    value={batchQty}
                    onChange={(e) => setBatchQty(e.target.value)}
                    placeholder="Jumlah masuk"
                    className="min-h-[40px] rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs"
                  />
                  <input
                    type="date"
                    value={batchExpiry}
                    onChange={(e) => setBatchExpiry(e.target.value)}
                    className="min-h-[40px] rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={addBatchMutation.isPending}
                  className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#043FA5] bg-[#E9F1FD] text-xs font-bold text-[#043FA5] hover:bg-[#043FA5] hover:text-white disabled:opacity-50"
                >
                  <PackagePlus className="h-4 w-4" />
                  <span>Catat Stok Masuk</span>
                </button>
              </form>
            )}
          </div>
        </div>
        </Reveal>
      ) : tab === 'menus' ? (
        <Reveal key="menus">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-8">
            <h2 className="text-sm font-bold text-[#043FA5]">Daftar Menu &amp; Margin</h2>
            {menus.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-slate-200 bg-[#F4F7FC] p-6 text-center text-xs text-slate-500">
                Belum ada menu terdaftar. Tambahkan menu pertama Anda di samping.
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {menus.map((m) => (
                  <div
                    key={m.id}
                    className="rounded-xl border border-slate-200 bg-[#F4F7FC]/60 p-3.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <span
                          className={cn(
                            'inline-block rounded-md border px-1.5 py-0.5 text-[10px] font-semibold',
                            CATEGORY_META[m.category].badgeClass
                          )}
                        >
                          {CATEGORY_META[m.category].label}
                        </span>
                        <p className="mt-1 truncate text-sm font-bold text-slate-900">
                          {m.name}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteMenuMutation.mutate(m.id)}
                        className="rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        aria-label={`Hapus ${m.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-2.5 grid grid-cols-3 gap-2 rounded-lg bg-white p-2 text-[11px] tabular-nums">
                      <div>
                        <p className="text-slate-400">Harga</p>
                        <p className="font-bold text-slate-900">{formatRp(m.base_price_rp)}</p>
                      </div>
                      <div>
                        <p className="text-slate-400">HPP</p>
                        <p className="font-bold text-slate-700">{formatRp(m.hpp_rp)}</p>
                      </div>
                      <div>
                        <p className="text-slate-400">Margin</p>
                        <p className={cn('font-bold', m.cm_pct < 15 ? 'text-red-600' : 'text-green-700')}>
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
            className="h-fit space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-4"
          >
            <h3 className="text-sm font-bold text-[#043FA5]">Tambah Menu Baru</h3>
            <input
              type="text"
              value={menuName}
              onChange={(e) => setMenuName(e.target.value)}
              placeholder="Nama menu"
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs"
            />
            <select
              value={menuCat}
              onChange={(e) => setMenuCat(e.target.value as MenuCategory)}
              className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs"
            >
              <option value="MAIN_DRINK">Produk Utama</option>
              <option value="FOOD_SNACK">Camilan / Pendamping</option>
              <option value="DESSERT">Dessert / Penutup</option>
              <option value="ADD_ON">Add-on / Topping</option>
            </select>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min="500"
                value={menuPrice}
                onChange={(e) => setMenuPrice(e.target.value)}
                placeholder="Harga jual (Rp)"
                className="min-h-[40px] rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs"
              />
              <input
                type="number"
                min="0"
                value={menuOtherCost}
                onChange={(e) => setMenuOtherCost(e.target.value)}
                placeholder="Biaya lain/kemasan"
                className="min-h-[40px] rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-xs"
              />
            </div>

            {ingredients.length > 0 && (
              <div className="space-y-2 rounded-xl border border-slate-100 bg-[#F4F7FC] p-3">
                <p className="text-[11px] font-bold text-slate-700">Resep / BOM (Opsional)</p>
                <div className="flex gap-1.5">
                  <select
                    value={recipeIngCode}
                    onChange={(e) => setRecipeIngCode(e.target.value)}
                    className="min-h-[34px] min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                  >
                    <option value="">Pilih bahan...</option>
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
                    className="min-h-[34px] w-16 rounded-lg border border-slate-200 bg-white px-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={addDraftRecipe}
                    className="rounded-lg bg-[#043FA5] px-2.5 text-xs font-bold text-white"
                  >
                    +
                  </button>
                </div>
                {draftRecipes.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {draftRecipes.map((r) => (
                      <span
                        key={r.ingredient_code}
                        className="rounded-full bg-[#E9F1FD] px-2 py-0.5 text-[10px] font-semibold text-[#043FA5]"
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
              className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#043FA5] text-xs font-bold text-white hover:bg-[#033285] disabled:opacity-50"
            >
              {addMenuMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              <span>Simpan Menu</span>
            </button>
          </form>
        </div>
        </Reveal>
      ) : (
        <Reveal key="profile">
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateStoreMutation.mutate({
                name: storeName.trim(),
                business_type: storeType,
                city: storeCity.trim() || null,
              });
            }}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
          >
            <h2 className="text-base font-bold text-[#043FA5]">Profil Usaha</h2>
            <div>
              <label className="text-xs font-semibold text-slate-700">Nama Usaha</label>
              <input
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-sm"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Jenis Usaha</label>
              <select
                value={storeType}
                onChange={(e) => setStoreType(e.target.value as BusinessType)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-sm"
              >
                {Object.entries(BUSINESS_TYPE_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-700">Kota</label>
              <input
                type="text"
                value={storeCity}
                onChange={(e) => setStoreCity(e.target.value)}
                className="mt-1 min-h-[42px] w-full rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={updateStoreMutation.isPending}
              className="flex min-h-[42px] items-center justify-center rounded-xl bg-[#043FA5] px-5 text-xs font-bold text-white hover:bg-[#033285]"
            >
              Simpan Perubahan
            </button>
          </form>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-[#043FA5]">
              Tautan Halaman Toko (Pelanggan)
            </h2>
            <p className="text-xs text-slate-600">
              Bagikan tautan ini ke pelanggan Anda. Promo dan smart upsell yang Anda setujui otomatis aktif di halaman ini.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                readOnly
                value={storefrontUrl}
                className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-slate-200 bg-[#F4F7FC] px-3 font-mono text-xs text-slate-700"
              />
              <button
                type="button"
                onClick={() => void copyLink()}
                className="inline-flex min-h-[42px] shrink-0 items-center gap-1.5 rounded-xl border border-[#043FA5]/30 bg-[#E9F1FD] px-3.5 text-xs font-bold text-[#043FA5]"
              >
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? 'Disalin' : 'Salin'}</span>
              </button>
            </div>
            {store && (
              <a
                href={`/toko/${store.slug}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#043FA5] px-4 text-xs font-bold text-white hover:bg-[#033285]"
              >
                <span>Buka Halaman Pemesanan</span>
                <ExternalLink className="h-4 w-4" />
              </a>
            )}
          </div>
        </div>
        </Reveal>
      )}
    </div>
  );
}
