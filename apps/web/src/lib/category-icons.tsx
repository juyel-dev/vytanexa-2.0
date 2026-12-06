import { Activity, Baby, Bone, Brain, Ear, Eye, Flower2, Heart, ScanFace, Stethoscope, type LucideIcon } from 'lucide-react';

const MAP: Record<string, LucideIcon> = {
  heart: Heart,
  brain: Brain,
  bone: Bone,
  eye: Eye,
  skin: ScanFace,
  baby: Baby,
  women: Flower2,
  stethoscope: Stethoscope,
  ear: Ear,
  activity: Activity,
};

/** Curated icon for a category icon_key; unknown keys fall back to a stethoscope, never the raw key. */
export function CategoryIcon({ iconKey, className }: { iconKey: string | null; className?: string }) {
  const key = (iconKey ?? '').trim();
  // An emoji stored as the key (admin free-text) is shown as is; any other unknown word is not user-facing text.
  if (key && !/^[a-z0-9_-]+$/i.test(key)) return <span aria-hidden="true">{key}</span>;
  const Icon = MAP[key.toLowerCase()] ?? Stethoscope;
  return <Icon aria-hidden="true" className={className ?? 'h-6 w-6'} strokeWidth={1.75} />;
}
