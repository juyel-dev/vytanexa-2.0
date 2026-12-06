import 'server-only';
import { redirect } from 'next/navigation';
import { getAdminSession } from '@/lib/supabase/auth-verify';
import { oauthContext } from '@/lib/oauth-env';
import { loadConsent } from '@/lib/oauth-service';
import { decideAuthorization } from './actions';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Connect an AI agent — Vytanexa Admin' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SCOPE_TEXT: Record<string, { title: string; help: string }> = {
  read: { title: 'read', help: 'কিউ, কাউন্ট ও অ্যাডমিন ডেটা দেখা (ব্যক্তিগত তথ্য ছাড়া)' },
  moderate: { title: 'moderate', help: 'রিভিউ/প্রশ্ন/রিপোর্ট সরাসরি approve/reject করা' },
  propose: { title: 'propose', help: 'অ্যাকশন প্রস্তাব করা — আপনি approve না করলে কিছু চলে না (ডিফল্ট)' },
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-6 py-10">
      <div className="w-full max-w-md rounded-xl border border-admin-border bg-white p-6">{children}</div>
    </div>
  );
}

export default async function ConsentPage({ searchParams }: { searchParams: { request?: string; failed?: string } }) {
  const requestId = searchParams.request ?? '';
  if (!UUID.test(requestId)) {
    return (
      <Shell>
        <h1 className="text-admin-h1 text-neutral-900">অনুরোধ পাওয়া যায়নি</h1>
        <p className="mt-2 text-admin-body text-neutral-500">লিংকটি অবৈধ বা মেয়াদোত্তীর্ণ। এজেন্ট থেকে আবার কানেক্ট করুন।</p>
      </Shell>
    );
  }

  const session = await getAdminSession();
  if (!session) redirect(`/login?next=${encodeURIComponent(`/oauth/consent?request=${requestId}`)}`);
  if (session.role !== 'super_admin') {
    return (
      <Shell>
        <h1 className="text-admin-h1 text-neutral-900">অনুমতি নেই</h1>
        <p className="mt-2 text-admin-body text-neutral-500">শুধু super_admin একটি এজেন্টকে কানেক্ট করতে পারে।</p>
      </Shell>
    );
  }

  const ctx = oauthContext();
  const consent = ctx ? await loadConsent(ctx, requestId) : null;
  if (!consent) {
    return (
      <Shell>
        <h1 className="text-admin-h1 text-neutral-900">অনুরোধ পাওয়া যায়নি</h1>
        <p className="mt-2 text-admin-body text-neutral-500">
          মেয়াদ শেষ (১০ মিনিট), আগেই ব্যবহৃত, বা এজেন্ট API বন্ধ আছে। এজেন্ট থেকে আবার কানেক্ট করুন।
        </p>
      </Shell>
    );
  }

  return (
    <Shell>
      <h1 className="text-admin-h1 text-neutral-900">এজেন্ট কানেক্ট করবেন?</h1>
      {searchParams.failed && (
        <p className="mt-2 text-admin-body text-emergency-600">কাজটি সম্পন্ন হয়নি। পাতাটি রিফ্রেশ করে আবার চেষ্টা করুন।</p>
      )}
      <dl className="mt-4 space-y-2 text-admin-body">
        <div>
          <dt className="text-admin-small text-neutral-500">ক্লায়েন্টের নাম (নিজে দেওয়া, যাচাই করা নয়)</dt>
          <dd className="font-semibold text-neutral-900 break-words">{consent.clientName}</dd>
        </div>
        <div>
          <dt className="text-admin-small text-neutral-500">ফিরে যাবে এই ঠিকানায়</dt>
          <dd className="font-mono text-neutral-900 break-all">{consent.redirectHost}</dd>
        </div>
      </dl>
      <p className="mt-3 text-admin-small text-neutral-500">
        চেনেন না? <strong>Deny</strong> চাপুন। approve করলে Agent Access পাতায় একটি কানেকশন তৈরি হবে — সেখান থেকে যেকোনো সময় revoke করতে পারবেন;
        প্রতিটি অপারেশন আলাদাভাবে allow/approve/deny নিয়ন্ত্রিত।
      </p>

      <form action={decideAuthorization} className="mt-4 flex flex-col gap-3">
        <input type="hidden" name="request" value={consent.requestId} />
        <input type="hidden" name="nonce" value={consent.nonce} />
        <fieldset className="flex flex-col gap-2">
          <legend className="text-admin-h3 text-neutral-700">অনুমতি</legend>
          {consent.scopes.map((s) => (
            <label key={s} className="flex items-start gap-2 text-admin-body">
              <input type="checkbox" name="scope" value={s} defaultChecked className="mt-1" />
              <span>
                <span className="font-mono font-semibold">{SCOPE_TEXT[s]?.title ?? s}</span>
                <span className="block text-admin-small text-neutral-500">{SCOPE_TEXT[s]?.help}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <div className="flex gap-3">
          <button
            type="submit"
            name="decision"
            value="approve"
            className="h-11 flex-1 rounded-md bg-brand-600 text-admin-body font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            Approve
          </button>
          <button
            type="submit"
            name="decision"
            value="deny"
            className="h-11 flex-1 rounded-md border border-admin-border text-admin-body font-semibold text-neutral-700"
          >
            Deny
          </button>
        </div>
      </form>
      <p className="mt-3 text-admin-small text-neutral-400">{session.name} হিসেবে সাইন ইন করা আছে।</p>
    </Shell>
  );
}
