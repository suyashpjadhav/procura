import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { workspaces } from "@/db/schema";
import { createQuoteRequest } from "@/lib/quote-requests";

function addDaysIst(days: number, now: Date = new Date()): string {
  const istToday = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const [year, month, day] = istToday.split("-").map(Number);
  const target = new Date(Date.UTC(year, month - 1, day + days));
  const yyyy = target.getUTCFullYear();
  const mm = String(target.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(target.getUTCDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/**
 * Creates one sample Claude-sourced draft in the "Demo Company" workspace.
 */
export async function createSampleDraft(now: Date = new Date()) {
  const [workspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.name, "Demo Company"))
    .limit(1);

  if (!workspace) {
    throw new Error(
      'Workspace "Demo Company" not found. Run npm run db:seed:dev first.',
    );
  }

  return createQuoteRequest(
    workspace.id,
    {
      title: "Indore office setup",
      summary: "IT hardware and ergonomic seating for the new Indore office.",
      deliveryLocation: "Indore",
      deadline: addDaysIst(9, now),
      neededBy: addDaysIst(24, now),
      currency: "INR",
      items: [
        {
          name: "Business laptop",
          specification: "16 GB RAM, 512 GB SSD, 14-inch display",
          quantity: 25,
          unit: "units",
        },
        {
          name: "27-inch monitor",
          specification: "QHD IPS, USB-C, height-adjustable stand",
          quantity: 20,
          unit: "units",
        },
        {
          name: "Ergonomic chair",
          specification: "Mesh back, adjustable lumbar support and armrests",
          quantity: 20,
          unit: "units",
        },
      ],
    },
    "claude",
  );
}

const isCliEntry =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCliEntry) {
  createSampleDraft()
    .then((result) => {
      console.log(`Sample draft created: ${result.id}`);
      console.log(`Edit URL: ${result.editUrl}`);
      process.exit(0);
    })
    .catch((err: unknown) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
