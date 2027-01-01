"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function AppNav() {
  const pathname = usePathname();
  const isRequestsActive =
    pathname === "/app" || pathname.startsWith("/app/requests");
  const isConnectActive = pathname.startsWith("/app/connect");

  return (
    <nav
      aria-label="Primary"
      className="flex items-center gap-2 md:mt-8 md:flex-col md:items-stretch md:gap-1"
    >
      <Link
        href="/app"
        className={`inline-flex h-[44px] items-center rounded-[6px] px-3 text-[14px] font-medium focus:outline-2 focus:outline-offset-2 focus:outline-white ${
          isRequestsActive
            ? "bg-[var(--bg)] text-[var(--ink)]"
            : "text-white hover:bg-white/10"
        }`}
      >
        Requests
      </Link>
      <Link
        href="/app/connect"
        className={`inline-flex h-[44px] items-center rounded-[6px] px-3 text-[14px] font-medium focus:outline-2 focus:outline-offset-2 focus:outline-white ${
          isConnectActive
            ? "bg-[var(--bg)] text-[var(--ink)]"
            : "text-white hover:bg-white/10"
        }`}
      >
        Connect Claude
      </Link>
    </nav>
  );
}
