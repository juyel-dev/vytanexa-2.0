export default function SymptomDetailLoading() {
  return (
    <div aria-hidden="true" className="animate-pulse pb-6">
      <div className="flex h-14 items-center justify-between border-b border-neutral-100 bg-white px-3">
        <div className="h-11 w-11 rounded-full bg-neutral-100" />
        <div className="h-5 w-36 rounded bg-neutral-100" />
        <div className="h-11 w-11 rounded-full bg-neutral-100" />
      </div>
      <div className="h-[200px] w-full bg-neutral-100" />
      <div className="mx-4 mt-4 h-20 rounded-xl bg-brand-50" />
      {[0, 1, 2].map((section) => (
        <section key={section} className="mx-4 mt-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-card">
          <div className="mb-3 h-4 w-36 rounded bg-neutral-100" />
          <div className="h-3 w-full rounded bg-neutral-100" />
          <div className="mt-2 h-3 w-5/6 rounded bg-neutral-100" />
          <div className="mt-2 h-3 w-2/3 rounded bg-neutral-100" />
        </section>
      ))}
      <div className="mx-4 mt-4 h-12 rounded-full bg-neutral-100" />
    </div>
  );
}
