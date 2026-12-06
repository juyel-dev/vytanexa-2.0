import { redirect } from 'next/navigation';

/** Backwards-compatible URL: preferences now have their own canonical route. */
export default function SettingsRedirect() {
  redirect('/preferences');
}
