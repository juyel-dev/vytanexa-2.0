/**
 * Optional approval notifications. Env-driven and fail-safe: with no
 * TELEGRAM_BOT_TOKEN / TELEGRAM_CHAT_ID it does nothing, and it never throws
 * or delays an agent request for more than a few seconds.
 *
 * Approving still happens only inside the admin UI (cookie session); the
 * message carries a link, never an approve button.
 */
import 'server-only';
import { approvalsUrl, formatPendingMessage, type PendingNotice } from '@/lib/notify-format';

const TIMEOUT_MS = 3000;

/** Low-level send; returns false when not configured or on any failure. */
export async function sendTelegram(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chatId = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chatId) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) console.error('[notify] telegram HTTP', res.status);
    return res.ok;
  } catch (e) {
    // Never log the URL (it contains the bot token).
    console.error('[notify] telegram failed:', (e as Error)?.name ?? 'error');
    return false;
  }
}

export function approvalsLink(): string | null {
  return approvalsUrl(process.env.NOTIFY_BASE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL);
}

export async function notifyPending(notice: PendingNotice): Promise<void> {
  await sendTelegram(formatPendingMessage(notice, approvalsLink()));
}
