/**
 * Klien minimal Telegram Bot API (tanpa dependensi tambahan).
 * Semua panggilan memakai timeout agar webhook dan cron tidak menggantung di serverless.
 */

export interface TelegramConfig {
  botToken: string;
  /** Username bot tanpa "@", untuk tautan t.me. Bila kosong, diambil lewat getMe. */
  botUsername: string | null;
  /** Nilai header X-Telegram-Bot-Api-Secret-Token yang wajib dikirim Telegram ke webhook. */
  webhookSecret: string | null;
  /** URL web Nalaris (https) untuk tombol "Buka di web". */
  appBaseUrl: string | null;
}

export function readTelegramConfig(env: NodeJS.ProcessEnv = process.env): TelegramConfig | null {
  const botToken = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!botToken) return null;
  const username = env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@/, '') || null;
  const secret = env.TELEGRAM_WEBHOOK_SECRET?.trim() || null;
  const appBaseUrl = env.APP_BASE_URL?.trim().replace(/\/+$/, '') || null;
  return { botToken, botUsername: username, webhookSecret: secret, appBaseUrl };
}

export interface TelegramUser {
  id: number;
  username?: string;
  first_name?: string;
}

export interface TelegramChat {
  id: number;
  type: 'private' | 'group' | 'supergroup' | 'channel';
}

export interface TelegramMessage {
  message_id: number;
  chat: TelegramChat;
  from?: TelegramUser;
  text?: string;
}

export interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  data?: string;
  message?: TelegramMessage;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

export interface InlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export type InlineKeyboard = InlineButton[][];

const REQUEST_TIMEOUT_MS = 8000;

export class TelegramApiError extends Error {
  constructor(
    public readonly method: string,
    public readonly description: string
  ) {
    super(`Telegram ${method} gagal: ${description}`);
    this.name = 'TelegramApiError';
  }
}

export class TelegramClient {
  private cachedUsername: string | null;

  constructor(
    private readonly config: TelegramConfig,
    private readonly fetchImpl: typeof fetch = fetch
  ) {
    this.cachedUsername = config.botUsername;
  }

  async call<T = unknown>(method: string, payload: Record<string, unknown> = {}): Promise<T> {
    const res = await this.fetchImpl(
      `https://api.telegram.org/bot${this.config.botToken}/${method}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      }
    );
    const body = (await res.json().catch(() => null)) as
      | { ok: boolean; result?: T; description?: string }
      | null;
    if (!res.ok || !body?.ok) {
      throw new TelegramApiError(method, body?.description ?? `HTTP ${res.status}`);
    }
    return body.result as T;
  }

  sendMessage(chatId: string | number, text: string, keyboard?: InlineKeyboard) {
    return this.call<TelegramMessage>('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
    });
  }

  editMessageText(chatId: string | number, messageId: number, text: string, keyboard?: InlineKeyboard) {
    return this.call('editMessageText', {
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: keyboard ?? [] },
    });
  }

  editMessageKeyboard(chatId: string | number, messageId: number, keyboard: InlineKeyboard) {
    return this.call('editMessageReplyMarkup', {
      chat_id: chatId,
      message_id: messageId,
      reply_markup: { inline_keyboard: keyboard },
    });
  }

  answerCallbackQuery(callbackQueryId: string, text?: string) {
    return this.call('answerCallbackQuery', {
      callback_query_id: callbackQueryId,
      ...(text ? { text } : {}),
    });
  }

  async getBotUsername(): Promise<string> {
    if (this.cachedUsername) return this.cachedUsername;
    const me = await this.call<TelegramUser>('getMe');
    this.cachedUsername = me.username ?? '';
    return this.cachedUsername;
  }
}

export function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Telegram menolak tombol URL ke localhost, jadi tombol web hanya dipasang untuk alamat publik. */
export function isPublicWebUrl(url: string | null): url is string {
  if (!url) return false;
  try {
    const u = new URL(url);
    return (
      (u.protocol === 'https:' || u.protocol === 'http:') &&
      !['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(u.hostname)
    );
  } catch {
    return false;
  }
}
