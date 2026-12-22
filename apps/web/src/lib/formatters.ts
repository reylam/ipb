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
  const pad = (h: number) => `${String(h).padStart(2, '0')}.00`;
  if (start <= 8 && end >= 21) return `Sepanjang hari (${pad(start)}–${pad(end)})`;
  return `${pad(start)}–${pad(end)} WIB`;
}

export function formatWibClock(now: Date = new Date()): string {
  const day = now.toLocaleDateString('id-ID', {
    weekday: 'long',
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
  return `${day} • ${time.replace(':', '.')} WIB`;
}

export const BUSINESS_TYPE_META: Record<
  BusinessType,
  { label: string; desc: string }
> = {
  COFFEE_SHOP: { label: 'Kedai Kopi / Kafe', desc: 'Kopi susu, espresso, snack & dessert' },
  BAKERY_PASTRY: { label: 'Bakery & Pastry', desc: 'Croissant, roti, cake & krim segar' },
  FAST_CASUAL: { label: 'Resto & Rice Bowl', desc: 'Ayam, nasi bowl, sambal & minuman' },
  BEVERAGE_BAR: { label: 'Minuman Kekinian', desc: 'Boba, matcha, teh buah & topping' },
  CUSTOM: { label: 'Usaha Lainnya (Kosong)', desc: 'Mulai dari nol & isi katalog sendiri' },
};

export const REJECTION_REASON_LABELS: Record<string, string> = {
  SAME_CATEGORY_MAIN_DRINK: 'Sesama produk utama — risiko kanibalisasi',
  HIGH_BASELINE_ATTACH_RATE: 'Sudah sering dibeli bareng (> 25%)',
  USES_SPIKED_INGREDIENT: 'Memakai bahan yang sedang naik harga',
  BELOW_NORMAL_FLOOR: 'Harga promo di bawah HPP penuh',
  BELOW_EMERGENCY_FLOOR: 'Harga promo di bawah biaya bahan tambahan',
  EXCLUDED_BY_OWNER: 'Dikecualikan oleh pemilik',
  EXPIRED_BLOCKED: 'Batch melewati batas aman pangan (DTE ≤ 0)',
};

export const QUADRANT_META: Record<
  MenuQuadrant,
  { label: string; shortLabel: string; color: string; bgClass: string; textClass: string; borderClass: string }
> = {
  STAR: {
    label: 'Stars',
    shortLabel: 'Populer • Margin Tinggi',
    color: '#15803D',
    bgClass: 'bg-green-50',
    textClass: 'text-green-700',
    borderClass: 'border-green-200',
  },
  PLOWHORSE: {
    label: 'Plowhorses',
    shortLabel: 'Populer • Margin Rendah',
    color: '#043FA5',
    bgClass: 'bg-[#E9F1FD]',
    textClass: 'text-[#043FA5]',
    borderClass: 'border-[#9EC1EB]',
  },
  PUZZLE: {
    label: 'Puzzles',
    shortLabel: 'Kurang Populer • Margin Tinggi',
    color: '#D97706',
    bgClass: 'bg-amber-50',
    textClass: 'text-amber-800',
    borderClass: 'border-amber-200',
  },
  DOG: {
    label: 'Dogs',
    shortLabel: 'Kurang Populer • Margin Rendah',
    color: '#64748B',
    bgClass: 'bg-slate-100',
    textClass: 'text-slate-700',
    borderClass: 'border-slate-200',
  },
};

export const CATEGORY_META: Record<
  MenuCategory,
  { label: string; tileBg: string; iconColor: string; badgeClass: string }
> = {
  MAIN_DRINK: {
    label: 'Produk Utama',
    tileBg: 'bg-[#E9F1FD]',
    iconColor: 'text-[#043FA5]',
    badgeClass: 'bg-[#E9F1FD] text-[#043FA5] border-[#9EC1EB]/70',
  },
  FOOD_SNACK: {
    label: 'Camilan / Pendamping',
    tileBg: 'bg-sky-100/80',
    iconColor: 'text-sky-800',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  DESSERT: {
    label: 'Dessert / Penutup',
    tileBg: 'bg-indigo-100/70',
    iconColor: 'text-indigo-800',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  ADD_ON: {
    label: 'Add-on / Topping',
    tileBg: 'bg-slate-100',
    iconColor: 'text-slate-700',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

export const RUN_STATUS_META: Record<
  AgentRunStatus,
  { label: string; badgeClass: string }
> = {
  RUNNING: {
    label: 'Memproses',
    badgeClass: 'bg-[#E9F1FD] text-[#043FA5] border-[#9EC1EB]',
  },
  PENDING_APPROVAL: {
    label: 'Menunggu Persetujuan',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  COMPLETED_APPROVED: {
    label: 'Aktif di Toko',
    badgeClass: 'bg-green-50 text-green-700 border-green-200',
  },
  COMPLETED_REJECTED: {
    label: 'Ditolak',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
  COMPLETED_READONLY: {
    label: 'Baca Saja',
    badgeClass: 'bg-[#E9F1FD] text-[#043FA5] border-[#9EC1EB]',
  },
  FAILED: {
    label: 'Gagal',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
};

export const APPROVAL_STATUS_META: Record<
  ApprovalStatus,
  { label: string; badgeClass: string }
> = {
  PENDING_APPROVAL: {
    label: 'Menunggu Persetujuan',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  APPROVED: {
    label: 'Disetujui & Aktif',
    badgeClass: 'bg-green-50 text-green-700 border-green-200',
  },
  MODIFIED_APPROVED: {
    label: 'Dimodifikasi & Aktif',
    badgeClass: 'bg-green-50 text-green-700 border-green-200',
  },
  REJECTED: {
    label: 'Ditolak',
    badgeClass: 'bg-red-50 text-red-700 border-red-200',
  },
};

export const RULE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Aktif',
  PAUSED: 'Dijeda',
  EXHAUSTED: 'Kuota Habis',
  DRAFT_STAGED: 'Draf',
  REJECTED: 'Ditolak',
};

export const SALES_CHANNEL_LABELS: Record<string, string> = {
  DIRECT_WEB: 'Direct / Web',
  GOFOOD: 'GoFood',
  GRABFOOD: 'GrabFood',
  SHOPEEFOOD: 'ShopeeFood',
};

export const EVALUATION_STATUS_LABELS: Record<string, string> = {
  ON_TRACK: 'Sesuai Target',
  ABOVE_TARGET: 'Melampaui Target',
  WATCH: 'Perlu Pantau',
};

export const INVENTORY_STATUS_LABELS: Record<string, string> = {
  KRITIS: 'Kritis',
  EXPIRED_BLOCKED: 'Kedaluwarsa (Diblokir)',
  AMAN: 'Aman',
};

export const TREND_DIRECTION_LABELS: Record<string, string> = {
  NAIK: 'Naik',
  STABIL: 'Stabil',
  TURUN: 'Turun',
};

export const ANOMALY_SEVERITY_LABELS: Record<string, string> = {
  NORMAL: 'Normal',
  WATCH: 'Perlu Pantau',
  ANOMALY: 'Perlu Perhatian',
};

export const OPPORTUNITY_TAG_LABELS: Record<string, string> = {
  ORGANIC_STRONG: 'Kuat Organik',
  UPSELL_OPPORTUNITY: 'Peluang Upsell',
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
