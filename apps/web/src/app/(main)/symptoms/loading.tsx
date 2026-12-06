export default function SymptomsLoading() {
  return (
    <div aria-hidden="true" className="animate-pulse pb-6">
      <div className="flex h-14 items-center border-b border-neutral-100 bg-white px-4">
        <div className="h-5 w-40 rounded bg-neutral-200" />
      </div>
      <div className="px-4 py-3">
        <div className="h-11 rounded-full bg-neutral-100" />
      </div>
      <section className="mx-4 mb-4 rounded-xl border border-emergency-600/20 bg-emergency-50 p-4">
        <div className="mb-3 h-4 w-32 rounded bg-emergency-50" />
        <div className="grid grid-cols-2 gap-3">
          <div className="h-[116px] rounded-xl bg-emergency-50" />
          <div className="h-[116px] rounded-xl bg-emergency-50" />
        </div>
      </section>
      {[0, 1].map((group) => (
        <section key={group} className="px-4 py-3">
          <div className="mb-3 h-4 w-28 rounded bg-neutral-100" />
          <div className="grid grid-cols-2 gap-3">
            <div className="h-[116px] rounded-xl bg-neutral-100" />
            <div className="h-[116px] rounded-xl bg-neutral-100" />
          </div>
        </section>
      ))}
    </div>
  );
}
