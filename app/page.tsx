import Link from "next/link";

export default function HomePage() {
  return (
    <main className="min-h-screen bg-[var(--bg)] px-5 py-10 text-[var(--ink)] md:px-10">
      <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="Procura" width={40} height={40} />
          <div>
            <h1 className="text-[32px] font-semibold tracking-tight">Procura</h1>
            <p className="text-[14px] text-[var(--soft)]">
              Procurement, without the complexity.
            </p>
          </div>
        </div>
        <Link
          href="/login"
          className="inline-flex h-[44px] items-center rounded-[6px] bg-[var(--brand)] px-5 text-[16px] font-medium text-white hover:opacity-95 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
        >
          Sign in
        </Link>
      </div>
    </main>
  );
}
