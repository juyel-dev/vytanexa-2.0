import { useId } from 'react';

/**
 * Charcoal distressed brush ribbon. The SVG is decorative; content and
 * controls remain real HTML for accessibility and reliable touch handling.
 */
export function TornRibbon({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const torn = uid + '-torn';
  const fibre = uid + '-fibre';
  const fleck = uid + '-fleck';
  const surface = uid + '-surface';
  const fadeL = uid + '-fadeL';
  const fadeR = uid + '-fadeR';
  const maskL = uid + '-maskL';
  const maskR = uid + '-maskR';
  const maskLG = maskL + '-g';
  const maskRG = maskR + '-g';

  return (
    <div data-install-ribbon className={'relative isolate w-full ' + className}>
      <svg
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full overflow-visible"
        viewBox="0 0 400 56"
        preserveAspectRatio="none"
      >
        <defs>
          <filter id={torn} x="-30%" y="-30%" width="160%" height="160%">
            <feTurbulence type="fractalNoise" baseFrequency="0.05 0.16" numOctaves="4" seed="11" result="n" />
            <feDisplacementMap in="SourceGraphic" in2="n" scale="27" xChannelSelector="R" yChannelSelector="G" />
          </filter>

          <linearGradient id={fadeL} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#171717" stopOpacity="0" />
            <stop offset="1" stopColor="#171717" stopOpacity="0.82" />
          </linearGradient>
          <linearGradient id={fadeR} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#171717" stopOpacity="0.82" />
            <stop offset="1" stopColor="#171717" stopOpacity="0" />
          </linearGradient>
          <filter id={fibre} x="0" y="-20%" width="100%" height="140%">
            <feTurbulence type="fractalNoise" baseFrequency="0.01 0.22" numOctaves="3" seed="4" result="n" />
            <feColorMatrix
              in="n"
              type="matrix"
              values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.2 0 0 0 -0.45"
              result="a"
            />
            <feComposite in="SourceGraphic" in2="a" operator="in" result="c" />
            <feGaussianBlur in="c" stdDeviation="2.2 0.7" />
          </filter>

          {/* Sparse white speckles across the dark surface, plus rougher end flecks. */}
          <filter id={surface} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.62" numOctaves="2" seed="17" result="n" />
            <feColorMatrix
              in="n"
              type="matrix"
              values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  12 0 0 0 -8.7"
            />
          </filter>
          <filter id={fleck} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="1" seed="23" result="n" />
            <feColorMatrix
              in="n"
              type="matrix"
              values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  9 0 0 0 -6.1"
            />
          </filter>

          <linearGradient id={maskLG} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#fff" />
            <stop offset="1" stopColor="#000" />
          </linearGradient>
          <linearGradient id={maskRG} x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#000" />
            <stop offset="1" stopColor="#fff" />
          </linearGradient>
          <mask id={maskL} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="56">
            <rect x="26" y="0" width="52" height="56" fill={'url(#' + maskLG + ')'} />
          </mask>
          <mask id={maskR} maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="56">
            <rect x="322" y="0" width="52" height="56" fill={'url(#' + maskRG + ')'} />
          </mask>
        </defs>

        <rect x="-8" y="6" width="46" height="44" fill={'url(#' + fadeL + ')'} filter={'url(#' + fibre + ')'} />
        <rect x="362" y="6" width="46" height="44" fill={'url(#' + fadeR + ')'} filter={'url(#' + fibre + ')'} />

        <g opacity="0.94">
          <rect x="30" y="4" width="44" height="48" fill="#171717" filter={'url(#' + torn + ')'} />
          <rect x="326" y="4" width="44" height="48" fill="#171717" filter={'url(#' + torn + ')'} />
          <rect x="54" y="4" width="292" height="48" fill="#191919" />
        </g>

        <rect x="54" y="4" width="292" height="48" filter={'url(#' + surface + ')'} opacity="0.16" />
        <g mask={'url(#' + maskL + ')'}>
          <rect x="26" y="4" width="52" height="48" filter={'url(#' + fleck + ')'} opacity="0.78" />
        </g>
        <g mask={'url(#' + maskR + ')'}>
          <rect x="322" y="4" width="52" height="48" filter={'url(#' + fleck + ')'} opacity="0.78" />
        </g>
      </svg>

      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 z-20 w-1/3 -translate-x-[140%] skew-x-[-18deg] bg-gradient-to-r from-transparent via-white/25 to-transparent mix-blend-screen motion-safe:animate-ribbon-sheen"
      />
      {children}
    </div>
  );
}
