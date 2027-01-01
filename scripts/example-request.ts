import path from "node:path";
import { fileURLToPath } from "node:url";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { quoteRequests, workspaces } from "@/db/schema";
import {
  createQuoteRequest,
  getQuoteRequestDetail,
  publishQuoteRequest,
} from "@/lib/quote-requests";
import { markVendorOpened, submitVendorQuote } from "@/lib/vendor-quotes";

const EXAMPLE_TITLE = "Pune office equipment";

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
 * Adds one published example quote request ("Pune office equipment") with two
 * submitted quotes and one pending vendor to "Demo Company". Refuses if a
 * request with that title already exists in "Demo Company".
 */
export async function createExampleRequest(now: Date = new Date()) {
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

  const [existing] = await db
    .select({ id: quoteRequests.id })
    .from(quoteRequests)
    .where(
      and(
        eq(quoteRequests.workspaceId, workspace.id),
        eq(quoteRequests.title, EXAMPLE_TITLE),
      ),
    )
    .limit(1);

  if (existing) {
    throw new Error(
      `Quote request "${EXAMPLE_TITLE}" already exists in Demo Company. Refusing to create duplicate.`,
    );
  }

  const createdAt = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000);
  const publishedAt = new Date(createdAt.getTime() + 10 * 60 * 1000);
  const deccanRepliedAt = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const narmadaRepliedAt = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  const validUntil = addDaysIst(30, now);

  const created = await createQuoteRequest(
    workspace.id,
    {
      title: EXAMPLE_TITLE,
      summary: "Laptops, ergonomic chairs, and laser printers for the Pune office.",
      deliveryLocation: "Pune",
      deadline: addDaysIst(20, now),
      neededBy: addDaysIst(35, now),
      currency: "INR",
      items: [
        {
          name: "Laptop",
          specification: "16 GB RAM, 512 GB SSD",
          quantity: 15,
          unit: "units",
        },
        {
          name: "Ergonomic chair",
          specification: "",
          quantity: 15,
          unit: "units",
        },
        {
          name: "Laser printer",
          specification: "",
          quantity: 2,
          unit: "units",
        },
      ],
      vendors: [
        { name: "Deccan Tech" },
        { name: "Narmada Office Systems" },
        { name: "Bluepeak Traders" },
      ],
    },
    "claude",
    createdAt,
  );

  await publishQuoteRequest(workspace.id, created.id, undefined, publishedAt);

  const detail = await getQuoteRequestDetail(workspace.id, created.id);
  const laptop = detail.items[0];
  const chair = detail.items[1];
  const printer = detail.items[2];

  const deccan = detail.vendors.find((v) => v.name === "Deccan Tech")!;
  const narmada = detail.vendors.find(
    (v) => v.name === "Narmada Office Systems",
  )!;

  await markVendorOpened(deccan.token, deccanRepliedAt);
  await submitVendorQuote(
    deccan.token,
    {
      deliveryDays: 5,
      validUntil,
      note: "In stock and ready to ship. 3-year on-site warranty.",
      lines: [
        { itemId: laptop.id, cantSupply: false, unitPrice: "52,000", taxPercent: "18" },
        { itemId: chair.id, cantSupply: false, unitPrice: "5,800", taxPercent: "18" },
        { itemId: printer.id, cantSupply: false, unitPrice: "18,500", taxPercent: "18" },
      ],
    },
    deccanRepliedAt,
  );

  await markVendorOpened(narmada.token, narmadaRepliedAt);
  await submitVendorQuote(
    narmada.token,
    {
      deliveryDays: 12,
      validUntil,
      note: "Laptops arrive in two batches. 1-year warranty.",
      lines: [
        { itemId: laptop.id, cantSupply: false, unitPrice: "49,500", taxPercent: "18" },
        { itemId: chair.id, cantSupply: false, unitPrice: "6,100", taxPercent: "18" },
        { itemId: printer.id, cantSupply: false, unitPrice: "19,200", taxPercent: "18" },
      ],
    },
    narmadaRepliedAt,
  );

  return {
    id: created.id,
    editUrl: created.editUrl,
  };
}

const isCliEntry =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCliEntry) {
  createExampleRequest()
    .then((result) => {
      console.log(`Example request created: ${result.id}`);
      console.log(`View URL: ${result.editUrl}`);
      process.exit(0);
    })
    .catch((err: unknown) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
