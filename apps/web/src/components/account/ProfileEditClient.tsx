'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check } from 'lucide-react';
import { useT } from '@vytanexa/i18n/client';
import { BTN_PRIMARY, FIELD, Field, Notice } from '@/components/auth/ui';
import { useLocalizedField } from '@/lib/i18n-client';
import { publicDisplayName } from '@/lib/public-name';
import { UserAvatar } from '@/components/shared/UserAvatar';
import type { Json } from '@vytanexa/database';

type District = { id: string; slug: string; name_translations: Json };

/**
 * Profile Edit — VYTANEXA-BLUEPRINT.md § S17 "Profile Edit
 * (`/account/profile`)". Phone is read-only (see `/api/account/
 * profile`'s comment for why — changing it needs a real OTP
 * re-verification flow that isn't built yet). Toast-style save
 * confirmation per spec ("field validation, toast confirmation on
 * save") — implemented here as an inline success message rather than
 * a separate toast component, since this app has no shared toast
 * system yet.
 */
export function ProfileEditClient({
  initialName,
  phone,
  initialEmail,
  initialLocationId,
  districts,
  avatarUrl,
}: {
  initialName: string | null;
  phone: string | null;
  initialEmail: string | null;
  initialLocationId: string | null;
  districts: District[];
  avatarUrl: string | null;
}) {
  const t = useT('account.profile');
  const tc = useT('common');
  const localize = useLocalizedField();
  const router = useRouter();
  const [name, setName] = useState(initialName ?? '');
  const [email, setEmail] = useState(initialEmail ?? '');
  const [locationId, setLocationId] = useState(initialLocationId ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const publicName = publicDisplayName(name);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);
    // try/catch: a network error left `saving` true forever (button stuck
    // on "saving…") and a non-JSON error body threw on `res.json()`.
    let res: Response;
    try {
      res = await fetch('/api/account/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name,
          email: email.trim() || null,
          default_location_id: locationId || null,
        }),
      });
    } catch {
      setSaving(false);
      setError(t('updateFailed'));
      return;
    }
    setSaving(false);
    if (!res.ok) {
      const json = await res.json().catch(() => null);
      setError(json?.error ?? t('updateFailed'));
      return;
    }
    setSaved(true);
    router.refresh();
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <form
      className="flex flex-col gap-5 px-4 py-6"
      onSubmit={(e) => {
        e.preventDefault();
        void handleSave();
      }}
    >
      <div className="flex items-center gap-3">
        <UserAvatar src={avatarUrl} name={name} className="h-16 w-16 text-[24px]" />
        <p className="min-w-0 truncate text-[17px] font-bold text-neutral-900">{name.trim() || phone || email}</p>
      </div>

      <Field label={tc('yourName')} htmlFor="pf-name" hint={publicName ? `${t('publicNameLabel')}: ${publicName}. ${t('publicNameHint')}` : t('publicNameHint')}>
        <input id="pf-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} autoComplete="name" className={FIELD} />
      </Field>

      <Field label={t('phoneLabel')} htmlFor="pf-phone" hint={t('phoneReadonlyNotice')}>
        <input id="pf-phone" value={phone ?? ''} disabled className={FIELD} />
      </Field>

      <Field label={t('emailLabel')} htmlFor="pf-email">
        <input id="pf-email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={255} type="email" autoComplete="email" className={FIELD} />
      </Field>

      <Field label={t('locationLabel')} htmlFor="pf-location">
        <select id="pf-location" value={locationId} onChange={(e) => setLocationId(e.target.value)} className={`${FIELD} appearance-auto`}>
          <option value="">{tc('select')}</option>
          {districts.map((d) => (
            <option key={d.id} value={d.id}>
              {localize(d.name_translations)}
            </option>
          ))}
        </select>
      </Field>

      <div aria-live="polite" className="empty:hidden">
        {error && <Notice>{error}</Notice>}
        {saved && <p className="flex items-center gap-2 text-[14px] font-semibold text-life-700"><Check className="h-4 w-4" aria-hidden />{t('saved')}</p>}
      </div>

      <button type="submit" disabled={saving || name.trim().length < 2} className={BTN_PRIMARY}>
        {saving ? t('saving') : tc('save')}
      </button>
    </form>
  );
}
