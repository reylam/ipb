import type { SalesChannel } from '../shared/index.js';
import type { MenuRecord } from '../repositories/types.js';

export type PosCsvPreset =
  | 'AUTO'
  | 'NALARIS'
  | 'MOKA'
  | 'MAJOO'
  | 'QASIR'
  | 'OLSERA';

export type DetectedPosCsvPreset = Exclude<PosCsvPreset, 'AUTO'>;

export interface PosCsvPresetDefinition {
  id: DetectedPosCsvPreset;
  label: string;
  description: string;
  sampleHeaders: string[];
  dateExample: string;
}

export const POS_CSV_PRESETS: PosCsvPresetDefinition[] = [
  {
    id: 'NALARIS',
    label: 'Standar NALARIS',
    description: 'Format baku CSV dengan kode menu, kanal penjualan, dan penanda pelanggan baru.',
    sampleHeaders: [
      'receipt_id',
      'menu_code',
      'qty',
      'ordered_at',
      'is_new_customer',
      'sales_channel',
    ],
    dateExample: '2026-12-28T14:30:00Z',
  },
  {
    id: 'MOKA',
    label: 'Moka POS',
    description: 'Ekspor transaksi Moka POS dengan kolom Date dan Time terpisah serta Sales Type.',
    sampleHeaders: ['Receipt Number', 'Items', 'Quantity', 'Date', 'Time', 'Sales Type'],
    dateExample: '28/12/2026',
  },
  {
    id: 'MAJOO',
    label: 'Majoo',
    description: 'Ekspor laporan penjualan Majoo berbahasa Indonesia (No. Struk, Nama Produk, Jumlah).',
    sampleHeaders: ['No. Struk', 'Nama Produk', 'Jumlah', 'Tanggal Transaksi', 'Tipe Order'],
    dateExample: '28/12/2026 14:30',
  },
  {
    id: 'QASIR',
    label: 'Qasir',
    description: 'Ekspor transaksi Qasir dengan Kode Transaksi, Nama Barang, dan Kuantitas.',
    sampleHeaders: [
      'Kode Transaksi',
      'Nama Barang',
      'Kuantitas',
      'Waktu Transaksi',
      'Tipe Pesanan',
    ],
    dateExample: '28-12-2026 14:30:00',
  },
  {
    id: 'OLSERA',
    label: 'Olsera',
    description: 'Ekspor transaksi Olsera dengan Order No, Product Name, dan Order Date.',
    sampleHeaders: ['Order No', 'Product Name', 'Qty', 'Order Date', 'Sales Channel'],
    dateExample: '2026-12-28 14:30',
  },
];

export interface ParsedCsvOrder {
  receiptId: string;
  salesChannel: SalesChannel;
  isNewCustomer: boolean;
  orderedAt: Date;
  items: { menuCode: string; qty: number }[];
}

export interface CsvMappedColumns {
  receipt: string | null;
  menu: string | null;
  qty: string | null;
  date: string | null;
  time: string | null;
  channel: string | null;
  newCustomer: string | null;
}

export interface CsvOrderParseResult {
  orders: ParsedCsvOrder[];
  totalRows: number;
  matchedRows: number;
  unmatchedMenus: string[];
  detectedPreset: DetectedPosCsvPreset;
  mappedColumns: CsvMappedColumns;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function normalizeHeader(h: string): string {
  return h.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeMenuKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function stripVariantSuffix(value: string): string {
  return value.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
}

function detectPresetFromHeaders(normalizedHeaders: string[]): DetectedPosCsvPreset {
  const has = (name: string) => normalizedHeaders.includes(name);
  if (
    has('receiptnumber') ||
    (has('items') && has('salestype')) ||
    (has('date') && has('time') && has('items'))
  ) {
    return 'MOKA';
  }
  if (has('nostruk') || has('tanggaltransaksi') || has('tipeorder')) {
    return 'MAJOO';
  }
  if (
    has('kodetransaksi') ||
    has('namabarang') ||
    has('kuantitas') ||
    has('waktutransaksi')
  ) {
    return 'QASIR';
  }
  if (has('orderno') || has('productname') || has('orderdate')) {
    return 'OLSERA';
  }
  return 'NALARIS';
}

function parseChannel(raw: string | undefined): SalesChannel {
  const upper = (raw ?? '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (upper.includes('GOFOOD') || upper.includes('GOJEK')) return 'GOFOOD';
  if (upper.includes('GRABFOOD') || upper.includes('GRAB')) return 'GRABFOOD';
  if (upper.includes('SHOPEEFOOD') || upper.includes('SHOPEE')) return 'SHOPEEFOOD';
  return 'DIRECT_WEB';
}

function parseBool(raw: string | undefined): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'ya' || v === 'yes' || v === 'baru';
}

export function parseOrderDate(rawDate?: string, rawTime?: string): Date {
  const datePart = (rawDate ?? '').trim();
  const timePart = (rawTime ?? '').trim();
  if (!datePart) return new Date();

  const hasTimeInDate = /\d{1,2}:\d{2}/.test(datePart);
  const combined =
    !hasTimeInDate && timePart ? `${datePart} ${timePart}` : datePart;

  // Handle DD/MM/YYYY or DD-MM-YYYY explicitly so day/month never swaps.
  const dmyMatch = combined.match(
    /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    const hour = dmyMatch[4] !== undefined ? Number(dmyMatch[4]) : 0;
    const minute = dmyMatch[5] !== undefined ? Number(dmyMatch[5]) : 0;
    const second = dmyMatch[6] !== undefined ? Number(dmyMatch[6]) : 0;
    if (
      month >= 1 &&
      month <= 12 &&
      day >= 1 &&
      day <= 31 &&
      hour >= 0 &&
      hour <= 23 &&
      minute >= 0 &&
      minute <= 59 &&
      second >= 0 &&
      second <= 59
    ) {
      const parsed = new Date(Date.UTC(year, month - 1, day, hour - 7, minute, second));
      if (!Number.isNaN(parsed.getTime())) {
        return parsed;
      }
    }
  }

  // Handle YYYY-MM-DD HH:mm(:ss) as WIB if no timezone offset is specified.
  const ymdNoTzMatch = combined.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/
  );
  if (ymdNoTzMatch) {
    const year = Number(ymdNoTzMatch[1]);
    const month = Number(ymdNoTzMatch[2]);
    const day = Number(ymdNoTzMatch[3]);
    const hour = ymdNoTzMatch[4] !== undefined ? Number(ymdNoTzMatch[4]) : 12;
    const minute = ymdNoTzMatch[5] !== undefined ? Number(ymdNoTzMatch[5]) : 0;
    const second = ymdNoTzMatch[6] !== undefined ? Number(ymdNoTzMatch[6]) : 0;
    const parsed = new Date(Date.UTC(year, month - 1, day, hour - 7, minute, second));
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  const parsedFallback = new Date(combined);
  return Number.isNaN(parsedFallback.getTime()) ? new Date() : parsedFallback;
}

export function matchMenuByCodeOrName(
  rawMenu: string,
  menus: MenuRecord[]
): MenuRecord | undefined {
  const trimmed = rawMenu.trim();
  if (!trimmed) return undefined;
  const lower = trimmed.toLowerCase();

  const exactCode = menus.find((m) => m.code.toLowerCase() === lower);
  if (exactCode) return exactCode;

  const exactName = menus.find((m) => m.name.toLowerCase() === lower);
  if (exactName) return exactName;

  const normalizedInput = normalizeMenuKey(trimmed);
  const normalizedName = menus.find(
    (m) => normalizeMenuKey(m.name) === normalizedInput
  );
  if (normalizedName) return normalizedName;

  const stripped = stripVariantSuffix(trimmed);
  if (stripped && stripped.toLowerCase() !== lower) {
    const strippedLower = stripped.toLowerCase();
    const strippedNormalized = normalizeMenuKey(stripped);
    const exactStripped = menus.find(
      (m) =>
        m.name.toLowerCase() === strippedLower ||
        normalizeMenuKey(m.name) === strippedNormalized
    );
    if (exactStripped) return exactStripped;
  }

  const targetLower = stripped ? stripped.toLowerCase() : lower;
  return menus.find(
    (m) =>
      m.name.toLowerCase().includes(targetLower) ||
      targetLower.includes(m.name.toLowerCase())
  );
}

const PRESET_HEADER_ALIASES: Record<
  keyof CsvMappedColumns,
  string[]
> = {
  receipt: [
    'receiptid',
    'receiptnumber',
    'nostruk',
    'kodetransaksi',
    'orderno',
    'noorder',
    'receipt',
    'struk',
    'orderid',
    'invoice',
    'notransaksi',
  ],
  menu: [
    'menucode',
    'kodemenu',
    'namaproduk',
    'namabarang',
    'productname',
    'items',
    'itemname',
    'namamenu',
    'menu',
    'item',
    'produk',
  ],
  qty: ['qty', 'quantity', 'kuantitas', 'jumlah', 'jml'],
  date: [
    'orderedat',
    'tanggaltransaksi',
    'waktutransaksi',
    'orderdate',
    'tanggal',
    'date',
    'waktu',
    'timestamp',
  ],
  time: ['time', 'jam', 'waktujam'],
  channel: [
    'saleschannel',
    'salestype',
    'tipeorder',
    'tipepesanan',
    'channel',
    'kanal',
    'jenispemesanan',
  ],
  newCustomer: ['isnewcustomer', 'newcustomer', 'pelangganbaru', 'tipepelanggan'],
};

function findColumnIndex(headers: string[], aliases: string[]): number {
  for (const alias of aliases) {
    const exactIdx = headers.findIndex((h) => h === alias);
    if (exactIdx >= 0) return exactIdx;
  }
  for (const alias of aliases) {
    const includesIdx = headers.findIndex((h) => h.includes(alias));
    if (includesIdx >= 0) return includesIdx;
  }
  return -1;
}

export function parsePosOrdersCsv(
  csvText: string,
  menus: MenuRecord[],
  preset: PosCsvPreset = 'AUTO'
): CsvOrderParseResult {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      orders: [],
      totalRows: 0,
      matchedRows: 0,
      unmatchedMenus: [],
      detectedPreset: preset === 'AUTO' ? 'NALARIS' : preset,
      mappedColumns: {
        receipt: null,
        menu: null,
        qty: null,
        date: null,
        time: null,
        channel: null,
        newCustomer: null,
      },
    };
  }

  const headerLine = lines[0]!;
  const delimiter =
    headerLine.split(';').length > headerLine.split(',').length ? ';' : ',';
  const rawHeaders = splitCsvLine(headerLine, delimiter);
  const normalizedHeaders = rawHeaders.map(normalizeHeader);

  const detectedPreset: DetectedPosCsvPreset =
    preset === 'AUTO' ? detectPresetFromHeaders(normalizedHeaders) : preset;

  const receiptIdx = findColumnIndex(normalizedHeaders, PRESET_HEADER_ALIASES.receipt);
  const menuIdx = findColumnIndex(normalizedHeaders, PRESET_HEADER_ALIASES.menu);
  const qtyIdx = findColumnIndex(normalizedHeaders, PRESET_HEADER_ALIASES.qty);
  const dateIdx = findColumnIndex(normalizedHeaders, PRESET_HEADER_ALIASES.date);
  const timeIdx = findColumnIndex(normalizedHeaders, PRESET_HEADER_ALIASES.time);
  const channelIdx = findColumnIndex(normalizedHeaders, PRESET_HEADER_ALIASES.channel);
  const newCustIdx = findColumnIndex(
    normalizedHeaders,
    PRESET_HEADER_ALIASES.newCustomer
  );

  if (menuIdx < 0) {
    throw new Error(
      'Kolom menu tidak ditemukan di CSV. Gunakan header seperti: receipt_id, menu_code (atau nama_menu / Items / Nama Produk / Nama Barang / Product Name), qty, ordered_at.'
    );
  }

  const mappedColumns: CsvMappedColumns = {
    receipt: receiptIdx >= 0 ? (rawHeaders[receiptIdx] ?? null) : null,
    menu: rawHeaders[menuIdx] ?? null,
    qty: qtyIdx >= 0 ? (rawHeaders[qtyIdx] ?? null) : null,
    date: dateIdx >= 0 ? (rawHeaders[dateIdx] ?? null) : null,
    time: timeIdx >= 0 ? (rawHeaders[timeIdx] ?? null) : null,
    channel: channelIdx >= 0 ? (rawHeaders[channelIdx] ?? null) : null,
    newCustomer: newCustIdx >= 0 ? (rawHeaders[newCustIdx] ?? null) : null,
  };

  const orderMap = new Map<string, ParsedCsvOrder>();
  const unmatchedSet = new Set<string>();
  let matchedRows = 0;
  const totalRows = lines.length - 1;

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]!, delimiter);
    const rawMenu = cols[menuIdx]?.trim() ?? '';
    if (!rawMenu) continue;

    const matchedMenu = matchMenuByCodeOrName(rawMenu, menus);
    if (!matchedMenu) {
      unmatchedSet.add(rawMenu);
      continue;
    }

    const rawQty = qtyIdx >= 0 ? cols[qtyIdx] : undefined;
    const qty = Math.max(1, Math.min(50, Math.round(Number(rawQty) || 1)));
    const receiptId =
      (receiptIdx >= 0 && cols[receiptIdx]?.trim()) ||
      `CSV-${Date.now().toString(36).toUpperCase()}-${i}`;
    const rawDate = dateIdx >= 0 ? cols[dateIdx]?.trim() : undefined;
    const rawTime = timeIdx >= 0 ? cols[timeIdx]?.trim() : undefined;
    const orderedAt = parseOrderDate(rawDate, rawTime);

    const existing = orderMap.get(receiptId);
    if (existing) {
      const existingItem = existing.items.find(
        (it) => it.menuCode === matchedMenu.code
      );
      if (existingItem) existingItem.qty += qty;
      else existing.items.push({ menuCode: matchedMenu.code, qty });
    } else {
      orderMap.set(receiptId, {
        receiptId,
        salesChannel: parseChannel(
          channelIdx >= 0 ? cols[channelIdx] : undefined
        ),
        isNewCustomer: parseBool(
          newCustIdx >= 0 ? cols[newCustIdx] : undefined
        ),
        orderedAt,
        items: [{ menuCode: matchedMenu.code, qty }],
      });
    }
    matchedRows += 1;
  }

  return {
    orders: Array.from(orderMap.values()),
    totalRows,
    matchedRows,
    unmatchedMenus: Array.from(unmatchedSet).slice(0, 10),
    detectedPreset,
    mappedColumns,
  };
}
