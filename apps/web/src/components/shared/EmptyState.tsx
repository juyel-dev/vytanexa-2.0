import type { LucideIcon } from 'lucide-react';

/** Friendly empty list: soft icon badge, one line of text, optional action. */
export function EmptyState({ icon: Icon, title, action }: { icon: LucideIcon; title: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center">
      <span aria-hidden className="mb-3 flex h-14 w-14 items-center justify-center rounded-full bg-neutral-100 text-neutral-400">
        <Icon className="h-7 w-7" />
      </span>
      <p className="text-[15px] font-semibold text-neutral-700">{title}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
