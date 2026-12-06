'use client';

import { useState } from 'react';
import { UserRound } from 'lucide-react';

/** Round avatar: the provider photo when there is one, otherwise the name's first letter. */
export function UserAvatar({ src, name, className = 'h-8 w-8 text-[13px]' }: { src?: string | null; name?: string | null; className?: string }) {
  const [failed, setFailed] = useState(false);
  const initial = name ? (Array.from(name.trim())[0]?.toUpperCase() ?? '') : '';
  if (src && !failed) {
    return (
      // Provider-hosted photo: plain <img> (no next/image domain allow-list), no referrer sent.
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} className={`shrink-0 rounded-full object-cover ${className}`} />
    );
  }
  return (
    <span aria-hidden className={`flex shrink-0 items-center justify-center rounded-full bg-brand-600 font-bold text-white ${className}`}>
      {initial || <UserRound className="h-1/2 w-1/2" />}
    </span>
  );
}
