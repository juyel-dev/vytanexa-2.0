import { useId } from 'react';

/**
 * Avatar for "name hidden" identities. Two illustrated variants, both pure SVG
 * (no images, no new dependency), sized by `className` like `UserAvatar`:
 *  - `frosted` (default): soft peach/lilac/sky colour wash with a blurred white
 *    silhouette, "identity blurred".
 *  - `origami`: paper-fold faceted head and shoulders in teal tones.
 * Decorative (`aria-hidden`): the text next to it ("Anonymous") carries the meaning.
 */
export type AnonymousAvatarVariant = 'frosted' | 'origami';

export function AnonymousAvatar({
  variant = 'frosted',
  className = 'h-9 w-9',
}: {
  variant?: AnonymousAvatarVariant;
  className?: string;
}) {
  // Unique ids per instance: several avatars can be on one page, and SVG ids are document-global.
  const uid = useId().replace(/:/g, '');
  const clip = `anon-clip-${uid}`;
  const wash = `anon-wash-${uid}`;
  const soft = `anon-soft-${uid}`;

  return (
    <svg
      viewBox="0 0 96 96"
      aria-hidden="true"
      focusable="false"
      className={`shrink-0 rounded-full ${className}`}
    >
      <defs>
        <clipPath id={clip}>
          <circle cx="48" cy="48" r="48" />
        </clipPath>
        {variant === 'frosted' && (
          <>
            <filter id={wash} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="14" />
            </filter>
            <filter id={soft} x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3.2" />
            </filter>
          </>
        )}
      </defs>
      <g clipPath={`url(#${clip})`}>
        {variant === 'frosted' ? (
          <>
            <rect width="96" height="96" fill="#FBE4F0" />
            <g filter={`url(#${wash})`}>
              <circle cx="24" cy="24" r="30" fill="#FFB38A" />
              <circle cx="76" cy="30" r="28" fill="#B79CFF" />
              <circle cx="52" cy="82" r="32" fill="#7DD3FC" />
            </g>
            <g filter={`url(#${soft})`} fill="#fff" fillOpacity="0.92">
              <circle cx="48" cy="38" r="15" />
              <path d="M16 96c0-20 14-30 32-30s32 10 32 30z" />
            </g>
            <circle cx="48" cy="48" r="47" fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="2" />
          </>
        ) : (
          <>
            <rect width="96" height="96" fill="#E3F9F2" />
            <polygon points="48,62 70,70 78,96 48,96" fill="#0D9488" />
            <polygon points="48,62 26,70 18,96 48,96" fill="#2DD4BF" />
            <polygon points="26,70 48,62 70,70 62,74 34,74" fill="#14B8A6" />
            <polygon points="48,18 32,30 48,40" fill="#CCFBF1" />
            <polygon points="48,18 64,30 48,40" fill="#99F6E4" />
            <polygon points="48,40 64,30 60,52 48,58" fill="#2DD4BF" />
            <polygon points="48,40 32,30 36,52 48,58" fill="#14B8A6" />
            <circle cx="48" cy="48" r="47" fill="none" stroke="#0D9488" strokeOpacity="0.35" strokeWidth="2" />
          </>
        )}
      </g>
    </svg>
  );
}
