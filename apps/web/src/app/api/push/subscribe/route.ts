import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';

/**
 * POST /api/push/subscribe — register (or refresh) this device for FCM / Web Push.
 * Accepts either an FCM token, a standard Web Push subscription, or both.
 */
const schema = z
  .object({
    fcmToken: z.string().min(16).max(500).optional(),
    subscription: z
      .object({
        endpoint: z.string().url().max(2048).startsWith('https://'),
        keys: z.object({
          p256dh: z.string().min(20).max(256),
          auth: z.string().min(8).max(128),
        }),
      })
      .optional(),
    locale: z.enum(['bn', 'en', 'hi']).optional(),
  })
  .refine((v) => Boolean(v.fcmToken || v.subscription), {
    message: 'fcmToken or subscription required',
  });

export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'invalid_subscription' }, { status: 400 });

  const { fcmToken, subscription, locale } = parsed.data;
  const endpoint =
    subscription?.endpoint ?? `https://fcm.googleapis.com/fcm/send/${fcmToken}`;
  const supabase = createClient();
  const { data, error } = await supabase.rpc('register_push_subscription', {
    p_endpoint: endpoint,
    p_fcm_token: fcmToken ?? endpoint,
    p_p256dh: subscription?.keys.p256dh ?? '',
    p_auth: subscription?.keys.auth ?? '',
    p_locale: locale,
    p_user_agent: request.headers.get('user-agent') ?? undefined,
  } as never);

  if (error) {
    console.error('register_push_subscription failed:', error.message);
    return NextResponse.json({ error: 'server_error' }, { status: 500 });
  }
  if (data === 'rate_limited') return NextResponse.json({ error: 'rate_limited' }, { status: 429 });
  if (data !== 'ok') return NextResponse.json({ error: data }, { status: 400 });
  return NextResponse.json({ success: true });
}
