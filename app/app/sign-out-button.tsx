"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";

export function SignOutButton() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await authClient.signOut();
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleSignOut}
      disabled={signingOut}
      className="h-[44px] rounded-[6px] border border-[var(--control)] bg-[var(--bg)] px-4 text-[14px] font-medium text-[var(--ink)] hover:bg-[var(--mist)] disabled:opacity-60 focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
    >
      {signingOut ? "Signing out..." : "Sign out"}
    </button>
  );
}
