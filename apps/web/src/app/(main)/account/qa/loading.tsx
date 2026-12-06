/** My Q&A loading state: tab pills + card placeholders (also shown when switching tabs). */
export default function Loading() {
  return (
    <div aria-hidden className="animate-pulse px-4 py-4">
      <div className="mb-3 flex gap-2">
        <div className="h-11 w-28 rounded-full bg-neutral-200" />
        <div className="h-11 w-28 rounded-full bg-neutral-100" />
      </div>
      {[0, 1, 2].map((i) => (
        <div key={i} className="mb-2.5 rounded-xl border border-neutral-200 bg-white p-4">
          <div className="h-4 w-11/12 rounded bg-neutral-200" />
          <div className="mt-2 h-4 w-2/3 rounded bg-neutral-100" />
          <div className="mt-3 h-5 w-24 rounded-full bg-neutral-100" />
        </div>
      ))}
    </div>
  );
}
