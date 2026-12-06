'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useT } from '@vytanexa/i18n/client';
import { BottomSheet } from '@/components/ui/BottomSheet';
import type { ChamberPhoto } from '@/lib/chamber-photos';

/**
 * Up to three recognition photos (signboard, entrance, waiting area) for one chamber. A tap opens the
 * photo larger. Renders nothing when the chamber has no photos, so existing layouts are unchanged.
 */
export function ChamberPhotoStrip({ photos, chamberName }: { photos: ChamberPhoto[]; chamberName: string }) {
  const t = useT('doctor.chambers.photos');
  const [open, setOpen] = useState<ChamberPhoto | null>(null);
  if (photos.length === 0) return null;

  const kindLabel = (kind: ChamberPhoto['kind']) => t(`kind.${kind}` as Parameters<typeof t>[0]);
  const alt = (p: ChamberPhoto) => t('alt', { name: chamberName, kind: kindLabel(p.kind) });

  return (
    <div className="mt-3">
      <p className="text-[12px] font-semibold text-neutral-700">{t('label')}</p>
      <ul className="mt-1.5 flex gap-2 overflow-x-auto pb-1">
        {photos.map((p) => (
          <li key={p.id} className="shrink-0">
            <button
              type="button"
              onClick={() => setOpen(p)}
              aria-label={t('open', { kind: kindLabel(p.kind) })}
              className="block text-left"
            >
              <Image
                src={p.url}
                alt={alt(p)}
                width={112}
                height={84}
                sizes="112px"
                loading="lazy"
                className="h-[84px] w-[112px] rounded-lg border border-neutral-200 object-cover"
              />
              <span className="mt-1 block max-w-[112px] truncate text-[11px] text-neutral-500">{kindLabel(p.kind)}</span>
            </button>
          </li>
        ))}
      </ul>

      <BottomSheet open={open !== null} onClose={() => setOpen(null)} title={open ? kindLabel(open.kind) : undefined}>
        {open && (
          <div className="p-3">
            <Image
              src={open.url}
              alt={alt(open)}
              width={1200}
              height={900}
              sizes="(max-width: 480px) 100vw, 480px"
              className="h-auto max-h-[70dvh] w-full rounded-lg object-contain"
            />
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
