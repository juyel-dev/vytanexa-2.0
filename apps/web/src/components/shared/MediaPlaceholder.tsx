import { Building2, FileText, Stethoscope, HeartPulse } from 'lucide-react';

const ICONS = { hospital: Building2, article: FileText, doctor: Stethoscope, symptom: HeartPulse } as const;

/**
 * Designed fallback for a missing cover image. Fills its (relatively positioned)
 * container; a real <Image> rendered after it simply covers it, so a broken
 * or absent URL never leaves an empty grey block.
 */
export function MediaPlaceholder({ kind, className = '' }: { kind: keyof typeof ICONS; className?: string }) {
  const Icon = ICONS[kind];
  return (
    <div
      aria-hidden="true"
      className={`absolute inset-0 flex items-center justify-center bg-gradient-to-br from-brand-50 to-brand-100 text-brand-300 ${className}`}
    >
      <Icon className="h-9 w-9" strokeWidth={1.5} />
    </div>
  );
}
