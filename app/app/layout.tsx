import Link from "next/link";
import { requireAppSession } from "@/lib/session";
import { AppNav } from "./app-nav";

export default async function AppLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  await requireAppSession();

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] md:flex">
      <aside className="bg-[var(--brand)] px-5 py-3 text-white md:w-[216px] md:shrink-0 md:px-4 md:py-6">
        <div className="flex items-center justify-between md:block">
          <Link
            href="/app"
            className="inline-flex h-[44px] items-center gap-2.5 rounded-[6px] focus:outline-2 focus:outline-offset-2 focus:outline-white"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-mark.svg"
              alt=""
              width={28}
              height={21}
            />
            <span className="text-[18px] font-semibold tracking-tight">
              Procura
            </span>
          </Link>

          <AppNav />
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-5 py-8 md:px-10 md:py-10">
        <div className="max-w-[1120px]">{children}</div>
      </main>
    </div>
  );
}
