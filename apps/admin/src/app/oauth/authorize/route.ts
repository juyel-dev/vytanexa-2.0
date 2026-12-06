import 'server-only';
import { NextResponse } from 'next/server';
import { oauthContext } from '@/lib/oauth-env';
import { beginAuthorization } from '@/lib/oauth-service';

export const dynamic = 'force-dynamic';

const page = (message: string, status: number) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Authorization error</title>` +
      `<body style="font-family:system-ui;max-width:32rem;margin:4rem auto;padding:0 1rem"><h1>Authorization error</h1><p>${message.replace(/[<>&]/g, '')}</p></body>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-frame-options': 'DENY' } }
  );

/**
 * Validates the request, stores it, and hands the browser to the consent page.
 * Untrusted client/redirect problems get an error page — never a redirect to an unverified URI.
 */
export async function GET(request: Request) {
  const ctx = oauthContext();
  if (!ctx) return page('The agent API is disabled.', 503);
  try {
    const result = await beginAuthorization(ctx, new URL(request.url).searchParams);
    if (result.kind === 'page_error') return page(result.message, 400);
    if (result.kind === 'redirect') return NextResponse.redirect(result.url, 302);
    return NextResponse.redirect(`${ctx.issuer}/oauth/consent?request=${result.requestId}`, 302);
  } catch (e) {
    console.error('[oauth] authorize failed:', e instanceof Error ? e.message : e);
    return page('Something went wrong. Try again.', 500);
  }
}
