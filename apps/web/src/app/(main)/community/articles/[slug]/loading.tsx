/** Article detail loading state: mirrors topbar, cover (16:9), title and body lines. */
export default function Loading() {
  return (
    <div aria-hidden className="animate-pulse">
      <div className="h-topbar border-b border-neutral-100" />
      <div className="aspect-[16/9] w-full bg-neutral-100" />
      <div className="mx-auto max-w-[65ch] px-4 py-4">
        <div className="h-5 w-20 rounded-full bg-neutral-100" />
        <div className="mt-3 h-6 w-11/12 rounded bg-neutral-200" />
        <div className="mt-2 h-6 w-2/3 rounded bg-neutral-200" />
        <div className="mt-3 h-3.5 w-1/2 rounded bg-neutral-100" />
        <div className="mt-6 space-y-3">
          {[100, 95, 100, 90, 100, 70].map((w, i) => (
            <div key={i} className="h-4 rounded bg-neutral-100" style={{ width: `${w}%` }} />
          ))}
        </div>
      </div>
    </div>
  );
}
