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
  SAME_CATEGORY_MAIN_DRINK: 'Sesama minuman utama, berisiko kanibalisasi',
  HIGH_BASELINE_ATTACH_RATE: 'Sudah sering dibeli bersama (> 25%)',
  USES_SPIKED_INGREDIENT: 'Memakai bahan yang sedang naik harga',
  BELOW_NORMAL_FLOOR: 'Harga promo di bawah HPP resep penuh',
  BELOW_EMERGENCY_FLOOR: 'Harga promo di bawah biaya bahan tambahan',
  EXCLUDED_BY_OWNER: 'Dikecualikan oleh pemilik toko',
  EXPIRED_BLOCKED: 'Batch kedaluwarsa, diblokir demi keamanan pangan',
};

export const QUADRANT_META: Record<
  MenuQuadrant,
  { label: string; shortLabel: string; color: string; bgClass: string; textClass: string; borderClass: string }
> = {
  STAR: { label: 'Bintang', shortLabel: 'Laris · margin tinggi', color: '#144DB6', bgClass: 'bg-n-soft', textClass: 'text-n-royal', borderClass: 'border-n-soft' },
  PLOWHORSE: { label: 'Favorit', shortLabel: 'Laris · margin rendah', color: '#147246', bgClass: 'bg-n-success-bg', textClass: 'text-n-success', borderClass: 'border-n-success-bg' },
  PUZZLE: { label: 'Potensial', shortLabel: 'Kurang laris · margin tinggi', color: '#D88028', bgClass: 'bg-n-warn-bg', textClass: 'text-n-warn', borderClass: 'border-n-warn-bg' },
  DOG: { label: 'Evaluasi', shortLabel: 'Kurang laris · margin rendah', color: '#526684', bgClass: 'bg-n-dog-bg', textClass: 'text-n-dog', borderClass: 'border-n-dog-bg' },
};

export const CATEGORY_META: Record<
  MenuCategory,
  { label: string; tileBg: string; iconColor: string; badgeClass: string }
> = {
  MAIN_DRINK: {
    label: 'Minuman Utama',
    tileBg: 'bg-n-soft',
    iconColor: 'text-n-royal',
    badgeClass: 'bg-n-soft text-n-royal border-n-soft',
  },
  FOOD_SNACK: {
    label: 'Makanan & Camilan',
    tileBg: 'bg-n-sky',
    iconColor: 'text-n-brand',
    badgeClass: 'bg-n-sky text-n-brand border-n-sky',
  },
  DESSERT: {
    label: 'Pencuci Mulut',
    tileBg: 'bg-n-mint',
    iconColor: 'text-n-success',
    badgeClass: 'bg-n-mint text-n-success border-n-mint',
  },
  ADD_ON: {
    label: 'Tambahan',
    tileBg: 'bg-n-dog-bg',
    iconColor: 'text-n-dog',
    badgeClass: 'bg-n-dog-bg text-n-dog border-n-dog-bg',
  },
};

export const RUN_STATUS_META: Record<
  AgentRunStatus,
  { label: string; badgeClass: string }
> = {
  RUNNING: {
    label: 'Sedang Dianalisis',
    badgeClass: 'bg-n-soft text-n-royal border-n-soft',
  },
  PENDING_APPROVAL: {
    label: 'Menunggu Persetujuan',
    badgeClass: 'bg-n-warn-bg text-n-warn border-n-warn-bg',
  },
  COMPLETED_APPROVED: {
    label: 'Aktif di Toko',
    badgeClass: 'bg-n-success-bg text-n-success border-n-success-bg',
  },
  COMPLETED_REJECTED: {
    label: 'Ditolak',
    badgeClass: 'bg-n-danger-bg text-n-danger border-n-danger-bg',
  },
  COMPLETED_READONLY: {
    label: 'Analisis Baca Saja',
    badgeClass: 'bg-n-soft text-n-royal border-n-soft',
  },
  FAILED: {
    label: 'Gagal',
    badgeClass: 'bg-n-danger-bg text-n-danger border-n-danger-bg',
  },
};

export const APPROVAL_STATUS_META: Record<
  ApprovalStatus,
  { label: string; badgeClass: string }
> = {
  PENDING_APPROVAL: {
    label: 'Menunggu Persetujuan',
    badgeClass: 'bg-n-warn-bg text-n-warn border-n-warn-bg',
  },
  APPROVED: {
    label: 'Disetujui & Aktif',
    badgeClass: 'bg-n-success-bg text-n-success border-n-success-bg',
  },
  MODIFIED_APPROVED: {
    label: 'Diubah & Aktif',
    badgeClass: 'bg-n-success-bg text-n-success border-n-success-bg',
  },
  REJECTED: {
    label: 'Ditolak',
    badgeClass: 'bg-n-danger-bg text-n-danger border-n-danger-bg',
  },
};

export const RULE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Aktif',
  PAUSED: 'Dijeda',
  EXHAUSTED: 'Kuota habis',
  DRAFT_STAGED: 'Draf siap',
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
  WATCH: 'Pantau',
};

export const INVENTORY_STATUS_LABELS: Record<string, string> = {
  KRITIS: 'Kritis',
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
  WATCH: 'Pantau',
  ANOMALY: 'Perlu perhatian',
};

export const OPPORTUNITY_TAG_LABELS: Record<string, string> = {
  ORGANIC_STRONG: 'Organik kuat',
  UPSELL_OPPORTUNITY: 'Peluang upsell',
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

/** "Rp22.000 - Rp32.000" menjadi "Rp22.000 sampai Rp32.000" (tanpa tanda pisah). */
export function formatPriceBand(raw: string): string {
  return raw.replace(/\s*[-\u2013\u2014]\s*/g, ' sampai ');
}
