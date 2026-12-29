/**
 * Mode pengembangan lokal: ambil update dari Telegram (long polling) lalu teruskan ke webhook
 * API lokal, sehingga bot bisa dicoba tanpa URL publik / ngrok.
 *
 *   npm run telegram:poll                    (API default http://localhost:PORT)
 *   npm run telegram:poll -- --hapus-webhook (bila bot sebelumnya memakai webhook produksi)
 */
import 'dotenv/config';
import { readTelegramConfig, TelegramClient, type TelegramUpdate } from '../lib/telegram.js';
import { TELEGRAM_BOT_COMMANDS } from '../services/telegramBotService.js';

async function main() {
  const config = readTelegramConfig();
  if (!config) {
    console.error('TELEGRAM_BOT_TOKEN belum diatur di be/.env. Buat bot lewat @BotFather lalu isi tokennya.');
    process.exit(1);
  }
  if (!config.webhookSecret) {
    console.error('TELEGRAM_WEBHOOK_SECRET belum diatur di be/.env (isi string acak, minimal 16 karakter).');
    process.exit(1);
  }
  const apiBase = (process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 4000}`).replace(/\/+$/, '');
  const client = new TelegramClient(config);

  const info = await client.call<{ url: string }>('getWebhookInfo');
  if (info.url) {
    if (!process.argv.includes('--hapus-webhook')) {
      console.error(
        `Bot masih memakai webhook (${new URL(info.url).host}). Mode polling tidak bisa berjalan bersamaan.\n` +
          'Jalankan ulang dengan --hapus-webhook bila memang ingin beralih ke mode lokal.'
      );
      process.exit(1);
    }
    await client.call('deleteWebhook');
    console.log('Webhook dihapus. Daftarkan lagi dengan npm run telegram:webhook saat kembali ke produksi.');
  }
  await client.call('setMyCommands', { commands: TELEGRAM_BOT_COMMANDS });
  const username = await client.getBotUsername();
  console.log(`Bot @${username} aktif (mode polling). Update diteruskan ke ${apiBase}/api/telegram/webhook`);

  let offset = 0;
  for (;;) {
    let updates: TelegramUpdate[] = [];
    try {
      // getUpdates menahan koneksi hingga 25 detik; client memakai timeout 8 detik, jadi pakai fetch langsung.
      const res = await fetch(`https://api.telegram.org/bot${config.botToken}/getUpdates`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ offset, timeout: 25, allowed_updates: ['message', 'callback_query'] }),
        signal: AbortSignal.timeout(35_000),
      });
      const body = (await res.json()) as { ok: boolean; result?: TelegramUpdate[]; description?: string };
      if (!body.ok) throw new Error(body.description ?? `HTTP ${res.status}`);
      updates = body.result ?? [];
    } catch (err) {
      console.warn('Gagal mengambil update, mencoba lagi:', (err as Error).message);
      await new Promise((r) => setTimeout(r, 3000));
      continue;
    }
    for (const update of updates) {
      offset = update.update_id + 1;
      const label = update.callback_query
        ? `tombol ${update.callback_query.data}`
        : update.message?.document
          ? `file ${update.message.document.file_name ?? 'dokumen'}`
          : update.message?.text ?? 'update';
      try {
        const res = await fetch(`${apiBase}/api/telegram/webhook`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Telegram-Bot-Api-Secret-Token': config.webhookSecret,
          },
          body: JSON.stringify(update),
        });
        console.log(`${new Date().toLocaleTimeString('id-ID')}  ${label}  ->  ${res.status}`);
      } catch (err) {
        console.warn(`Gagal meneruskan ${label} ke API lokal:`, (err as Error).message);
      }
    }
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
