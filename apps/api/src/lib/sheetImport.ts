export interface ParsedIngredientRow {
  name: string;
  unit: 'ml' | 'g' | 'pcs' | 'lbr';
  current_unit_cost_rp: number;
  default_shelf_life_days: number;
  initial_stock_qty: number;
  initial_dte_days: number;
  is_critical: boolean;
}

export function resolveGoogleSheetCsvUrl(rawUrl: string): { ok: true; csvUrl: string } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'Format tautan spreadsheet tidak valid.' };
  }

  if (parsed.protocol !== 'https:') {
    return { ok: false, reason: 'Tautan spreadsheet wajib menggunakan HTTPS.' };
  }
  if (parsed.hostname !== 'docs.google.com') {
    return {
      ok: false,
      reason: 'Saat ini tautan langsung hanya mendukung Google Sheets (https://docs.google.com/spreadsheets/...). Untuk file Excel lokal, gunakan unggah file .xlsx.',
    };
  }

  // Already a published CSV link (/pub?...output=csv)
  if (parsed.pathname.includes('/pub') && parsed.searchParams.get('output') === 'csv') {
    return { ok: true, csvUrl: parsed.toString() };
  }

  const idMatch = parsed.pathname.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  if (!idMatch?.[1]) {
    return {
      ok: false,
      reason: 'ID Google Sheets tidak ditemukan di tautan. Pastikan formatnya https://docs.google.com/spreadsheets/d/<ID>/...',
    };
  }

  const gidFromQuery = parsed.searchParams.get('gid');
  const gidFromHash = parsed.hash.match(/gid=(\d+)/)?.[1];
  const gid = gidFromQuery ?? gidFromHash ?? '0';

  return {
    ok: true,
    csvUrl: `https://docs.google.com/spreadsheets/d/${idMatch[1]}/export?format=csv&gid=${gid}`,
  };
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeUnit(raw: string | undefined): 'ml' | 'g' | 'pcs' | 'lbr' {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'ml' || v === 'l' || v === 'liter' || v === 'ltr') return 'ml';
  if (v === 'pcs' || v === 'buah' || v === 'butir' || v === 'biji' || v === 'pack') return 'pcs';
  if (v === 'lbr' || v === 'lembar' || v === 'sheet') return 'lbr';
  return 'g';
}

function parseNumber(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const cleaned = raw.replace(/rp/gi, '').replace(/[^0-9.,-]/g, '').trim();
  if (!cleaned) return fallback;
  // Treat Indonesian thousand separators like "20.000" cleanly
  const normalized =
    cleaned.includes('.') && !cleaned.includes(',') && /\.\d{3}$/.test(cleaned)
      ? cleaned.replace(/\./g, '')
      : cleaned.replace(/,/g, '.');
  const num = Number(normalized);
  return Number.isFinite(num) ? num : fallback;
}

export function parseIngredientsCsv(csvText: string): ParsedIngredientRow[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) return [];

  const headerLine = lines[0]!;
  const delimiter = headerLine.split(';').length > headerLine.split(',').length ? ';' : ',';
  const headers = splitCsvLine(headerLine, delimiter).map(normalizeHeader);

  const findCol = (aliases: string[]) =>
    headers.findIndex((h) => aliases.some((a) => h === a || h.includes(a)));

  const nameIdx = findCol(['namabahan', 'bahan', 'name', 'nama', 'ingredient', 'item']);
  const unitIdx = findCol(['satuan', 'unit', 'uom']);
  const costIdx = findCol(['hargasatuan', 'harga', 'cost', 'unitcost', 'biaya', 'price']);
  const shelfIdx = findCol(['umursimpan', 'shelflife', 'day', 'hari', 'kedaluwarsa']);
  const stockIdx = findCol(['stokawal', 'stok', 'stock', 'qty', 'jumlah']);
  const dteIdx = findCol(['dte', 'sisahari', 'initialdte']);

  if (nameIdx < 0) {
    throw new Error(
      'Kolom nama bahan tidak ditemukan. Gunakan header seperti: nama_bahan, satuan, harga_satuan, umur_simpan, stok_awal.'
    );
  }

  const rows: ParsedIngredientRow[] = [];
  for (let i = 1; i < lines.length && rows.length < 100; i += 1) {
    const cols = splitCsvLine(lines[i]!, delimiter);
    const name = cols[nameIdx]?.trim() ?? '';
    if (name.length < 2) continue;

    const rawUnit = unitIdx >= 0 ? cols[unitIdx]?.trim().toLowerCase() : 'g';
    const unit = normalizeUnit(rawUnit);
    let cost = Math.max(1, Math.round(parseNumber(costIdx >= 0 ? cols[costIdx] : undefined, 25)));
    let stock = Math.max(0, parseNumber(stockIdx >= 0 ? cols[stockIdx] : undefined, 0));

    // Convert L/kg rows into base ml/g automatically so BOM calculations remain consistent
    if (rawUnit === 'l' || rawUnit === 'liter' || rawUnit === 'ltr' || rawUnit === 'kg') {
      if (cost >= 1000) cost = Math.max(1, Math.round(cost / 1000));
      if (stock > 0 && stock <= 500) stock = Math.round(stock * 1000);
    }

    const shelfLife = Math.max(
      1,
      Math.min(365, Math.round(parseNumber(shelfIdx >= 0 ? cols[shelfIdx] : undefined, 7)))
    );
    const dte = Math.max(
      1,
      Math.min(365, Math.round(parseNumber(dteIdx >= 0 ? cols[dteIdx] : undefined, shelfLife)))
    );

    rows.push({
      name,
      unit,
      current_unit_cost_rp: cost,
      default_shelf_life_days: shelfLife,
      initial_stock_qty: stock,
      initial_dte_days: dte,
      is_critical: true,
    });
  }

  return rows;
}

export async function fetchIngredientsFromGoogleSheet(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ items: ParsedIngredientRow[]; sourceUrl: string }> {
  const resolved = resolveGoogleSheetCsvUrl(rawUrl);
  if (!resolved.ok) {
    throw new Error(resolved.reason);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetchImpl(resolved.csvUrl, {
      method: 'GET',
      headers: { 'User-Agent': 'NALARIS-Sheet-Importer/1.0' },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(
        `Gagal membaca Google Sheets (HTTP ${res.status}). Pastikan akses berbagi diatur ke "Siapa saja yang memiliki tautan dapat melihat".`
      );
    }
    const text = await res.text();
    if (text.trim().startsWith('<!DOCTYPE') || text.trim().startsWith('<html')) {
      throw new Error(
        'Google Sheets masih terkunci/privat. Ubah izin berbagi menjadi "Siapa saja yang memiliki tautan (Viewer)" lalu coba lagi.'
      );
    }
    const items = parseIngredientsCsv(text);
    if (items.length === 0) {
      throw new Error('Spreadsheet tidak memiliki baris bahan yang valid.');
    }
    return { items, sourceUrl: resolved.csvUrl };
  } finally {
    clearTimeout(timer);
  }
}
