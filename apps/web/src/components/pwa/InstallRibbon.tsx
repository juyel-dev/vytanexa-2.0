import { Download } from 'lucide-react';
import { TornRibbon } from './TornRibbon';

const ROW =
  'relative z-10 flex h-full min-h-[54px] w-full items-center gap-2.5 px-4 py-1.5 text-white';

function Lead() {
  return (
    <>
      <Download className="h-[18px] w-[18px] shrink-0" strokeWidth={2.3} aria-hidden="true" />
      <span aria-hidden="true" className="h-5 w-px shrink-0 bg-white/70" />
    </>
  );
}

/** Compact torn-paper ribbon with Later on the left and Install on the right. */
export function InstallRibbon({
  title,
  installLabel,
  laterLabel,
  onInstall,
  onLater,
}: {
  title: string;
  installLabel: string;
  laterLabel: string;
  onInstall: () => void;
  onLater: () => void;
}) {
  return (
    <TornRibbon className="h-[54px]">
      <div className={ROW}>
        <Lead />
        <span className="min-w-0 flex-1 truncate font-sans text-[13px] font-bold tracking-tight sm:text-[14px]">
          {title}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onLater}
            className="h-8 rounded-md border border-white/45 px-2.5 text-[12px] font-semibold text-white/90 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
          >
            {laterLabel}
          </button>
          <button
            type="button"
            onClick={onInstall}
            className="h-8 rounded-md bg-white px-3 text-[12px] font-bold text-brand-700 shadow-sm transition-transform active:scale-[0.97] hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-neutral-900"
          >
            {installLabel}
          </button>
        </div>
      </div>
    </TornRibbon>
  );
}
