import { siWhatsapp } from 'simple-icons';

/**
 * WhatsApp glyph from `simple-icons` (same package the footer uses; the
 * package is `sideEffects: false`, so only this icon is bundled). Fills with
 * `currentColor`, so the parent's text colour decides the tint.
 */
export function WhatsAppIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true" focusable="false">
      <path d={siWhatsapp.path} fill="currentColor" />
    </svg>
  );
}
