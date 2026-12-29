import { runAgentInvestigation, type OrchestratorOptions } from '../agent/orchestrator.js';
import type { AnomalyItem } from '../shared/index.js';
import type { ApprovalRecord, StoreRepository } from '../repositories/types.js';
import { detectStoreAnomalies } from './watchdogService.js';

export type SweepStoreStatus =
  | 'PROPOSED'
  | 'PENDING_EXISTS'
  | 'NO_ANOMALY'
  | 'ALREADY_CHECKED'
  | 'NO_PROPOSAL'
  | 'SKIPPED_DEADLINE'
  | 'ERROR';

export interface SweepStoreResult {
  storeId: string;
  status: SweepStoreStatus;
  runId: string | null;
  anomalyTitle: string | null;
  notified: boolean;
  error?: string;
}

/** Dipanggil setelah agen menyusun saran yang menunggu persetujuan (mis. kirim ke Telegram). */
export type PendingApprovalNotifier = (
  storeRepo: StoreRepository,
  runId: string
) => Promise<boolean>;

/** Anomali yang sama tidak diperiksa ulang dalam rentang ini agar pemilik tidak diganggu berulang. */
export const SWEEP_REPEAT_COOLDOWN_MS = 20 * 60 * 60 * 1000;
/** Batas percobaan agen per toko per pengecekan (tiap percobaan bisa memanggil LLM). */
const MAX_ATTEMPTS_PER_STORE = 2;

/**
 * Sama dengan aturan tombol Setujui di web: saran harus punya aksi nyata. Mode surplus wajib
 * punya upsell; mode kenaikan biaya boleh berupa upsell atau promo.
 */
export function isActionableProposal(approval: ApprovalRecord): boolean {
  const payload = approval.proposedPayload;
  const hasUpsell = (payload.upsellActions ?? []).length > 0;
  if (approval.projection.mode === 'MODE_2_OVERSTOCK') return hasUpsell;
  return hasUpsell || Boolean(payload.promoAction);
}

/**
 * Urutan penanganan: margin menu penarik pelanggan yang tergerus lebih dulu (rugi di setiap
 * penjualan), lalu surplus bahan yang paling cepat kedaluwarsa.
 */
export function prioritizeAnomalies(anomalies: AnomalyItem[]): AnomalyItem[] {
  const rank = (a: AnomalyItem) => (a.code === 'COST_SPIKE_TRAFFIC_DRIVER' ? 0 : 1);
  const dte = (a: AnomalyItem) => {
    const v = Number(a.metrics.dteDays);
    return Number.isFinite(v) ? v : Number.POSITIVE_INFINITY;
  };
  return anomalies
    .filter((a) => a.severity === 'CRITICAL')
    .map((a, i) => ({ a, i }))
    .sort((x, y) => rank(x.a) - rank(y.a) || dte(x.a) - dte(y.a) || x.i - y.i)
    .map((x) => x.a);
}

/**
 * Pengecekan proaktif: untuk tiap toko, watchdog mencari masalah stok/margin. Bila ada masalah
 * kritis dan belum ada saran yang menunggu keputusan, agen menyusun saran baru (status
 * PENDING_APPROVAL) lalu pemilik diberi tahu. Agen tidak pernah mengaktifkan promo sendiri;
 * keputusan tetap di tangan pemilik (web atau Telegram).
 */
export async function runAgentSweep(params: {
  repo: StoreRepository;
  storeIds: string[];
  orchestratorOptions?: OrchestratorOptions;
  notify?: PendingApprovalNotifier;
  /** Batas waktu (epoch ms). Toko yang belum diproses saat batas lewat ditandai SKIPPED_DEADLINE. */
  deadlineAt?: number;
  now?: () => number;
}): Promise<SweepStoreResult[]> {
  const now = params.now ?? Date.now;
  const results: SweepStoreResult[] = [];
  for (const storeId of params.storeIds) {
    if (params.deadlineAt !== undefined && now() > params.deadlineAt) {
      results.push({ storeId, status: 'SKIPPED_DEADLINE', runId: null, anomalyTitle: null, notified: false });
      continue;
    }
    try {
      results.push(await sweepStore(params, storeId, now));
    } catch (err) {
      console.error('[Nalaris] Pengecekan agen gagal untuk toko', storeId, err);
      results.push({
        storeId,
        status: 'ERROR',
        runId: null,
        anomalyTitle: null,
        notified: false,
        error: (err as Error).message,
      });
    }
  }
  return results;
}

async function sweepStore(
  params: Parameters<typeof runAgentSweep>[0],
  storeId: string,
  now: () => number
): Promise<SweepStoreResult> {
  const storeRepo = params.repo.forStore(storeId);
  const recentRuns = await storeRepo.getRecentAgentRuns(20);

  const pendingRuns = recentRuns.filter((r) => r.status === 'PENDING_APPROVAL');
  if (pendingRuns.length > 0) {
    const approvals = await storeRepo.getApprovalsByRunIds(pendingRuns.map((r) => r.id));
    const actionable = pendingRuns.find((r) => approvals[r.id] && isActionableProposal(approvals[r.id]!));
    if (actionable) {
      return { storeId, status: 'PENDING_EXISTS', runId: actionable.id, anomalyTitle: null, notified: false };
    }
  }

  const anomalies = prioritizeAnomalies(await detectStoreAnomalies(storeRepo));
  if (anomalies.length === 0) {
    return { storeId, status: 'NO_ANOMALY', runId: null, anomalyTitle: null, notified: false };
  }

  const recentlyChecked = new Set(
    recentRuns
      .filter((r) => now() - r.startedAt.getTime() < SWEEP_REPEAT_COOLDOWN_MS)
      .map((r) => r.triggerText)
  );
  const candidates = anomalies.filter((a) => !recentlyChecked.has(a.suggestedTriggerText));
  if (candidates.length === 0) {
    return { storeId, status: 'ALREADY_CHECKED', runId: null, anomalyTitle: anomalies[0]!.title, notified: false };
  }

  let lastRunId: string | null = null;
  for (const anomaly of candidates.slice(0, MAX_ATTEMPTS_PER_STORE)) {
    if (params.deadlineAt !== undefined && now() > params.deadlineAt) break;
    const run = await runAgentInvestigation(
      storeRepo,
      { triggerType: 'WATCHDOG', triggerText: anomaly.suggestedTriggerText },
      params.orchestratorOptions
    );
    lastRunId = run.id;
    if (run.status !== 'PENDING_APPROVAL') continue;
    const approval = await storeRepo.getApprovalByRunId(run.id);
    if (!approval || !isActionableProposal(approval)) {
      // Agen sudah memeriksa tetapi tidak menemukan aksi yang layak. Tutup sebagai laporan baca-saja
      // agar tidak tampil sebagai saran yang menunggu keputusan (dan tidak dicatat sebagai penolakan).
      await storeRepo.updateAgentRun(run.id, { status: 'COMPLETED_READONLY' });
      continue;
    }

    let notified = false;
    if (params.notify) {
      try {
        notified = await params.notify(storeRepo, run.id);
      } catch (err) {
        console.warn('[Nalaris] Notifikasi saran agen gagal dikirim:', (err as Error).message);
      }
    }
    return { storeId, status: 'PROPOSED', runId: run.id, anomalyTitle: anomaly.title, notified };
  }
  return { storeId, status: 'NO_PROPOSAL', runId: lastRunId, anomalyTitle: candidates[0]!.title, notified: false };
}
