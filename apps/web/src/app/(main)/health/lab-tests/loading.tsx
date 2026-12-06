export default function LabTestsLoading() {
  return (
    <div aria-hidden="true" className="animate-pulse pb-6">
      <div className="flex h-14 items-center border-b border-neutral-100 bg-white px-4">
        <div className="h-5 w-44 rounded bg-neutral-200" />
      </div>
      <div className="px-4 py-3">
        <div className="h-9 w-36 rounded-full bg-neutral-100" />
      </div>
      <div className="px-4 pb-3">
        <div className="h-11 rounded-full bg-neutral-100" />
      </div>
      <section className="mx-4 rounded-xl border border-neutral-200 bg-white p-4 shadow-card">
        <div className="mb-3 h-4 w-28 rounded bg-neutral-100" />
        <div className="flex flex-wrap gap-2">
          {[0, 1, 2, 3, 4, 5].map((chip) => (
            <div key={chip} className="h-11 w-20 rounded-full bg-neutral-100" />
          ))}
        </div>
      </section>
    </div>
  );
}
