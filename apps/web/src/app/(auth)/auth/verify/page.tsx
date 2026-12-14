'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function VerifyRedirectContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnUrl = searchParams.get('returnUrl') ?? '/';

  useEffect(() => {
    router.replace(`/auth/login?returnUrl=${encodeURIComponent(returnUrl)}`);
  }, [router, returnUrl]);

  return null;
}

/**
 * Phone OTP is disabled on the Spark plan (Google Sign-In only).
 * Preserve the route as a clean redirect back to `/auth/login`.
 */
export default function VerifyPage() {
  return (
    <Suspense fallback={null}>
      <VerifyRedirectContent />
    </Suspense>
  );
}
