"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { formatDisplayDate } from "@/lib/format";
import { useVisibilityPolling } from "@/lib/use-visibility-polling";

export interface QuoteRequestListItem {
  id: string;
  title: string;
  status: "draft" | "published" | "awarded";
  deadline: string;
  source: "claude" | "manual";
  vendorsInvited: number;
  quotesReceived: number;
}

const STATUS_LABELS: Record<QuoteRequestListItem["status"], string> = {
  draft: "Draft",
  published: "Collecting quotes",
  awarded: "Vendor chosen",
};

const STATUS_CLASSES: Record<QuoteRequestListItem["status"], string> = {
  draft: "bg-[var(--draft-tint)] text-[var(--ink)]",
  published: "bg-[var(--wait-tint)] text-[var(--wait-text)]",
  awarded: "bg-[var(--best-tint)] text-[var(--best-text)]",
};

export function RequestsListClient({
  initialRequests,
}: {
  initialRequests: QuoteRequestListItem[];
}) {
  const [prevInitialRequests, setPrevInitialRequests] = useState(initialRequests);
  const [requests, setRequests] =
    useState<QuoteRequestListItem[]>(initialRequests);

  if (initialRequests !== prevInitialRequests) {
    setPrevInitialRequests(initialRequests);
    setRequests(initialRequests);
  }

  const refreshRequests = useCallback(async () => {
    try {
      const response = await fetch("/api/requests", { cache: "no-store" });
      if (!response.ok) return;
      const data = (await response.json()) as {
        requests?: QuoteRequestListItem[];
      };
      if (Array.isArray(data.requests)) {
        setRequests(data.requests);
      }
    } catch {
      // Keep showing the current list if a background poll fails.
    }
  }, []);

  useVisibilityPolling(refreshRequests, true);

  if (requests.length === 0) {
    return (
      <div className="border-t border-b border-[var(--line)] py-8">
        <h2 className="text-[18px] font-semibold">No quote requests yet</h2>
        <p className="mt-2 text-[16px] text-[var(--soft)]">
          Ask Claude to create a draft for you. Try typing:
        </p>
        <p className="mt-3 rounded-[6px] bg-[var(--mist)] px-4 py-3 text-[14px] text-[var(--ink)]">
          &ldquo;Create a quote request in Procura for 20 laptops and 20
          monitors delivered to our Bengaluru office by 15 January, with quotes
          due by 10 January.&rdquo;
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="divide-y divide-[var(--line)] border-t border-b border-[var(--line)] md:hidden">
        {requests.map((req) => (
          <div key={req.id} className="space-y-2 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link
                href={`/app/requests/${req.id}`}
                className="inline-flex min-h-[44px] items-center rounded-[6px] text-[16px] font-medium text-[var(--brand)] hover:underline focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
              >
                {req.title}
              </Link>
              <span
                className={`inline-block rounded-[6px] px-2.5 py-0.5 text-[14px] font-medium ${STATUS_CLASSES[req.status]}`}
              >
                {STATUS_LABELS[req.status]}
              </span>
            </div>
            {req.source === "claude" && (
              <div>
                <span className="inline-block rounded-[6px] bg-[var(--mist)] px-2 py-0.5 text-[14px] font-normal text-[var(--soft)]">
                  Created by Claude
                </span>
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 text-[14px] text-[var(--soft)] tabular-nums">
              <span>
                {req.vendorsInvited === 0
                  ? "No vendors yet"
                  : `${req.quotesReceived} of ${req.vendorsInvited} quotes`}
              </span>
              <span>Due {formatDisplayDate(req.deadline)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="hidden overflow-x-auto md:block">
        <table className="w-full border-collapse text-left text-[16px]">
          <thead>
            <tr className="border-b border-[var(--line)] text-[14px] font-medium text-[var(--muted)]">
              <th className="py-3 pr-4 font-medium">Title</th>
              <th className="py-3 px-4 font-medium">Status</th>
              <th className="py-3 px-4 text-right font-medium">
                Quotes received
              </th>
              <th className="py-3 pl-4 text-right font-medium">Deadline</th>
            </tr>
          </thead>
          <tbody>
            {requests.map((req) => (
              <tr key={req.id} className="border-b border-[var(--line)]">
                <td className="py-3.5 pr-4 font-medium text-[var(--ink)]">
                  <Link
                    href={`/app/requests/${req.id}`}
                    className="inline-flex min-h-[44px] items-center rounded-[6px] text-[var(--brand)] hover:underline focus:outline-2 focus:outline-offset-2 focus:outline-[var(--brand)]"
                  >
                    {req.title}
                  </Link>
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
                  {req.vendorsInvited === 0
                    ? "No vendors yet"
                    : `${req.quotesReceived} of ${req.vendorsInvited}`}
                </td>
                <td className="py-3.5 pl-4 text-right tabular-nums text-[var(--soft)]">
                  {formatDisplayDate(req.deadline)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
