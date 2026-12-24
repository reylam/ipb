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
  if (start <= 8 && end >= 21) return `All day (${pad(start)}–${pad(end)})`;
  return `${pad(start)}–${pad(end)} WIB`;
}

export function formatWibClock(now: Date = new Date()): string {
  const day = now.toLocaleDateString('en-US', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
  const time = now.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Jakarta',
  });
  return `${day} · ${time} WIB`;
}

export const BUSINESS_TYPE_META: Record<
  BusinessType,
  { label: string; desc: string }
> = {
  COFFEE_SHOP: { label: 'Coffee Shop / Cafe', desc: 'Espresso, milk drinks, pastries & desserts' },
  BAKERY_PASTRY: { label: 'Bakery & Pastry', desc: 'Croissants, bread, cakes & fresh cream' },
  FAST_CASUAL: { label: 'Fast Casual & Bowls', desc: 'Rice bowls, mains, sauces & drinks' },
  BEVERAGE_BAR: { label: 'Beverage Bar', desc: 'Boba, matcha, fruit teas & toppings' },
  CUSTOM: { label: 'Custom F&B Store', desc: 'Start from zero SKUs and build your catalog' },
};

export const REJECTION_REASON_LABELS: Record<string, string> = {
  SAME_CATEGORY_MAIN_DRINK: 'Same main category (cannibalization risk)',
  HIGH_BASELINE_ATTACH_RATE: 'Already frequently co-purchased (> 25%)',
  USES_SPIKED_INGREDIENT: 'Uses an ingredient experiencing a cost spike',
  BELOW_NORMAL_FLOOR: 'Promo price below full recipe HPP',
  BELOW_EMERGENCY_FLOOR: 'Promo price below incremental ingredient cost',
  EXCLUDED_BY_OWNER: 'Excluded by store owner',
  EXPIRED_BLOCKED: 'Batch past food-safety threshold (DTE <= 0)',
};

export const QUADRANT_META: Record<
  MenuQuadrant,
  { label: string; shortLabel: string; color: string; bgClass: string; textClass: string; borderClass: string }
> = {
  STAR: {
    label: 'Stars',
    shortLabel: 'High Pop · High Margin',
    color: '#15803D',
    bgClass: 'bg-emerald-50',
    textClass: 'text-emerald-700',
    borderClass: 'border-emerald-200',
  },
  PLOWHORSE: {
    label: 'Plowhorses',
    shortLabel: 'High Pop · Low Margin',
    color: '#043FA5',
    bgClass: 'bg-[#EEF5FF]',
    textClass: 'text-[#043FA5]',
    borderClass: 'border-[#C7DCFA]',
  },
  PUZZLE: {
    label: 'Puzzles',
    shortLabel: 'Low Pop · High Margin',
    color: '#D97706',
    bgClass: 'bg-amber-50',
    textClass: 'text-amber-800',
    borderClass: 'border-amber-200',
  },
  DOG: {
    label: 'Dogs',
    shortLabel: 'Low Pop · Low Margin',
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
    label: 'Main Drinks',
    tileBg: 'bg-[#EEF5FF]',
    iconColor: 'text-[#043FA5]',
    badgeClass: 'bg-[#EEF5FF] text-[#043FA5] border-[#C7DCFA]',
  },
  FOOD_SNACK: {
    label: 'Snacks & Sides',
    tileBg: 'bg-sky-50',
    iconColor: 'text-sky-800',
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  DESSERT: {
    label: 'Desserts',
    tileBg: 'bg-indigo-50',
    iconColor: 'text-indigo-800',
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  ADD_ON: {
    label: 'Add-ons',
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
    label: 'Running',
    badgeClass: 'bg-[#EEF5FF] text-[#043FA5] border-[#C7DCFA]',
  },
  PENDING_APPROVAL: {
    label: 'Pending Approval',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  COMPLETED_APPROVED: {
    label: 'Active on Storefront',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  COMPLETED_REJECTED: {
    label: 'Rejected',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  COMPLETED_READONLY: {
    label: 'Read-only Analysis',
    badgeClass: 'bg-[#EEF5FF] text-[#043FA5] border-[#C7DCFA]',
  },
  FAILED: {
    label: 'Failed',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export const APPROVAL_STATUS_META: Record<
  ApprovalStatus,
  { label: string; badgeClass: string }
> = {
  PENDING_APPROVAL: {
    label: 'Pending Approval',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  APPROVED: {
    label: 'Approved & Live',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  MODIFIED_APPROVED: {
    label: 'Modified & Live',
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  REJECTED: {
    label: 'Rejected',
    badgeClass: 'bg-rose-50 text-rose-700 border-rose-200',
  },
};

export const RULE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Active',
  PAUSED: 'Paused',
  EXHAUSTED: 'Quota Reached',
  DRAFT_STAGED: 'Staged Draft',
  REJECTED: 'Rejected',
};

export const SALES_CHANNEL_LABELS: Record<string, string> = {
  DIRECT_WEB: 'Direct / Web',
  GOFOOD: 'GoFood',
  GRABFOOD: 'GrabFood',
  SHOPEEFOOD: 'ShopeeFood',
};

export const EVALUATION_STATUS_LABELS: Record<string, string> = {
  ON_TRACK: 'On Track',
  ABOVE_TARGET: 'Above Target',
  WATCH: 'Watch',
};

export const INVENTORY_STATUS_LABELS: Record<string, string> = {
  KRITIS: 'Critical',
  EXPIRED_BLOCKED: 'Expired (Blocked)',
  AMAN: 'Healthy',
};

export const TREND_DIRECTION_LABELS: Record<string, string> = {
  NAIK: 'Rising',
  STABIL: 'Stable',
  TURUN: 'Falling',
};

export const ANOMALY_SEVERITY_LABELS: Record<string, string> = {
  NORMAL: 'Normal',
  WATCH: 'Watch',
  ANOMALY: 'Attention',
};

export const OPPORTUNITY_TAG_LABELS: Record<string, string> = {
  ORGANIC_STRONG: 'Organic Strong',
  UPSELL_OPPORTUNITY: 'Upsell Opportunity',
  NEUTRAL: 'Neutral',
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
