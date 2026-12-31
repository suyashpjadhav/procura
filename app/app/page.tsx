import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";
import { listQuoteRequests } from "@/lib/quote-requests";
import { SignOutButton } from "./sign-out-button";

export const dynamic = "force-dynamic";

const STATUS_LABELS: Record<"draft" | "published" | "awarded", string> = {
  draft: "Draft",
  published: "Collecting quotes",
  awarded: "Vendor chosen",
};

const STATUS_CLASSES: Record<"draft" | "published" | "awarded", string> = {
  draft: "bg-[var(--draft-tint)] text-[var(--ink)]",
  published: "bg-[var(--wait-tint)] text-[var(--wait-text)]",
  awarded: "bg-[var(--best-tint)] text-[var(--best-text)]",
};

export default async function AppPage() {
  const session = await getAuth().api.getSession({
    headers: await headers(),
  });

  if (!session?.user) {
    redirect("/login");
  }

  const workspaceId = (session.user as { workspaceId?: string }).workspaceId;
  if (!workspaceId) {
    redirect("/login");
  }

  const requests = await listQuoteRequests(workspaceId);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] md:flex">
      <aside className="bg-[var(--brand)] px-5 py-4 text-white md:w-[216px] md:shrink-0 md:px-4 md:py-6">
        <div className="flex items-center justify-between md:block">
          <Link href="/app" className="inline-flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo.svg"
              alt="Procura"
              width={28}
              height={28}
              className="brightness-0 invert"
            />
            <span className="text-[18px] font-semibold tracking-tight">
              Procura
            </span>
          </Link>

          <nav className="flex items-center gap-2 md:mt-8 md:flex-col md:items-stretch md:gap-1">
            <Link
              href="/app"
              className="rounded-[6px] bg-[var(--bg)] px-3 py-2 text-[14px] font-medium text-[var(--ink)]"
            >
              Requests
            </Link>
          </nav>
        </div>
      </aside>

      <main className="flex-1 px-5 py-8 md:px-10 md:py-10">
        <div className="max-w-[1120px]">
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

          {requests.length === 0 ? (
            <div className="border-t border-b border-[var(--line)] py-8">
              <h2 className="text-[18px] font-semibold">No quote requests yet</h2>
              <p className="mt-2 text-[16px] text-[var(--soft)]">
                Ask Claude to create a draft for you. Try typing:
              </p>
              <p className="mt-3 rounded-[6px] bg-[var(--mist)] px-4 py-3 text-[14px] text-[var(--ink)]">
                &ldquo;Create a quote request in Procura for 20 laptops and 20
                monitors delivered to our Bengaluru office by 15 January, with
                quotes due by 10 January.&rdquo;
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[16px]">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[14px] font-medium text-[var(--muted)]">
                    <th className="py-3 pr-4 font-medium">Title</th>
                    <th className="py-3 px-4 font-medium">Status</th>
                    <th className="py-3 px-4 text-right font-medium">
                      Quotes received
                    </th>
                    <th className="py-3 pl-4 text-right font-medium">
                      Deadline
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {requests.map((req) => (
                    <tr
                      key={req.id}
                      className="border-b border-[var(--line)]"
                    >
                      <td className="py-3.5 pr-4 font-medium text-[var(--ink)]">
                        {req.title}
                        {req.source === "claude" && (
                          <span className="ml-2 inline-block rounded-[6px] bg-[var(--mist)] px-2 py-0.5 text-[14px] font-normal text-[var(--soft)]">
                            Created by Claude
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-block rounded-[6px] px-2.5 py-0.5 text-[14px] font-medium ${STATUS_CLASSES[req.status]}`}
                        >
                          {STATUS_LABELS[req.status]}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right tabular-nums text-[var(--soft)]">
                        {req.quotesReceived} of {req.vendorsInvited}
                      </td>
                      <td className="py-3.5 pl-4 text-right tabular-nums text-[var(--soft)]">
                        {req.deadline}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
