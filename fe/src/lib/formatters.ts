export type BusinessType =
  | 'COFFEE_SHOP'
  | 'BAKERY_PASTRY'
  | 'FAST_CASUAL'
  | 'BEVERAGE_BAR'
  | 'CUSTOM';

export type MenuCategory = 'MAIN_DRINK' | 'FOOD_SNACK' | 'DESSERT' | 'ADD_ON';
export type MenuQuadrant = 'STAR' | 'PLOWHORSE' | 'PUZZLE' | 'DOG';
export type AgentMode = 'MODE_1_COST_SPIKE' | 'MODE_2_OVERSTOCK' | 'MODE_3_READONLY_QUERY';
export type AgentRunStatus =
  | 'RUNNING'
  | 'PENDING_APPROVAL'
  | 'COMPLETED_APPROVED'
  | 'COMPLETED_REJECTED'
  | 'COMPLETED_READONLY'
  | 'FAILED';
export type ApprovalStatus =
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'MODIFIED_APPROVED'
  | 'REJECTED';

export function formatRp(value: number): string {
  const abs = Math.abs(Math.round(value));
  const formatted = abs.toLocaleString('id-ID');
  return value < 0 ? `-Rp${formatted}` : `Rp${formatted}`;
}

export function formatSignedRp(value: number): string {
  const rounded = Math.round(value);
  if (rounded > 0) return `+${formatRp(rounded)}`;
  return formatRp(rounded);
}

export function formatPct(value: number): string {
  return `${value.toLocaleString('id-ID', {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}%`;
}

export function formatQty(qty: number, unit: string): string {
  if (unit === 'ml' && qty >= 1000) {
    return `${(qty / 1000).toLocaleString('id-ID', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })} L`;
  }
  if (unit === 'g' && qty >= 1000) {
    return `${(qty / 1000).toLocaleString('id-ID', {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    })} kg`;
  }
  return `${qty.toLocaleString('id-ID')} ${unit}`;
}

export function formatHourRange(start: number, end: number): string {
  const pad = (h: number) => `${String(h).padStart(2, '0')}:00`;
  if (start <= 8 && end >= 21) return `Sepanjang hari (${pad(start)}-${pad(end)})`;
  return `${pad(start)}-${pad(end)} WIB`;
}

export function formatWibClock(now: Date = new Date()): string {
  const day = now.toLocaleDateString('id-ID', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
  const time = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  });
  return `${day} · ${time.replace('.', ':')} WIB`;
}

export const BUSINESS_TYPE_META: Record<
  BusinessType,
  { label: string; desc: string }
> = {
  COFFEE_SHOP: { label: 'Kedai Kopi / Kafe', desc: 'Espresso, minuman susu, pastri & pencuci mulut' },
  BAKERY_PASTRY: { label: 'Roti & Pastri', desc: 'Croissant, roti, kue & krim segar' },
  FAST_CASUAL: { label: 'Cepat Saji & Mangkuk', desc: 'Rice bowl, menu utama, saus & minuman' },
  BEVERAGE_BAR: { label: 'Kedai Minuman', desc: 'Boba, matcha, teh buah & topping' },
  CUSTOM: { label: 'Toko F&B Kustom', desc: 'Mulai dari nol dan susun katalog sendiri' },
};

export const REJECTION_REASON_LABELS: Record<string, string> = {
  SAME_CATEGORY_MAIN_DRINK: 'Kategori minuman utama sama (risiko kanibalisasi)',
  HIGH_BASELINE_ATTACH_RATE: 'Sudah sering dibeli bersamaan (> 25%)',
  USES_SPIKED_INGREDIENT: 'Memakai bahan yang sedang naik harga',
  BELOW_NORMAL_FLOOR: 'Harga promo di bawah HPP penuh',
  BELOW_EMERGENCY_FLOOR: 'Harga promo di bawah biaya bahan tambahan',
  EXCLUDED_BY_OWNER: 'Dikecualikan oleh pemilik toko',
  EXPIRED_BLOCKED: 'Batch melewati batas aman konsumsi',
};

export const QUADRANT_META: Record<
  MenuQuadrant,
  { label: string; shortLabel: string; color: string; bgClass: string; textClass: string; borderClass: string }
> = {
  STAR: {
    label: 'Stars',
    shortLabel: 'Laku · Untung besar',
    color: '#059669',
    bgClass: 'bg-[#EEF2E7]',
    textClass: 'text-[#3F4D34]',
    borderClass: 'border-[#ADBB9A]',
  },
  PLOWHORSE: {
    label: 'Plowhorses',
    shortLabel: 'Laku · Untung tipis',
    color: '#7C5649',
    bgClass: 'bg-[#F2ECE7]',
    textClass: 'text-[#7C5649]',
    borderClass: 'border-[#DFD3C8]',
  },
  PUZZLE: {
    label: 'Puzzles',
    shortLabel: 'Jarang laku · Untung besar',
    color: '#D97706',
    bgClass: 'bg-amber-50',
    textClass: 'text-amber-700',
    borderClass: 'border-amber-200',
  },
  DOG: {
    label: 'Dogs',
    shortLabel: 'Jarang laku · Untung tipis',
    color: '#6B5E56',
    bgClass: 'bg-[#FAF8F1]',
    textClass: 'text-[#6B5E56]',
    borderClass: 'border-[#E4DFD3]',
  },
};

export const CATEGORY_META: Record<
  MenuCategory,
  { label: string; tileBg: string; iconColor: string; badgeClass: string }
> = {
  MAIN_DRINK: {
    label: 'Minuman utama',
    tileBg: 'bg-[#F2ECE7]',
    iconColor: 'text-[#7C5649]',
    badgeClass: 'bg-[#F2ECE7] text-[#7C5649] border-[#DFD3C8]',
  },
  FOOD_SNACK: {
    label: 'Camilan',
    tileBg: 'bg-[#EBF5FA]',
    iconColor: 'text-[#24536B]',
    badgeClass: 'bg-[#EBF5FA] text-[#24536B] border-[#C9E1ED]',
  },
  DESSERT: {
    label: 'Pencuci mulut',
    tileBg: 'bg-[#EEF2E7]',
    iconColor: 'text-[#3F4D34]',
    badgeClass: 'bg-[#EEF2E7] text-[#3F4D34] border-[#ADBB9A]',
  },
  ADD_ON: {
    label: 'Tambahan',
    tileBg: 'bg-[#FAF8F1]',
    iconColor: 'text-[#6B5E56]',
    badgeClass: 'bg-[#FAF8F1] text-[#6B5E56] border-[#E4DFD3]',
  },
};

export const RUN_STATUS_META: Record<
  AgentRunStatus,
  { label: string; badgeClass: string }
> = {
  RUNNING: {
    label: 'Sedang berjalan',
    badgeClass: 'bg-[#EBF5FA] text-[#24536B] border-[#C9E1ED]',
  },
  PENDING_APPROVAL: {
    label: 'Menunggu persetujuan',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  COMPLETED_APPROVED: {
    label: 'Selesai & aktif di toko',
    badgeClass: 'bg-[#EEF2E7] text-[#3F4D34] border-[#ADBB9A]',
  },
  COMPLETED_REJECTED: {
    label: 'Selesai (ditolak)',
    badgeClass: 'bg-red-50 text-red-600 border-red-200',
  },
  COMPLETED_READONLY: {
    label: 'Selesai (analisis saja)',
    badgeClass: 'bg-[#EBF5FA] text-[#24536B] border-[#C9E1ED]',
  },
  FAILED: {
    label: 'Gagal diproses',
    badgeClass: 'bg-red-50 text-red-600 border-red-200',
  },
};

export const APPROVAL_STATUS_META: Record<
  ApprovalStatus,
  { label: string; badgeClass: string }
> = {
  PENDING_APPROVAL: {
    label: 'Menunggu persetujuan',
    badgeClass: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  APPROVED: {
    label: 'Disetujui & aktif',
    badgeClass: 'bg-[#EEF2E7] text-[#3F4D34] border-[#ADBB9A]',
  },
  MODIFIED_APPROVED: {
    label: 'Disetujui dengan perubahan',
    badgeClass: 'bg-[#EEF2E7] text-[#3F4D34] border-[#ADBB9A]',
  },
  REJECTED: {
    label: 'Ditolak',
    badgeClass: 'bg-red-50 text-red-600 border-red-200',
  },
};

export const RULE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Aktif',
  PAUSED: 'Dijeda',
  EXHAUSTED: 'Kuota habis',
  DRAFT_STAGED: 'Draf siap tinjau',
  REJECTED: 'Ditolak',
};

export const SALES_CHANNEL_LABELS: Record<string, string> = {
  DIRECT_WEB: 'Langsung / Web',
  GOFOOD: 'GoFood',
  GRABFOOD: 'GrabFood',
  SHOPEEFOOD: 'ShopeeFood',
};

export const EVALUATION_STATUS_LABELS: Record<string, string> = {
  ON_TRACK: 'Sesuai target',
  ABOVE_TARGET: 'Di atas target',
  WATCH: 'Perlu dipantau',
};

export const INVENTORY_STATUS_LABELS: Record<string, string> = {
  KRITIS: 'Kritis (segera habis/basi)',
  EXPIRED_BLOCKED: 'Kedaluwarsa (diblokir)',
  AMAN: 'Aman',
};

export const TREND_DIRECTION_LABELS: Record<string, string> = {
  NAIK: 'Naik',
  STABIL: 'Stabil',
  TURUN: 'Turun',
};

export const ANOMALY_SEVERITY_LABELS: Record<string, string> = {
  NORMAL: 'Normal',
  WATCH: 'Waspada',
  ANOMALY: 'Perlu perhatian',
};

export const OPPORTUNITY_TAG_LABELS: Record<string, string> = {
  ORGANIC_STRONG: 'Kuat secara alami',
  UPSELL_OPPORTUNITY: 'Peluang penawaran tambahan',
  NEUTRAL: 'Netral',
};

function toCleanTitleCase(raw: string): string {
  return raw
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function formatApprovalStatus(status: string): string {
  const key = status.trim().toUpperCase() as ApprovalStatus;
  return APPROVAL_STATUS_META[key]?.label ?? toCleanTitleCase(status);
}

export function formatRuleStatus(status: string): string {
  const key = status.trim().toUpperCase();
  return RULE_STATUS_LABELS[key] ?? toCleanTitleCase(status);
}

export function formatSalesChannel(channel: string): string {
  const key = channel.trim().toUpperCase();
  return SALES_CHANNEL_LABELS[key] ?? toCleanTitleCase(channel);
}

export function formatEvaluationStatus(status: string): string {
  const key = status.trim().toUpperCase();
  return EVALUATION_STATUS_LABELS[key] ?? toCleanTitleCase(status);
}

export function formatStatusLabel(raw: string): string {
  const key = raw.trim().toUpperCase();
  if (key in APPROVAL_STATUS_META) return APPROVAL_STATUS_META[key as ApprovalStatus].label;
  if (key in RULE_STATUS_LABELS) return RULE_STATUS_LABELS[key]!;
  if (key in SALES_CHANNEL_LABELS) return SALES_CHANNEL_LABELS[key]!;
  if (key in EVALUATION_STATUS_LABELS) return EVALUATION_STATUS_LABELS[key]!;
  if (key in INVENTORY_STATUS_LABELS) return INVENTORY_STATUS_LABELS[key]!;
  if (key in RUN_STATUS_META) return RUN_STATUS_META[key as AgentRunStatus].label;
  if (key in TREND_DIRECTION_LABELS) return TREND_DIRECTION_LABELS[key]!;
  if (key in ANOMALY_SEVERITY_LABELS) return ANOMALY_SEVERITY_LABELS[key]!;
  if (key in OPPORTUNITY_TAG_LABELS) return OPPORTUNITY_TAG_LABELS[key]!;
  return toCleanTitleCase(raw);
}
