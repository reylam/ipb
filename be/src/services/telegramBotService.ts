import crypto from 'node:crypto';
import type { OrchestratorOptions } from '../agent/orchestrator.js';
import {
  escapeHtml,
  isPublicWebUrl,
  TelegramClient,
  type InlineKeyboard,
  type TelegramCallbackQuery,
  type TelegramConfig,
  type TelegramMessage,
  type TelegramUpdate,
} from '../lib/telegram.js';
import {
  StoreConflictError,
  StoreNotFoundError,
  type ApprovalRecord,
  type StoreRecord,
  type StoreRepository,
} from '../repositories/types.js';
import { isActionableProposal, runAgentSweep } from './agentSweepService.js';

export const TELEGRAM_LINK_TTL_MS = 15 * 60 * 1000;

/** Daftar perintah resmi yang didaftarkan ke tombol Menu (/) Telegram. */
export const TELEGRAM_BOT_COMMANDS = [
  { command: 'status', description: 'Lihat saran yang menunggu keputusan' },
  { command: 'cek', description: 'Minta agen memeriksa toko sekarang' },
  { command: 'help', description: 'Lihat daftar perintah yang tersedia' },
  { command: 'lepas', description: 'Berhenti menerima saran di chat ini' },
] as const;

const COMMAND_HELP_HTML =
  '<b>Perintah yang tersedia:</b>\n' +
  '• /status · lihat saran yang menunggu keputusan\n' +
  '• /cek · minta agen memeriksa stok &amp; margin sekarang\n' +
  '• /help · tampilkan daftar perintah ini\n' +
  '• /lepas · berhenti menerima saran di chat ini';

/** Alasan penolakan cepat. Dipakai juga sebagai memori umpan balik agen untuk saran berikutnya. */
export const TELEGRAM_REJECT_REASONS = [
  'Margin terlalu tipis untuk toko saya',
  'Stok fisik berbeda dengan catatan sistem',
  'Menu pasangannya kurang cocok',
] as const;

export function hashLinkToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createLinkToken(): string {
  // 24 byte acak, base64url: aman untuk parameter /start Telegram (A-Z a-z 0-9 _ -).
  return crypto.randomBytes(24).toString('base64url');
}

const rp = (n: number) =>
  `${n < 0 ? '-' : ''}Rp${Math.abs(Math.round(n)).toLocaleString('id-ID')}`;
const hour = (h: number) => `${String(h).padStart(2, '0')}.00`;

const STATUS_TEXT: Record<ApprovalRecord['status'], string> = {
  PENDING_APPROVAL: 'Menunggu keputusan',
  APPROVED: 'Disetujui',
  MODIFIED_APPROVED: 'Disetujui dengan perubahan',
  REJECTED: 'Ditolak',
};

function formatWib(date: Date): string {
  return new Intl.DateTimeFormat('id-ID', {
    timeZone: 'Asia/Jakarta',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** Ringkasan saran agen dalam HTML Telegram. Angka diambil apa adanya dari proyeksi engine. */
export function buildApprovalMessage(store: StoreRecord | null, approval: ApprovalRecord): string {
  const p = approval.proposedPayload;
  const lines: string[] = [];
  lines.push(`<b>Saran agen untuk ${escapeHtml(store?.name ?? 'toko Anda')}</b>`);
  lines.push('');
  lines.push(`<b>${escapeHtml(p.headline)}</b>`);
  const summary = p.businessSummary.length > 420 ? `${p.businessSummary.slice(0, 417)}...` : p.businessSummary;
  lines.push(escapeHtml(summary));

  const actions: string[] = [];
  for (const u of p.upsellActions ?? []) {
    actions.push(
      `• ${escapeHtml(u.title)} · kuota ${u.maxQuota} porsi · ${hour(u.activeStartHour)} sampai ${hour(u.activeEndHour)}`
    );
  }
  if (p.promoAction) {
    actions.push(
      `• ${escapeHtml(p.promoAction.title)} · potongan ${rp(p.promoAction.discountAmountRp)} · ${hour(p.promoAction.activeStartHour)} sampai ${hour(p.promoAction.activeEndHour)}`
    );
  }
  if (p.purchaseOrderDraft) {
    actions.push('• Draf pesanan ulang bahan ikut disiapkan (lihat detail di web)');
  }
  if (actions.length > 0) {
    lines.push('');
    const actionHeading: Record<ApprovalRecord['status'], string> = {
      PENDING_APPROVAL: 'Yang akan aktif bila disetujui',
      APPROVED: 'Yang sekarang aktif di toko',
      MODIFIED_APPROVED: 'Diaktifkan dengan perubahan (detail di web)',
      REJECTED: 'Aksi yang diusulkan',
    };
    lines.push(`<b>${actionHeading[approval.status]}</b>`);
    lines.push(...actions);
  }

  const scenarios = approval.projection.scenarios;
  const moderate = scenarios[Math.floor((scenarios.length - 1) / 2)];
  if (moderate) {
    const profit =
      'totalNetProfitRp' in moderate ? moderate.totalNetProfitRp : moderate.projectedNetProfitRp;
    const delta = moderate.deltaVsBeforeRp;
    lines.push('');
    lines.push(
      `<b>Proyeksi skenario moderat</b>: laba bersih ${rp(profit)} (${delta >= 0 ? '+' : '-'}${rp(Math.abs(delta))} dibanding tanpa aksi)`
    );
  }
  if (approval.projection.mode === 'MODE_2_OVERSTOCK' && approval.status === 'PENDING_APPROVAL') {
    lines.push('Pastikan stok fisik sesuai catatan sistem sebelum menyetujui.');
  }

  if (approval.status !== 'PENDING_APPROVAL') {
    lines.push('');
    const when = approval.decidedAt ? ` · ${formatWib(approval.decidedAt)} WIB` : '';
    lines.push(`<b>Status: ${STATUS_TEXT[approval.status]}</b>${when}`);
    if (approval.status === 'REJECTED' && approval.rejectionReason) {
      lines.push(`Alasan: ${escapeHtml(approval.rejectionReason)}`);
    }
  }
  return lines.join('\n');
}

type CallbackAction =
  | { kind: 'approve'; runId: string }
  | { kind: 'ask_reject'; runId: string }
  | { kind: 'reject'; runId: string; reasonIndex: number }
  | { kind: 'back'; runId: string };

export function parseCallbackData(data: string | undefined): CallbackAction | null {
  if (!data) return null;
  const m = /^d:([ARNB]):([A-Za-z0-9_-]{1,48})(?::(\d))?$/.exec(data);
  if (!m) return null;
  const [, code, runId, idx] = m;
  if (code === 'A') return { kind: 'approve', runId: runId! };
  if (code === 'R') return { kind: 'ask_reject', runId: runId! };
  if (code === 'B') return { kind: 'back', runId: runId! };
  const reasonIndex = Number(idx);
  if (!Number.isInteger(reasonIndex) || reasonIndex >= TELEGRAM_REJECT_REASONS.length) return null;
  return { kind: 'reject', runId: runId!, reasonIndex };
}

export class TelegramBotService {
  readonly client: TelegramClient;

  constructor(
    private readonly repo: StoreRepository,
    private readonly config: TelegramConfig,
    fetchImpl: typeof fetch = fetch,
    private readonly orchestratorOptions: OrchestratorOptions = {}
  ) {
    this.client = new TelegramClient(config, fetchImpl);
  }

  private decisionKeyboard(runId: string): InlineKeyboard {
    const rows: InlineKeyboard = [
      [
        { text: 'Setujui', callback_data: `d:A:${runId}` },
        { text: 'Tolak', callback_data: `d:R:${runId}` },
      ],
    ];
    if (isPublicWebUrl(this.config.appBaseUrl)) {
      rows.push([{ text: 'Ubah kuota di web', url: `${this.config.appBaseUrl}/agent/${encodeURIComponent(runId)}` }]);
    }
    return rows;
  }

  private rejectKeyboard(runId: string): InlineKeyboard {
    return [
      ...TELEGRAM_REJECT_REASONS.map((label, i) => [{ text: label, callback_data: `d:N:${runId}:${i}` }]),
      [{ text: 'Kembali', callback_data: `d:B:${runId}` }],
    ];
  }

  /** Kirim saran yang menunggu persetujuan ke chat yang tertaut. Mengembalikan true bila terkirim. */
  async notifyPendingApproval(storeRepo: StoreRepository, runId: string): Promise<boolean> {
    const link = await this.repo.getTelegramLink(storeRepo.storeId);
    if (!link?.chatId) return false;
    const [store, approval] = await Promise.all([
      this.repo.getStoreById(storeRepo.storeId),
      storeRepo.getApprovalByRunId(runId),
    ]);
    if (!approval || approval.status !== 'PENDING_APPROVAL' || !isActionableProposal(approval)) return false;
    await this.client.sendMessage(link.chatId, buildApprovalMessage(store, approval), this.decisionKeyboard(runId));
    return true;
  }

  /** Beri tahu chat bila saran diputuskan dari web, agar kedua kanal tetap sinkron. */
  async notifyDecisionFromWeb(storeId: string, approval: ApprovalRecord): Promise<void> {
    const link = await this.repo.getTelegramLink(storeId);
    if (!link?.chatId) return;
    const status = STATUS_TEXT[approval.status].toLowerCase();
    await this.client.sendMessage(
      link.chatId,
      `Saran "<b>${escapeHtml(approval.proposedPayload.headline)}</b>" ${status} lewat web.`
    );
  }

  async sendTestMessage(storeId: string): Promise<boolean> {
    const link = await this.repo.getTelegramLink(storeId);
    if (!link?.chatId) return false;
    const store = await this.repo.getStoreById(storeId);
    await this.client.sendMessage(
      link.chatId,
      `Notifikasi Nalaris untuk <b>${escapeHtml(store?.name ?? 'toko Anda')}</b> berjalan. Saran agen berikutnya akan muncul di sini.`
    );
    return true;
  }

  async handleUpdate(update: TelegramUpdate): Promise<void> {
    if (update.callback_query) {
      await this.handleCallback(update.callback_query);
      return;
    }
    if (update.message?.text) {
      await this.handleMessage(update.message);
    }
  }

  private async handleMessage(message: TelegramMessage): Promise<void> {
    const chatId = String(message.chat.id);
    const text = (message.text ?? '').trim();
    const [rawCommand, ...args] = text.split(/\s+/);
    const command = (rawCommand ?? '').toLowerCase().replace(/@\w+$/, '');

    if (command === '/start') {
      const token = args[0];
      if (!token) {
        const linkedStoreId = await this.repo.findStoreIdByTelegramChat(chatId);
        if (linkedStoreId) {
          const store = await this.repo.getStoreById(linkedStoreId);
          await this.client.sendMessage(
            chatId,
            `Halo! Chat ini sudah terhubung dengan <b>${escapeHtml(store?.name ?? 'toko Anda')}</b>.\n\n${COMMAND_HELP_HTML}`
          );
          return;
        }
        await this.client.sendMessage(
          chatId,
          'Halo! Untuk menautkan chat ini, buka Nalaris, masuk ke <b>Strategi AI</b>, lalu tekan <b>Hubungkan Telegram</b>.'
        );
        return;
      }
      if (message.chat.type !== 'private') {
        await this.client.sendMessage(chatId, 'Demi keamanan, tautkan Nalaris lewat chat pribadi dengan bot ini.');
        return;
      }
      const storeId = await this.repo.consumeTelegramLinkToken(
        hashLinkToken(token),
        chatId,
        message.from?.username ?? null
      );
      if (!storeId) {
        await this.client.sendMessage(
          chatId,
          'Tautan sudah kedaluwarsa atau pernah dipakai. Buat tautan baru dari halaman Strategi AI.'
        );
        return;
      }
      const store = await this.repo.getStoreById(storeId);
      await this.client.sendMessage(
        chatId,
        `Terhubung dengan <b>${escapeHtml(store?.name ?? 'toko Anda')}</b>. Saran agen akan dikirim ke sini dan bisa langsung Anda setujui atau tolak.\n\n${COMMAND_HELP_HTML}`
      );
      await this.sendPendingList(storeId, chatId, true);
      return;
    }

    const storeId = await this.repo.findStoreIdByTelegramChat(chatId);
    if (!storeId) {
      await this.client.sendMessage(
        chatId,
        'Chat ini belum tertaut ke toko. Buka Nalaris, masuk ke <b>Strategi AI</b>, lalu tekan <b>Hubungkan Telegram</b>.'
      );
      return;
    }

    if (command === '/help') {
      await this.client.sendMessage(chatId, COMMAND_HELP_HTML);
      return;
    }
    if (command === '/status') {
      await this.sendPendingList(storeId, chatId, false);
      return;
    }
    if (command === '/cek') {
      await this.client.sendMessage(chatId, 'Sedang memeriksa stok dan margin toko...');
      const [result] = await runAgentSweep({
        repo: this.repo,
        storeIds: [storeId],
        orchestratorOptions: this.orchestratorOptions,
        notify: (storeRepo, runId) => this.notifyPendingApproval(storeRepo, runId),
      });
      const reply: Record<string, string> = {
        PENDING_EXISTS: 'Masih ada saran yang menunggu keputusan Anda. Ketik /status untuk melihatnya.',
        NO_ANOMALY: 'Stok dan margin aman. Tidak ada saran baru saat ini.',
        ALREADY_CHECKED: 'Masalah yang sama sudah diperiksa dalam 20 jam terakhir. Belum ada saran baru.',
        NO_PROPOSAL: 'Agen sudah memeriksa toko, tetapi belum ada aksi yang layak diusulkan.',
        ERROR: 'Pengecekan gagal. Coba lagi beberapa saat lagi.',
      };
      if (result && result.status !== 'PROPOSED') {
        await this.client.sendMessage(chatId, reply[result.status] ?? reply.ERROR!);
      }
      return;
    }
    if (command === '/lepas') {
      await this.repo.deleteTelegramLink(storeId);
      await this.client.sendMessage(chatId, 'Tautan dilepas. Chat ini tidak akan menerima saran lagi.');
      return;
    }
    await this.client.sendMessage(chatId, COMMAND_HELP_HTML);
  }

  private async sendPendingList(storeId: string, chatId: string, quietWhenEmpty: boolean): Promise<void> {
    const storeRepo = this.repo.forStore(storeId);
    const runs = await storeRepo.getRecentAgentRuns(12);
    const pendingRuns = runs.filter((r) => r.status === 'PENDING_APPROVAL');
    const approvals = await storeRepo.getApprovalsByRunIds(pendingRuns.map((r) => r.id));
    const pending = pendingRuns
      .filter((r) => approvals[r.id] && isActionableProposal(approvals[r.id]!))
      .slice(0, 3);
    if (pending.length === 0) {
      if (!quietWhenEmpty) {
        await this.client.sendMessage(chatId, 'Tidak ada saran yang menunggu keputusan. Ketik /cek untuk meminta agen memeriksa toko.');
      }
      return;
    }
    for (const run of pending) {
      await this.notifyPendingApproval(storeRepo, run.id);
    }
  }

  private async handleCallback(cb: TelegramCallbackQuery): Promise<void> {
    const action = parseCallbackData(cb.data);
    const chatId = cb.message ? String(cb.message.chat.id) : null;
    const messageId = cb.message?.message_id;
    if (!action || !chatId || messageId === undefined) {
      await this.client.answerCallbackQuery(cb.id, 'Tombol ini sudah tidak berlaku.');
      return;
    }
    const storeId = await this.repo.findStoreIdByTelegramChat(chatId);
    if (!storeId) {
      await this.client.answerCallbackQuery(cb.id, 'Chat ini belum tertaut ke toko.');
      return;
    }
    const storeRepo = this.repo.forStore(storeId);

    if (action.kind === 'ask_reject') {
      await this.client.editMessageKeyboard(chatId, messageId, this.rejectKeyboard(action.runId));
      await this.client.answerCallbackQuery(cb.id, 'Pilih alasan penolakan');
      return;
    }
    if (action.kind === 'back') {
      await this.client.editMessageKeyboard(chatId, messageId, this.decisionKeyboard(action.runId));
      await this.client.answerCallbackQuery(cb.id);
      return;
    }

    const store = await this.repo.getStoreById(storeId);
    try {
      const decided = await storeRepo.applyHitlDecision(
        action.kind === 'approve'
          ? { runId: action.runId, decision: 'APPROVE' }
          : {
              runId: action.runId,
              decision: 'REJECT',
              rejectionReason: TELEGRAM_REJECT_REASONS[action.reasonIndex],
            }
      );
      await this.client.editMessageText(chatId, messageId, buildApprovalMessage(store, decided));
      await this.client.answerCallbackQuery(
        cb.id,
        decided.status === 'REJECTED' ? 'Saran ditolak. Agen akan mengingat alasannya.' : 'Disetujui. Promo aktif di toko.'
      );
    } catch (err) {
      if (err instanceof StoreConflictError && err.code === 'ALREADY_DECIDED') {
        const current = await storeRepo.getApprovalByRunId(action.runId);
        if (current) {
          await this.client.editMessageText(chatId, messageId, buildApprovalMessage(store, current));
        }
        await this.client.answerCallbackQuery(cb.id, 'Saran ini sudah diputuskan sebelumnya.');
        return;
      }
      if (err instanceof StoreNotFoundError) {
        await this.client.answerCallbackQuery(cb.id, 'Saran tidak ditemukan untuk toko ini.');
        return;
      }
      if (err instanceof StoreConflictError) {
        await this.client.answerCallbackQuery(cb.id, err.message.slice(0, 190));
        return;
      }
      throw err;
    }
  }
}
