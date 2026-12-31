import { listQuoteRequests } from "@/lib/quote-requests";
import { requireAppSession } from "@/lib/session";
import { RequestsListClient } from "./requests-list-client";
import { SignOutButton } from "./sign-out-button";

export const dynamic = "force-dynamic";

export default async function AppPage() {
  const session = await requireAppSession();
  const requests = await listQuoteRequests(session.workspaceId);

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--line)] pb-5">
        <div>
          <h1 className="text-[32px] font-semibold leading-tight tracking-tight">
            Quote requests
          </h1>
          <p className="mt-1 text-[14px] text-[var(--muted)]">
            Signed in as {session.user.email}
          </p>
        </div>
        <SignOutButton />
      </div>

      <RequestsListClient initialRequests={requests} />
    </>
  );
}
