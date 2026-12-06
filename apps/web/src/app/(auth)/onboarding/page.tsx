'use client';

import { useOnboardingStore } from '@/stores/onboarding-store';
import { SplashStep } from '@/components/onboarding/SplashStep';
import { SlidesStep } from '@/components/onboarding/SlidesStep';

/**
 * Lightweight first-run flow: splash → one introduction screen → straight into the app.
 * Location is chosen from the home chip and sign-in happens when an action needs it.
 * The current step is persisted so an interrupted onboarding can resume.
 */
export default function OnboardingPage() {
  const step = useOnboardingStore((s) => s.step);

  switch (step) {
    case 'splash':
      return <SplashStep />;
    case 'slides':
      return <SlidesStep />;
    default:
      // Older installs may still have the removed language/location/signin steps persisted.
      return <SplashStep />;
  }
}
