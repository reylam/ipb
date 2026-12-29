/**
 * Daftarkan webhook bot untuk produksi.
 *
 *   npm run telegram:webhook -- --url https://api-nalaris.vercel.app
 *
 * Telegram akan mengirim update ke <url>/api/telegram/webhook dengan header secret yang sama
 * dengan TELEGRAM_WEBHOOK_SECRET.
 */
import 'dotenv/config';
import { readTelegramConfig, TelegramClient } from '../lib/telegram.js';
import { TELEGRAM_BOT_COMMANDS } from '../services/telegramBotService.js';

async function main() {
  const config = readTelegramConfig();
  if (!config?.webhookSecret) {
    console.error('Isi TELEGRAM_BOT_TOKEN dan TELEGRAM_WEBHOOK_SECRET di be/.env terlebih dahulu.');
    process.exit(1);
  }
  const idx = process.argv.indexOf('--url');
  const base = idx >= 0 ? process.argv[idx + 1] : undefined;
  if (!base || !/^https:\/\//.test(base)) {
    console.error('Gunakan: npm run telegram:webhook -- --url https://alamat-api-anda');
    process.exit(1);
  }
  const url = `${base.replace(/\/+$/, '')}/api/telegram/webhook`;
  const client = new TelegramClient(config);
  await client.call('setWebhook', {
    url,
    secret_token: config.webhookSecret,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: true,
  });
  await client.call('setMyCommands', { commands: TELEGRAM_BOT_COMMANDS });
  const info = await client.call<{ url: string; pending_update_count: number; last_error_message?: string }>(
    'getWebhookInfo'
  );
  console.log(`Webhook terpasang: ${info.url}`);
  if (info.last_error_message) console.log(`Error terakhir dari Telegram: ${info.last_error_message}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
