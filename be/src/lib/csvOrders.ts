import type { SalesChannel } from '../shared/index.js';
import type { MenuRecord } from '../repositories/types.js';

export interface ParsedCsvOrder {
  receiptId: string;
  salesChannel: SalesChannel;
  isNewCustomer: boolean;
  orderedAt: Date;
  items: { menuCode: string; qty: number }[];
}

export interface CsvOrderParseResult {
  orders: ParsedCsvOrder[];
  totalRows: number;
  matchedRows: number;
  unmatchedMenus: string[];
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

function parseChannel(raw: string | undefined): SalesChannel {
  const upper = (raw ?? '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (upper.includes('GOFOOD')) return 'GOFOOD';
  if (upper.includes('GRAB')) return 'GRABFOOD';
  if (upper.includes('SHOPEE')) return 'SHOPEEFOOD';
  return 'DIRECT_WEB';
}

function parseBool(raw: string | undefined): boolean {
  const v = (raw ?? '').trim().toLowerCase();
  return v === 'true' || v === '1' || v === 'ya' || v === 'yes' || v === 'baru';
}

export function parsePosOrdersCsv(
  csvText: string,
  menus: MenuRecord[]
): CsvOrderParseResult {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return { orders: [], totalRows: 0, matchedRows: 0, unmatchedMenus: [] };
  }

  const headerLine = lines[0]!;
  const delimiter = headerLine.split(';').length > headerLine.split(',').length ? ';' : ',';
  const headers = splitCsvLine(headerLine, delimiter).map(normalizeHeader);

  const findCol = (aliases: string[]) =>
    headers.findIndex((h) => aliases.some((a) => h === a || h.includes(a)));

  const receiptIdx = findCol(['receiptid', 'receipt', 'struk', 'orderid', 'noorder', 'invoice']);
  const menuIdx = findCol(['menucode', 'kodemenu', 'menu', 'namamenu', 'item', 'produk']);
  const qtyIdx = findCol(['qty', 'jumlah', 'quantity']);
  const dateIdx = findCol(['orderedat', 'tanggal', 'date', 'waktu', 'timestamp']);
  const newCustIdx = findCol(['isnewcustomer', 'newcustomer', 'pelangganbaru']);
  const channelIdx = findCol(['saleschannel', 'channel', 'kanal']);

  if (menuIdx < 0) {
    throw new Error(
      'Kolom menu tidak ditemukan di CSV. Gunakan header seperti: receipt_id, menu_code (atau nama_menu), qty, ordered_at.'
    );
  }

  const menuByCode = new Map(menus.map((m) => [m.code.toLowerCase(), m]));
  const menuByName = new Map(menus.map((m) => [m.name.toLowerCase(), m]));

  const orderMap = new Map<string, ParsedCsvOrder>();
  const unmatchedSet = new Set<string>();
  let matchedRows = 0;
  const totalRows = lines.length - 1;

  for (let i = 1; i < lines.length; i += 1) {
    const cols = splitCsvLine(lines[i]!, delimiter);
    const rawMenu = cols[menuIdx]?.trim() ?? '';
    if (!rawMenu) continue;

    const matchedMenu =
      menuByCode.get(rawMenu.toLowerCase()) ??
      menuByName.get(rawMenu.toLowerCase()) ??
      menus.find((m) => m.name.toLowerCase().includes(rawMenu.toLowerCase()));

    if (!matchedMenu) {
      unmatchedSet.add(rawMenu);
      continue;
    }

    const qty = Math.max(1, Math.min(50, Math.round(Number(cols[qtyIdx] ?? 1) || 1)));
    const receiptId =
      (receiptIdx >= 0 && cols[receiptIdx]?.trim()) ||
      `CSV-${Date.now().toString(36).toUpperCase()}-${i}`;
    const rawDate = dateIdx >= 0 ? cols[dateIdx]?.trim() : undefined;
    const parsedDate = rawDate ? new Date(rawDate) : new Date();
    const orderedAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    const existing = orderMap.get(receiptId);
    if (existing) {
      const existingItem = existing.items.find((it) => it.menuCode === matchedMenu.code);
      if (existingItem) existingItem.qty += qty;
      else existing.items.push({ menuCode: matchedMenu.code, qty });
    } else {
      orderMap.set(receiptId, {
        receiptId,
        salesChannel: parseChannel(channelIdx >= 0 ? cols[channelIdx] : undefined),
        isNewCustomer: parseBool(newCustIdx >= 0 ? cols[newCustIdx] : undefined),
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
  };
}
