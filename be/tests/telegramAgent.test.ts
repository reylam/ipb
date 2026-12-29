import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { clearModelCooldowns } from '../src/agent/orchestrator.js';
import type { TelegramConfig } from '../src/lib/telegram.js';
import { InMemoryStoreRepository } from '../src/repositories/inMemoryRepository.js';
import { parseCallbackData } from '../src/services/telegramBotService.js';

interface SentCall {
  method: string;
  body: Record<string, any>;
}

function fakeTelegram(files: Record<string, string> = {}) {
  const calls: SentCall[] = [];
  let messageId = 100;
  const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
    const urlStr = String(url);
    if (urlStr.includes('/file/bot')) {
      const filePath = urlStr.split('/file/bot')[1]!.split('/').slice(1).join('/');
      return new Response(files[filePath] ?? '', {
        status: filePath in files ? 200 : 404,
        headers: { 'Content-Type': 'text/csv' },
      });
    }
    const method = urlStr.split('/').pop()!;
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push({ method, body });
    let result: unknown = true;
    if (method === 'getMe') result = { id: 1, username: 'nalaris_uji_bot' };
    if (method === 'getFile') {
      const filePath = `${body.file_id}.csv`;
      const content = files[filePath] ?? '';
      result = { file_id: body.file_id, file_path: filePath, file_size: Buffer.byteLength(content, 'utf8') };
    }
    if (method === 'sendMessage') {
      messageId += 1;
      result = { message_id: messageId, chat: { id: body.chat_id, type: 'private' } };
    }
    return new Response(JSON.stringify({ ok: true, result }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  return { calls, fetchImpl, sent: () => calls.filter((c) => c.method === 'sendMessage') };
}

const CONFIG: TelegramConfig = {
  botToken: '123456:TEST',
  botUsername: null,
  webhookSecret: 'rahasia-webhook',
  appBaseUrl: 'https://nalaris.contoh.id',
};
const OWNER_CHAT = 555001;

function update(body: Record<string, unknown>) {
  return { update_id: Math.floor(Math.random() * 1e9), ...body };
}
function textMessage(text: string, chatId = OWNER_CHAT, type = 'private') {
  return update({
    message: { message_id: 1, chat: { id: chatId, type }, from: { id: chatId, username: 'pemilik' }, text },
  });
}
function callback(data: string, chatId = OWNER_CHAT, messageId = 101) {
  return update({
    callback_query: {
      id: `cb-${Math.random()}`,
      from: { id: chatId, username: 'pemilik' },
      data,
      message: { message_id: messageId, chat: { id: chatId, type: 'private' } },
    },
  });
}

describe('Agen proaktif + Telegram HITL', () => {
  let repo: InMemoryStoreRepository;
  let tg: ReturnType<typeof fakeTelegram>;
  let app: ReturnType<typeof createApp>;

  const hook = (body: unknown, secret = CONFIG.webhookSecret!) =>
    request(app).post('/api/telegram/webhook').set('X-Telegram-Bot-Api-Secret-Token', secret).send(body as object);

  async function linkOwnerChat() {
    const link = await request(app).post('/api/notifications/telegram/link').expect(200);
    const token = /start=([A-Za-z0-9_-]+)$/.exec(link.body.deep_link)![1]!;
    await hook(textMessage(`/start ${token}`)).expect(200);
    return token;
  }

  async function proposeOverstock() {
    await request(app).post('/api/presets/mode_2_overstock/load').send({ clear_feedback_memory: true }).expect(200);
    const sweep = await request(app).post('/api/agent/sweep').expect(200);
    return sweep.body as { status: string; run_id: string; notified: boolean };
  }

  beforeEach(() => {
    clearModelCooldowns();
    repo = new InMemoryStoreRepository();
    tg = fakeTelegram();
    app = createApp({
      repo,
      orchestratorOptions: { geminiClient: null },
      telegram: CONFIG,
      telegramFetch: tg.fetchImpl,
      cronSecret: 'rahasia-cron',
    });
  });

  it('fitur nonaktif dengan rapi saat token bot kosong', async () => {
    const off = createApp({ repo, orchestratorOptions: { geminiClient: null }, telegram: null, cronSecret: null });
    const status = await request(off).get('/api/notifications/telegram').expect(200);
    expect(status.body).toMatchObject({ configured: false, linked: false });
    await request(off).post('/api/notifications/telegram/link').expect(503);
    await request(off).post('/api/telegram/webhook').send({ update_id: 1 }).expect(404);
    await request(off).get('/api/cron/agent-sweep').expect(404);
    // Pengecekan agen tetap berjalan untuk web walau Telegram mati.
    await request(off).post('/api/presets/mode_2_overstock/load').send({ clear_feedback_memory: true }).expect(200);
    const sweep = await request(off).post('/api/agent/sweep').expect(200);
    expect(sweep.body.status).toBe('PROPOSED');
    expect(sweep.body.notified).toBe(false);
  });

  it('menautkan chat pribadi lewat token sekali pakai dan menolak secret webhook yang salah', async () => {
    const link = await request(app).post('/api/notifications/telegram/link').expect(200);
    expect(link.body.deep_link).toMatch(/^https:\/\/t\.me\/nalaris_uji_bot\?start=[A-Za-z0-9_-]{20,}$/);
    const token = /start=(.+)$/.exec(link.body.deep_link)![1]!;

    await hook(textMessage(`/start ${token}`), 'secret-palsu').expect(401);
    await hook(textMessage(`/start ${token}`, -100777, 'group')).expect(200);
    expect((await request(app).get('/api/notifications/telegram')).body.linked).toBe(false);

    await hook(textMessage(`/start ${token}`)).expect(200);
    const status = await request(app).get('/api/notifications/telegram').expect(200);
    expect(status.body).toMatchObject({ configured: true, linked: true, telegram_username: 'pemilik' });
    expect(tg.sent().at(-1)!.body.text).toContain('Terhubung dengan');
    expect(tg.sent().at(-1)!.body.text).toContain('/help');

    // /start ulang tanpa token & /help tetap menampilkan daftar perintah untuk chat yang sudah tertaut.
    await hook(textMessage('/start')).expect(200);
    expect(tg.sent().at(-1)!.body.text).toContain('sudah terhubung');
    expect(tg.sent().at(-1)!.body.text).toContain('/cek');
    await hook(textMessage('/help')).expect(200);
    expect(tg.sent().at(-1)!.body.text).toContain('Perintah yang tersedia');

    // Token yang sama tidak bisa dipakai chat lain.
    await hook(textMessage(`/start ${token}`, 999)).expect(200);
    expect(tg.sent().at(-1)!.body.text).toContain('kedaluwarsa');
    expect(await repo.findStoreIdByTelegramChat('999')).toBeNull();
  });

  it('agen mengirim saran ke Telegram dan tombol Setujui mengaktifkan promo tepat sekali', async () => {
    await linkOwnerChat();
    const sweep = await proposeOverstock();
    expect(sweep.status).toBe('PROPOSED');
    expect(sweep.notified).toBe(true);

    const msg = tg.sent().at(-1)!;
    expect(msg.body.chat_id).toBe(String(OWNER_CHAT));
    expect(msg.body.text).toContain('Saran agen untuk');
    expect(msg.body.text).toContain('Keamanan margin per kanal');
    expect(msg.body.text).toContain('ShopeeFood');
    expect(msg.body.text).not.toContain(String.fromCharCode(0x2014)); // tanpa tanda pisah panjang
    const buttons = msg.body.reply_markup.inline_keyboard.flat();
    expect(buttons.map((b: { text: string }) => b.text)).toEqual(['Setujui', 'Tolak', 'Ubah kuota di web']);
    expect(buttons[2].url).toBe(`https://nalaris.contoh.id/agent/${sweep.run_id}`);

    // Pengecekan berikutnya tidak membuat saran ganda selama masih menunggu keputusan.
    expect((await request(app).post('/api/agent/sweep').expect(200)).body.status).toBe('PENDING_EXISTS');

    // Chat lain yang tidak tertaut tidak bisa memutuskan.
    await hook(callback(`d:A:${sweep.run_id}`, 424242)).expect(200);
    expect((await request(app).get(`/api/agent/runs/${sweep.run_id}`)).body.approval.status).toBe('PENDING_APPROVAL');

    await hook(callback(`d:A:${sweep.run_id}`)).expect(200);
    const run = await request(app).get(`/api/agent/runs/${sweep.run_id}`).expect(200);
    expect(run.body.approval.status).toBe('APPROVED');
    const edited = tg.calls.filter((c) => c.method === 'editMessageText').at(-1)!;
    expect(edited.body.text).toContain('Status: Disetujui');
    expect(edited.body.reply_markup.inline_keyboard).toEqual([]);

    const shop = await request(app).get('/api/storefront/config?simHour=15').expect(200);
    expect(shop.body.active_upsells.length).toBeGreaterThan(0);

    // Klik ulang di Telegram dan keputusan dari web sama-sama ditolak.
    await hook(callback(`d:A:${sweep.run_id}`)).expect(200);
    expect(tg.calls.filter((c) => c.method === 'answerCallbackQuery').at(-1)!.body.text).toContain('sudah diputuskan');
    const web = await request(app)
      .post(`/api/agent/runs/${sweep.run_id}/decision`)
      .send({ decision: 'REJECT', rejection_reason: 'Terlambat' })
      .expect(409);
    expect(web.body.error.code).toBe('ALREADY_DECIDED');
  });

  it('tombol Tolak meminta alasan dan alasan tersimpan sebagai memori agen', async () => {
    await linkOwnerChat();
    const sweep = await proposeOverstock();

    await hook(callback(`d:R:${sweep.run_id}`)).expect(200);
    const reasons = tg.calls.filter((c) => c.method === 'editMessageReplyMarkup').at(-1)!;
    expect(reasons.body.reply_markup.inline_keyboard.flat().map((b: { text: string }) => b.text)).toContain('Kembali');

    await hook(callback(`d:N:${sweep.run_id}:1`)).expect(200);
    const run = await request(app).get(`/api/agent/runs/${sweep.run_id}`).expect(200);
    expect(run.body.approval.status).toBe('REJECTED');
    expect(run.body.approval.rejection_reason).toBe('Stok fisik berbeda dengan catatan sistem');
    expect(await repo.getRecentRejectionReasons(1)).toEqual(['Stok fisik berbeda dengan catatan sistem']);
  });

  it('keputusan dari web dikabarkan ke Telegram dan /status menampilkan saran tertunda', async () => {
    await linkOwnerChat();
    const sweep = await proposeOverstock();

    const before = tg.sent().length;
    await hook(textMessage('/status')).expect(200);
    expect(tg.sent().length).toBe(before + 1);
    expect(tg.sent().at(-1)!.body.reply_markup.inline_keyboard[0][0].callback_data).toBe(`d:A:${sweep.run_id}`);

    await request(app).post(`/api/agent/runs/${sweep.run_id}/decision`).send({ decision: 'APPROVE' }).expect(200);
    expect(tg.sent().at(-1)!.body.text).toContain('disetujui lewat web');
  });

  it('endpoint cron hanya bisa dipanggil dengan secret dan memeriksa semua toko', async () => {
    await request(app).get('/api/cron/agent-sweep').expect(401);
    await request(app).get('/api/cron/agent-sweep').set('Authorization', 'Bearer salah').expect(401);
    await request(app).post('/api/presets/mode_2_overstock/load').send({ clear_feedback_memory: true }).expect(200);
    const res = await request(app).get('/api/cron/agent-sweep').set('Authorization', 'Bearer rahasia-cron').expect(200);
    expect(res.body.checked).toBeGreaterThanOrEqual(1);
    expect(res.body.proposed).toBe(1);
  });

  it('memprioritaskan margin tergerus dan tidak mengirim saran tanpa aksi', async () => {
    await linkOwnerChat();
    await request(app).post('/api/presets/mode_1_cost_spike/load').send({ clear_feedback_memory: true }).expect(200);
    const sweep = await request(app).post('/api/agent/sweep').expect(200);
    expect(sweep.body.status).toBe('PROPOSED');
    expect(sweep.body.anomaly_title).toContain('Margin');

    // Kondisi normal: surplus tanpa pasangan upsell yang layak tidak dikirim ke Telegram.
    await request(app).post('/api/presets/baseline_reset/load').send({ clear_feedback_memory: true }).expect(200);
    const sentBefore = tg.sent().length;
    const quiet = await request(app).post('/api/agent/sweep').expect(200);
    expect(quiet.body.status).toBe('NO_PROPOSAL');
    expect(tg.sent().length).toBe(sentBefore);
    const closed = await request(app).get(`/api/agent/runs/${quiet.body.run_id}`).expect(200);
    expect(closed.body.status).toBe('COMPLETED_READONLY');

    // Masalah yang sama tidak diperiksa ulang dalam 20 jam (tidak menumpuk run).
    const runsBefore = (await request(app).get('/api/agent/runs')).body.runs.length;
    const again = await request(app).post('/api/agent/sweep').expect(200);
    expect(['ALREADY_CHECKED', 'NO_PROPOSAL']).toContain(again.body.status);
    const runsAfter = (await request(app).get('/api/agent/runs')).body.runs.length;
    expect(runsAfter - runsBefore).toBeLessThanOrEqual(2);
    const third = await request(app).post('/api/agent/sweep').expect(200);
    expect(third.body.status).toBe('ALREADY_CHECKED');
  });

  it('mengimpor file CSV kasir (Moka/ShopeeFood/GoFood) langsung lewat chat Telegram dan menolak file non-CSV', async () => {
    const firstMenu = (await repo.getMenus())[0]!;
    const mokaCsv = [
      'Receipt Number,Items,Quantity,Date,Time,Sales Type',
      `TG-MOKA-001,"${firstMenu.name}",2,28/12/2026,10:15,ShopeeFood`,
      `TG-MOKA-002,"${firstMenu.name}",1,28/12/2026,11:20,GoFood`,
    ].join('\n');
    tg = fakeTelegram({ 'doc-moka.csv': mokaCsv });
    app = createApp({
      repo,
      orchestratorOptions: { geminiClient: null },
      telegram: CONFIG,
      telegramFetch: tg.fetchImpl,
      cronSecret: 'rahasia-cron',
    });
    await linkOwnerChat();

    // File bukan CSV ditolak dengan sopan.
    await hook(
      update({
        message: {
          message_id: 2,
          chat: { id: OWNER_CHAT, type: 'private' },
          document: { file_id: 'doc-pdf', file_name: 'laporan.pdf', mime_type: 'application/pdf', file_size: 1200 },
        },
      })
    ).expect(200);
    expect(tg.sent().at(-1)!.body.text).toContain('Format file belum didukung');

    // File CSV Moka berhasil diimpor dan melaporkan kanal ShopeeFood & GoFood.
    const ordersBefore = (await repo.getOrders()).length;
    await hook(
      update({
        message: {
          message_id: 3,
          chat: { id: OWNER_CHAT, type: 'private' },
          document: { file_id: 'doc-moka', file_name: 'penjualan-moka.csv', mime_type: 'text/csv', file_size: mokaCsv.length },
        },
      })
    ).expect(200);

    expect((await repo.getOrders()).length).toBe(ordersBefore + 2);
    const summaryMsg = tg.sent().find((c) => c.body.text.includes('Impor transaksi POS selesai'));
    expect(summaryMsg).toBeDefined();
    expect(summaryMsg!.body.text).toContain('Moka POS');
    expect(summaryMsg!.body.text).toContain('ShopeeFood (1)');
    expect(summaryMsg!.body.text).toContain('GoFood (1)');
  });

  it('data tombol yang rusak atau dimanipulasi diabaikan', () => {
    expect(parseCallbackData('d:A:run_00001')).toEqual({ kind: 'approve', runId: 'run_00001' });
    expect(parseCallbackData('d:N:run_00001:2')).toEqual({ kind: 'reject', runId: 'run_00001', reasonIndex: 2 });
    expect(parseCallbackData('d:N:run_00001:7')).toBeNull();
    expect(parseCallbackData('d:A:../../x')).toBeNull();
    expect(parseCallbackData('x:A:run')).toBeNull();
    expect(parseCallbackData(undefined)).toBeNull();
  });
});
