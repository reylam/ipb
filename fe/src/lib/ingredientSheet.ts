import * as XLSX from 'xlsx';
import type { ParsedIngredientImportDto } from '@/services/api';

function normalizeKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeUnit(raw: unknown): 'ml' | 'g' | 'pcs' | 'lbr' {
  const v = String(raw ?? '').trim().toLowerCase();
  if (v === 'ml' || v === 'l' || v === 'liter' || v === 'ltr') return 'ml';
  if (v === 'pcs' || v === 'buah' || v === 'butir' || v === 'biji' || v === 'pack') return 'pcs';
  if (v === 'lbr' || v === 'lembar' || v === 'sheet') return 'lbr';
  return 'g';
}

function parseNum(raw: unknown, fallback: number): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  const cleaned = String(raw ?? '')
    .replace(/rp/gi, '')
    .replace(/[^0-9.,-]/g, '')
    .trim();
  if (!cleaned) return fallback;
  const normalized =
    cleaned.includes('.') && !cleaned.includes(',') && /\.\d{3}$/.test(cleaned)
      ? cleaned.replace(/\./g, '')
      : cleaned.replace(/,/g, '.');
  const n = Number(normalized);
  return Number.isFinite(n) ? n : fallback;
}

export async function parseIngredientsSpreadsheetFile(
  file: File
): Promise<ParsedIngredientImportDto[]> {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: 'array' });
  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    throw new Error('File spreadsheet kosong.');
  }
  const sheet = workbook.Sheets[firstSheetName]!;
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
  if (rows.length === 0) {
    throw new Error('Tidak ada baris data pada sheet pertama.');
  }

  const pick = (row: Record<string, unknown>, aliases: string[]): unknown => {
    for (const [k, v] of Object.entries(row)) {
      const nk = normalizeKey(k);
      if (aliases.some((a) => nk === a || nk.includes(a))) {
        return v;
      }
    }
    return undefined;
  };

  const parsed: ParsedIngredientImportDto[] = [];
  for (const row of rows) {
    if (parsed.length >= 100) break;
    const name = String(
      pick(row, ['namabahan', 'bahan', 'name', 'nama', 'ingredient', 'item']) ?? ''
    ).trim();
    if (name.length < 2) continue;

    const rawUnit = String(pick(row, ['satuan', 'unit', 'uom']) ?? 'g')
      .trim()
      .toLowerCase();
    const unit = normalizeUnit(rawUnit);
    let cost = Math.max(
      1,
      Math.round(parseNum(pick(row, ['hargasatuan', 'harga', 'cost', 'unitcost', 'biaya', 'price']), 25))
    );
    let stock = Math.max(
      0,
      parseNum(pick(row, ['stokawal', 'stok', 'stock', 'qty', 'jumlah']), 0)
    );
    if (rawUnit === 'l' || rawUnit === 'liter' || rawUnit === 'ltr' || rawUnit === 'kg') {
      if (cost >= 1000) cost = Math.max(1, Math.round(cost / 1000));
      if (stock > 0 && stock <= 500) stock = Math.round(stock * 1000);
    }

    const shelfLife = Math.max(
      1,
      Math.min(
        365,
        Math.round(
          parseNum(pick(row, ['umursimpan', 'shelflife', 'day', 'hari', 'kedaluwarsa']), 7)
        )
      )
    );
    const dte = Math.max(
      1,
      Math.min(365, Math.round(parseNum(pick(row, ['dte', 'sisahari', 'initialdte']), shelfLife)))
    );

    parsed.push({
      name,
      unit,
      current_unit_cost_rp: cost,
      default_shelf_life_days: shelfLife,
      initial_stock_qty: stock,
      initial_dte_days: dte,
      is_critical: true,
    });
  }

  if (parsed.length === 0) {
    throw new Error(
      'Kolom nama bahan tidak ditemukan. Gunakan header seperti: nama_bahan, satuan, harga_satuan, umur_simpan, stok_awal.'
    );
  }
  return parsed;
}

export function downloadIngredientXlsxTemplate(storeSlug?: string) {
  const sampleRows = [
    {
      nama_bahan: 'Susu Segar',
      satuan: 'ml',
      harga_satuan: 20,
      umur_simpan: 4,
      stok_awal: 6000,
    },
    {
      nama_bahan: 'Biji Kopi Espresso',
      satuan: 'g',
      harga_satuan: 280,
      umur_simpan: 30,
      stok_awal: 2000,
    },
    {
      nama_bahan: 'Gula Aren Cair',
      satuan: 'ml',
      harga_satuan: 45,
      umur_simpan: 30,
      stok_awal: 1500,
    },
  ];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'BahanBaku');
  XLSX.writeFile(wb, `template-bahan-${storeSlug ?? 'nalaris'}.xlsx`);
}
