import Link from "next/link";

export default function NotFound() {
  return (
    <main className="min-h-screen bg-[var(--bg)] px-5 py-12 text-[var(--ink)] md:px-10">
      <div className="mx-auto max-w-[1120px]">
        <Link
          href="/"
          className="inline-flex h-[44px] items-center gap-3 rounded-[6px] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo.svg" alt="Procura" width={32} height={32} />
          <span className="text-[20px] font-semibold tracking-tight">
            Procura
          </span>
        </Link>

        <div className="mt-12 max-w-[480px] border-t border-b border-[var(--line)] py-8">
          <h1 className="text-[32px] font-semibold leading-tight tracking-tight">
            Page not found
          </h1>
          <p className="mt-3 text-[16px] text-[var(--soft)]">
            The page you are looking for does not exist or has been moved.
          </p>
          <div className="mt-6">
            <Link
              href="/"
              className="inline-flex h-[44px] items-center rounded-[6px] bg-[var(--brand)] px-5 text-[16px] font-medium text-white hover:opacity-95 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
            >
              Back to home
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
