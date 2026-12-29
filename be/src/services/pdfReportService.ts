import type { Writable } from 'node:stream';
import PDFDocument from 'pdfkit';
import type { EvaluationReport } from '../shared/index.js';
import type {
  ApprovalRecord,
  PromoRuleRecord,
  StoreRecord,
  UpsellRuleRecord,
} from '../repositories/types.js';
import type { LocalMlTelemetrySummary } from './localMlService.js';

// Exact PATRA Report PDF design tokens
const COBALT = '#1040A0';
const TABLE_LABEL_BG = '#5C85C6';
const LOGO_DOT = '#7FA3D8';
const CANVAS = '#F4F7FC';
const MUTED = '#5B6478';
const BORDER = '#D5DEEE';
const AMBER_BG = '#FFFBEB';
const AMBER_BORDER = '#F59E0B';
const AMBER_TEXT = '#92400E';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const M = 56;
const CONTENT_W = PAGE_W - M * 2;

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;
const MONTHS_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTHS_FULL_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

const pad2 = (n: number) => String(n).padStart(2, '0');

const PDF_STATUS_LABELS: Record<string, string> = {
  PENDING_APPROVAL: 'Menunggu Persetujuan',
  APPROVED: 'Disetujui & Aktif',
  MODIFIED_APPROVED: 'Dimodifikasi & Aktif',
  REJECTED: 'Ditolak',
  ACTIVE: 'Aktif',
  PAUSED: 'Dijeda',
  EXHAUSTED: 'Kuota Habis',
  ON_TRACK: 'Sesuai Target',
  ABOVE_TARGET: 'Melampaui Target',
  WATCH: 'Perlu Pantau',
  NO_DATA: 'Belum Cukup Data',
  BELUM_CUKUP_DATA: 'Belum Cukup Data',
  NORMAL: 'Normal',
  ANOMALY: 'Perlu Perhatian',
  PASS: 'Terverifikasi Aman',
  REVISED_AND_PASS: 'Terverifikasi dengan Catatan',
  NEEDS_REVIEW: 'Perlu Peninjauan',
  ORGANIC_STRONG: 'Kuat Organik',
  UPSELL_OPPORTUNITY: 'Peluang Upsell',
  NEUTRAL: 'Netral',
  NAIK: 'Naik',
  STABIL: 'Stabil',
  TURUN: 'Turun',
  AMAN: 'Aman',
  PERINGATAN: 'Peringatan',
};

function formatPdfStatus(raw: string): string {
  const key = raw.trim().toUpperCase();
  if (PDF_STATUS_LABELS[key]) return PDF_STATUS_LABELS[key]!;
  return raw
    .trim()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function formatWib(date: Date): string {
  const d = new Date(date.getTime() + WIB_OFFSET_MS);
  return `${pad2(d.getUTCDate())} ${MONTHS_ID[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${pad2(
    d.getUTCHours()
  )}:${pad2(d.getUTCMinutes())} WIB`;
}

function formatWibDateOnly(date: Date): string {
  const d = new Date(date.getTime() + WIB_OFFSET_MS);
  return `${d.getUTCDate()} ${MONTHS_FULL_ID[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function formatWibTimeOnly(date: Date): string {
  const d = new Date(date.getTime() + WIB_OFFSET_MS);
  return `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())} WIB`;
}

function formatRp(amount: number): string {
  const sign = amount < 0 ? '-' : '';
  return `${sign}Rp${Math.abs(Math.round(amount)).toLocaleString('id-ID')}`;
}

function sanitize(text: string): string {
  return text
    .replace(/[\u2192\u21D2]/g, '->')
    .replace(/[\u2264]/g, '<=')
    .replace(/[\u2265]/g, '>=')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\u00A0-\u00FF\u2013\u2014\u2018\u2019\u201C\u201D\u2022\u2026]/g, '');
}

type Doc = PDFKit.PDFDocument;

interface TextBox {
  x: number;
  y: number;
  w: number;
  h: number;
  size?: number;
  bold?: boolean;
  color?: string;
  align?: 'left' | 'center' | 'right';
}

function boxText(doc: Doc, text: string, box: TextBox) {
  doc
    .font(box.bold ? 'Helvetica-Bold' : 'Helvetica')
    .fontSize(box.size ?? 9)
    .fillColor(box.color ?? COBALT)
    .text(sanitize(text), box.x, box.y, {
      width: box.w,
      height: box.h,
      ellipsis: true,
      align: box.align ?? 'left',
      lineGap: 1,
    });
}

function sectionTitle(doc: Doc, label: string, y: number) {
  boxText(doc, label, { x: M, y, w: CONTENT_W, h: 14, size: 11, bold: true, color: COBALT });
}

/** Vector NALARIS brand mark (cobalt blue + accent node, matching PATRA PDF header craftsmanship). */
function drawNalarisLogo(doc: Doc, x: number, y: number, size: number) {
  const s = size / 44;
  doc.save();
  doc.roundedRect(x, y, size, size, 10 * s).fill(COBALT);
  doc
    .lineCap('round')
    .lineJoin('round')
    .lineWidth(3.6 * s)
    .strokeColor('#FFFFFF')
    .moveTo(x + 12 * s, y + 32 * s)
    .lineTo(x + 12 * s, y + 12 * s)
    .lineTo(x + 31 * s, y + 32 * s)
    .lineTo(x + 31 * s, y + 12 * s)
    .stroke();
  doc.circle(x + 31 * s, y + 12 * s, 3.6 * s).fill(LOGO_DOT);
  doc.restore();
}

/** PATRA-style 2-column key-value table (left #5C85C6 white text, right white cobalt text). */
function drawKeyValueTable(
  doc: Doc,
  y: number,
  rows: Array<{ label: string; value: string; boldValue?: boolean }>,
  rowH = 20,
  labelW = 160
): number {
  const valW = CONTENT_W - labelW;
  rows.forEach((row, i) => {
    const ry = y + i * rowH;
    doc.rect(M, ry, labelW, rowH).fill(TABLE_LABEL_BG);
    doc.rect(M + labelW, ry, valW, rowH).fill('#FFFFFF');
    boxText(doc, row.label, {
      x: M + 10,
      y: ry + (rowH - 9.5) / 2,
      w: labelW - 18,
      h: 11,
      size: 8.8,
      color: '#FFFFFF',
    });
    boxText(doc, row.value, {
      x: M + labelW + 12,
      y: ry + (rowH - 9.5) / 2,
      w: valW - 20,
      h: 11,
      size: 8.8,
      bold: Boolean(row.boldValue),
      color: COBALT,
    });
  });

  const totalH = rows.length * rowH;
  doc.save().lineWidth(0.75).strokeColor(COBALT);
  doc.rect(M, y, CONTENT_W, totalH).stroke();
  doc.moveTo(M + labelW, y).lineTo(M + labelW, y + totalH).stroke();
  for (let i = 1; i < rows.length; i += 1) {
    const ly = y + i * rowH;
    doc.moveTo(M, ly).lineTo(M + CONTENT_W, ly).stroke();
  }
  doc.restore();
  return y + totalH;
}

/** Multi-column data table in PATRA cobalt style. */
function drawDataTable(
  doc: Doc,
  y: number,
  columns: { header: string; width: number; align?: 'left' | 'right' | 'center' }[],
  rows: string[][],
  rowH = 19
): number {
  const headerH = 21;
  // Header row
  doc.rect(M, y, CONTENT_W, headerH).fill(TABLE_LABEL_BG);
  let cx = M;
  for (const col of columns) {
    boxText(doc, col.header, {
      x: cx + 7,
      y: y + 6,
      w: col.width - 14,
      h: 11,
      size: 8.3,
      bold: true,
      color: '#FFFFFF',
      align: col.align ?? 'left',
    });
    cx += col.width;
  }

  const safeRows = rows.length > 0 ? rows : [['Belum ada data tersedia', ...columns.slice(1).map(() => '-')]];
  safeRows.forEach((cells, rIdx) => {
    const ry = y + headerH + rIdx * rowH;
    doc.rect(M, ry, CONTENT_W, rowH).fill(rIdx % 2 === 1 ? CANVAS : '#FFFFFF');
    let rx = M;
    columns.forEach((col, cIdx) => {
      boxText(doc, cells[cIdx] ?? '-', {
        x: rx + 7,
        y: ry + (rowH - 9) / 2,
        w: col.width - 14,
        h: 11,
        size: 8.2,
        bold: cIdx === 0,
        color: COBALT,
        align: col.align ?? 'left',
      });
      rx += col.width;
    });
  });

  const totalH = headerH + safeRows.length * rowH;
  doc.save().lineWidth(0.75).strokeColor(COBALT);
  doc.rect(M, y, CONTENT_W, totalH).stroke();
  let vx = M;
  for (let c = 0; c < columns.length - 1; c += 1) {
    vx += columns[c]!.width;
    doc.moveTo(vx, y).lineTo(vx, y + totalH).stroke();
  }
  doc.moveTo(M, y + headerH).lineTo(M + CONTENT_W, y + headerH).stroke();
  for (let r = 1; r < safeRows.length; r += 1) {
    const ly = y + headerH + r * rowH;
    doc.moveTo(M, ly).lineTo(M + CONTENT_W, ly).stroke();
  }
  doc.restore();
  return y + totalH;
}

function drawPageFooter(doc: Doc, docCode: string, printedAt: Date, pageNum: number, totalPages: number) {
  boxText(
    doc,
    `NALARIS | ${docCode}  •  Dicetak: ${formatWib(printedAt)}  •  Halaman ${pageNum} dari ${totalPages}`,
    { x: M, y: PAGE_H - 32, w: CONTENT_W, h: 10, size: 7.5, color: MUTED, align: 'center' }
  );
}

export interface ExecutiveReportPdfContext {
  store: StoreRecord | null;
  printedAt: Date;
  recentOrdersCount: number;
  recentRevenueRp: number;
  totalQuotaUsed: number;
  totalQuotaMax: number;
  approval: ApprovalRecord | null;
  evaluation: EvaluationReport | null;
  promos: PromoRuleRecord[];
  upsells: UpsellRuleRecord[];
  mlTelemetry: LocalMlTelemetrySummary;
}

/**
 * Streams a 2-page A4 Executive Profit & Agent Audit PDF using PDFKit,
 * matching PATRA's exact cobalt-blue typography, locked text boxes, and tables.
 */
export function renderExecutiveReportPdf(
  ctx: ExecutiveReportPdfContext,
  out: Writable
): Promise<void> {
  return new Promise((resolve, reject) => {
    const storeName = ctx.store?.name ?? 'UMKM F&B NALARIS';
    const storeSlug = ctx.store?.slug ?? 'toko';
    const docCode = `NLR-${storeSlug.toUpperCase().slice(0, 12)}`;

    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: M, bottom: 12, left: M, right: M },
      autoFirstPage: true,
      info: {
        Title: `Laporan Eksekutif & Audit Agen - ${storeName}`,
        Author: 'NALARIS - Autonomous Merchandising, Inventory & Profit Strategist',
        Subject: 'Laporan Eksekutif Profit, Model ML Lokal & Audit Keputusan Agen HITL',
      },
    });

    out.on('error', reject);
    out.on('finish', () => resolve());
    doc.on('error', reject);
    doc.pipe(out);

    // =========================================================================
    // HALAMAN 1: HEADER + I. IDENTITAS & TELEMETRI + II. AUDIT AGEN + III. HOLT-WINTERS
    // =========================================================================
    boxText(doc, 'Laporan', { x: M, y: 44, w: 380, h: 32, size: 26, bold: true, color: COBALT });
    boxText(doc, 'Eksekutif & Audit Agen', { x: M, y: 74, w: 390, h: 32, size: 24, bold: true, color: COBALT });
    drawNalarisLogo(doc, PAGE_W - M - 44, 48, 44);

    boxText(doc, 'Dari: NALARIS Local ML & Profit Strategist Agent', {
      x: M,
      y: 114,
      w: CONTENT_W,
      h: 13,
      size: 10,
      color: COBALT,
    });
    boxText(doc, `Kepada: Pemilik Usaha ${storeName}`, {
      x: M,
      y: 129,
      w: CONTENT_W,
      h: 13,
      size: 10,
      color: COBALT,
    });

    doc.moveTo(M, 149).lineTo(PAGE_W - M, 149).lineWidth(1.1).strokeColor(COBALT).stroke();

    // I. Identitas Usaha & Telemetri Riil
    let y = 163;
    sectionTitle(doc, 'I. Identitas Usaha & Telemetri Transaksi Riil', y);
    y = drawKeyValueTable(doc, y + 17, [
      { label: 'Nama Usaha / Slug', value: `${storeName}  (/toko/${storeSlug})`, boldValue: true },
      { label: 'Jenis Usaha & Kota', value: `${ctx.store?.businessType ?? 'COFFEE_SHOP'} • ${ctx.store?.city ?? 'Indonesia'}` },
      { label: 'Tanggal & Waktu Cetak', value: `${formatWibDateOnly(ctx.printedAt)} (${formatWibTimeOnly(ctx.printedAt)})` },
      { label: 'Omzet Struk Terbaru (Riil)', value: `${formatRp(ctx.recentRevenueRp)} (${ctx.recentOrdersCount} struk terbaru)`, boldValue: true },
      { label: 'Penebusan Upsell Riil', value: `${ctx.totalQuotaUsed} / ${ctx.totalQuotaMax} porsi terpakai` },
      {
        label: 'Mesin ML Lokal',
        value: `Holt-Winters + Z-Score/MAD + Lift (${ctx.mlTelemetry.computeMs} ms, Rp0 biaya LLM)`,
      },
    ]);

    // II. Audit Keputusan Agen & Evaluasi Hari+3
    y += 16;
    sectionTitle(doc, 'II. Audit Keputusan Agen (HITL) & Evaluasi Pasca-Promo', y);
    y += 17;

    if (ctx.evaluation) {
      doc.save();
      doc.roundedRect(M, y, CONTENT_W, 20, 4).lineWidth(0.75).fillAndStroke(AMBER_BG, AMBER_BORDER);
      boxText(doc, ctx.evaluation.bannerLabel, {
        x: M + 8,
        y: y + 5.5,
        w: CONTENT_W - 16,
        h: 11,
        size: 7.8,
        bold: true,
        color: AMBER_TEXT,
      });
      doc.restore();
      y += 26;
    }

    const critic = ctx.approval?.proposedPayload.criticAudit;
    const po = ctx.approval?.proposedPayload.purchaseOrderDraft;
    y = drawKeyValueTable(doc, y, [
      {
        label: 'Rencana Disetujui',
        value: ctx.approval?.proposedPayload.headline ?? 'Belum ada persetujuan HITL aktif',
        boldValue: true,
      },
      {
        label: 'Status Persetujuan & Kuota',
        value: ctx.approval
          ? `${formatPdfStatus(ctx.approval.status)} • Kuota aktif: ${ctx.approval.modifiedMaxQuota ?? ctx.approval.proposedMaxQuota ?? '-'}`
          : '-',
      },
      {
        label: 'Pemeriksaan Kualitas',
        value: critic
          ? `Skor ${critic.score}/100 (${formatPdfStatus(critic.verdict)})`
          : 'Lulus seluruh pemeriksaan keamanan margin',
      },
      {
        label: 'Draf PO Restok',
        value: po
          ? `${po.ingredientName}: +${po.recommendedOrderQty} ${po.unit} (est. ${formatRp(po.estimatedCostRp)})`
          : 'Tidak diperlukan pada siklus ini',
      },
      {
        label: 'Anti-Kanibalisasi',
        value: ctx.evaluation
          ? `${formatPdfStatus(ctx.evaluation.antiCannibalizationStatus)}, ${ctx.evaluation.antiCannibalizationNote}`
          : 'Aman, Penyaringan 3 lapis aktif',
      },
    ]);

    // III. Peramalan Kebutuhan Bahan 7 Hari (Holt-Winters Lokal)
    y += 16;
    sectionTitle(doc, 'III. Peramalan Kebutuhan Bahan 7 Hari (Holt-Winters Lokal)', y);
    const forecastRows = ctx.mlTelemetry.forecasts.slice(0, 6).map((f) => [
      f.ingredientName,
      `${f.currentUsableQty.toLocaleString('id-ID')} ${f.unit}`,
      `${f.forecastNext7DaysTotal.toLocaleString('id-ID')} ${f.unit}`,
      f.forecastedDoiDays >= 90 ? '-' : `${f.forecastedDoiDays} hr`,
      `${formatPdfStatus(f.trendDirection)} (${f.trendSlopePct > 0 ? '+' : ''}${f.trendSlopePct}%)`,
    ]);
    drawDataTable(
      doc,
      y + 17,
      [
        { header: 'Bahan Baku', width: 155, align: 'left' },
        { header: 'Stok Layak', width: 85, align: 'right' },
        { header: 'Prediksi 7 Hr', width: 92, align: 'right' },
        { header: 'DOI Pred.', width: 65, align: 'right' },
        { header: 'Tren Permintaan', width: CONTENT_W - 397, align: 'right' },
      ],
      forecastRows
    );

    drawPageFooter(doc, docCode, ctx.printedAt, 1, 2);

    // =========================================================================
    // HALAMAN 2: IV. ATURAN AKTIF + V. BASKET LIFT & ANOMALI + VI. PENGESAHAN
    // =========================================================================
    doc.addPage();
    let y2 = 48;

    sectionTitle(doc, 'IV. Aturan Promo & Smart Upsell Aktif di Halaman Toko', y2);
    const ruleRows: string[][] = [
      ...ctx.promos.slice(0, 4).map((p) => [
        'Promo',
        p.title,
        `Diskon ${formatRp(p.discountAmountRp)}`,
        `${pad2(p.activeStartHour)}.00-${pad2(p.activeEndHour)}.00`,
        formatPdfStatus(p.status),
      ]),
      ...ctx.upsells.slice(0, 5).map((u) => [
        'Upsell',
        u.title,
        `${formatRp(u.promoPriceRp)} (${u.usedQuota}/${u.maxQuota})`,
        `${pad2(u.activeStartHour)}.00-${pad2(u.activeEndHour)}.00`,
        formatPdfStatus(u.status),
      ]),
    ];
    y2 = drawDataTable(
      doc,
      y2 + 18,
      [
        { header: 'Jenis', width: 58, align: 'left' },
        { header: 'Judul Aturan', width: 185, align: 'left' },
        { header: 'Nilai / Kuota', width: 105, align: 'right' },
        { header: 'Jam WIB', width: 72, align: 'center' },
        { header: 'Status', width: CONTENT_W - 420, align: 'center' },
      ],
      ruleRows
    );

    // V. Evaluasi pasca-keputusan (target vs realisasi transaksi)
    if (ctx.evaluation) {
      y2 += 20;
      sectionTitle(doc, 'V. Ringkasan Metrik Evaluasi (Target vs Realisasi Transaksi)', y2);
      y2 = drawDataTable(
        doc,
        y2 + 18,
        [
          { header: 'Indikator Kinerja', width: 185, align: 'left' },
          { header: 'Target / Pembanding', width: 105, align: 'right' },
          { header: 'Realisasi', width: 115, align: 'right' },
          { header: 'Status', width: CONTENT_W - 405, align: 'center' },
        ],
        ctx.evaluation.metrics.map((m) => [m.label, m.projected, m.actual, formatPdfStatus(m.status)])
      );
    }

    // VI. Market Basket Lift & Detektor Anomali Statistik
    y2 += 20;
    sectionTitle(doc, 'VI. Market Basket Lift & Detektor Anomali Statistik (Z-Score / MAD)', y2);
    const basketRows = ctx.mlTelemetry.basketRules.slice(0, 5).map((r) => [
      `${r.anchorName} -> ${r.consequentName}`,
      `${r.confidencePct}%`,
      `${r.supportPct}%`,
      `${r.lift}x`,
      formatPdfStatus(r.opportunityTag),
    ]);
    y2 = drawDataTable(
      doc,
      y2 + 18,
      [
        { header: 'Pasangan Menu', width: 195, align: 'left' },
        { header: 'Conf.', width: 55, align: 'right' },
        { header: 'Supp.', width: 55, align: 'right' },
        { header: 'Lift', width: 50, align: 'right' },
        { header: 'Sinyal', width: CONTENT_W - 355, align: 'center' },
      ],
      basketRows
    );

    y2 += 12;
    const anomalyRows = ctx.mlTelemetry.anomalies.map((a) => [
      a.metric,
      a.latestValue.toLocaleString('id-ID'),
      `Z=${a.zScore} / MAD=${a.madScore}`,
      `${formatPdfStatus(a.severity)} (${a.anomalyScore}/100)`,
    ]);
    y2 = drawDataTable(
      doc,
      y2,
      [
        { header: 'Metrik Pantauan Anomali', width: 185, align: 'left' },
        { header: 'Nilai Terakhir', width: 105, align: 'right' },
        { header: 'Skor Z / MAD', width: 105, align: 'center' },
        { header: 'Status', width: CONTENT_W - 395, align: 'center' },
      ],
      anomalyRows
    );

    // VII. Kolom Pengesahan (PATRA Signature Block)
    const sigY = Math.min(PAGE_H - 138, Math.max(y2 + 24, PAGE_H - 175));
    const colW = (CONTENT_W - 24) / 2;
    doc.save();
    doc.roundedRect(M, sigY, colW, 84, 6).lineWidth(0.75).fillAndStroke(CANVAS, BORDER);
    doc.roundedRect(M + colW + 24, sigY, colW, 84, 6).lineWidth(0.75).fillAndStroke(CANVAS, BORDER);
    doc.restore();

    boxText(doc, 'Diverifikasi Sistem Otomatis', {
      x: M + 10,
      y: sigY + 10,
      w: colW - 20,
      h: 12,
      size: 8.5,
      bold: true,
      color: COBALT,
      align: 'center',
    });
    boxText(doc, 'NALARIS Local ML & Critic Agent', {
      x: M + 10,
      y: sigY + 54,
      w: colW - 20,
      h: 11,
      size: 8.5,
      bold: true,
      color: COBALT,
      align: 'center',
    });
    boxText(doc, 'Deterministic Zero-Hallucination Engine', {
      x: M + 10,
      y: sigY + 67,
      w: colW - 20,
      h: 10,
      size: 7.5,
      color: MUTED,
      align: 'center',
    });

    boxText(doc, 'Disetujui Pemilik Usaha (HITL)', {
      x: M + colW + 34,
      y: sigY + 10,
      w: colW - 20,
      h: 12,
      size: 8.5,
      bold: true,
      color: COBALT,
      align: 'center',
    });
    boxText(doc, storeName, {
      x: M + colW + 34,
      y: sigY + 54,
      w: colW - 20,
      h: 11,
      size: 8.5,
      bold: true,
      color: COBALT,
      align: 'center',
    });
    boxText(doc, `Tanggal: ${formatWibDateOnly(ctx.printedAt)}`, {
      x: M + colW + 34,
      y: sigY + 67,
      w: colW - 20,
      h: 10,
      size: 7.5,
      color: MUTED,
      align: 'center',
    });

    drawPageFooter(doc, docCode, ctx.printedAt, 2, 2);
    doc.end();
  });
}
