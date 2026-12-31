export default function HomePage() {
  return (
    <main className="min-h-screen bg-[var(--bg)] px-5 py-10 text-[var(--ink)] md:px-10">
      <div className="mx-auto flex max-w-[1120px] items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo.svg" alt="Procura" width={40} height={40} />
        <h1 className="text-[32px] font-semibold tracking-tight">Procura</h1>
      </div>
    </main>
  );
}
