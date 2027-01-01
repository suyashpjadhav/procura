import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { workspaces } from "@/db/schema";
import {
  formatMoney,
  parsePriceToMinor,
  parseTaxPercentToBasisPoints,
} from "@/lib/format";
import {
  QuoteRequestError,
  chooseVendor,
  createQuoteRequest,
  getQuoteComparison,
  getQuoteRequestDetail,
  publishQuoteRequest,
  updateQuoteRequest,
} from "@/lib/quote-requests";
import {
  getVendorView,
  markVendorOpened,
  submitVendorQuote,
} from "@/lib/vendor-quotes";
import {
  createExampleRequest,
  resetExampleRequest,
} from "@/scripts/example-request";
import { seedDemoWorkspace } from "@/scripts/seed";
import { setupTestDb } from "./helpers/pglite";

describe("money parsing and formatting", () => {
  it("parses prices as text into whole paise without floats", () => {
    expect(parsePriceToMinor("49500")).toBe(4_950_000);
    expect(parsePriceToMinor("49,500")).toBe(4_950_000);
    expect(parsePriceToMinor("49,500.50")).toBe(4_950_050);
    expect(parsePriceToMinor("49500.5")).toBe(4_950_050);
    expect(parsePriceToMinor("0")).toBeNull();
    expect(parsePriceToMinor("-100")).toBeNull();
    expect(parsePriceToMinor("12.345")).toBeNull();
    expect(parsePriceToMinor("abc")).toBeNull();
  });

  it("parses tax percentages into basis points without floats", () => {
    expect(parseTaxPercentToBasisPoints("18")).toBe(1800);
    expect(parseTaxPercentToBasisPoints("12.5")).toBe(1250);
    expect(parseTaxPercentToBasisPoints("0")).toBe(0);
    expect(parseTaxPercentToBasisPoints("100")).toBe(10_000);
    expect(parseTaxPercentToBasisPoints("101")).toBeNull();
    expect(parseTaxPercentToBasisPoints("-5")).toBeNull();
  });

  it("formats INR with Indian grouping", () => {
    expect(formatMoney(184_493_000, "INR")).toBe("₹18,44,930");
    expect(formatMoney(4_950_050, "INR")).toBe("₹49,500.50");
  });
});

describe("vendor quotes, comparison ties, choosing, and isolation", () => {
  let ctx: Awaited<ReturnType<typeof setupTestDb>>;
  let workspaceA: string;
  let workspaceB: string;

  beforeEach(async () => {
    ctx = await setupTestDb();
    workspaceA = randomUUID();
    workspaceB = randomUUID();
    await ctx.db.insert(workspaces).values([
      { id: workspaceA, name: "Acme Corp" },
      { id: workspaceB, name: "Other Corp" },
    ]);
  });

  afterEach(async () => {
    await ctx.teardown();
  });

  async function createPublishedTwoItemRequest(now = new Date("2027-01-05T10:00:00.000Z")) {
    const created = await createQuoteRequest(workspaceA, {
      title: "Office hardware",
      summary: "Laptops and monitors",
      deliveryLocation: "Pune",
      neededBy: "2027-02-15",
      deadline: "2027-01-20",
      currency: "INR",
      items: [
        { name: "Laptop", specification: "16GB", quantity: 2, unit: "pcs" },
        { name: "Monitor", specification: "24in", quantity: 2, unit: "pcs" },
      ],
      vendors: [{ name: "Vendor One" }, { name: "Vendor Two" }],
    });
    await publishQuoteRequest(workspaceA, created.id, undefined, now);
    return getQuoteRequestDetail(workspaceA, created.id);
  }

  it("computes totals and tax, excludes incomplete quotes, and marks ties", async () => {
    const detail = await createPublishedTwoItemRequest();
    const [laptop, monitor] = detail.items;
    const v1 = detail.vendors.find((v) => v.name === "Vendor One")!;
    const v2 = detail.vendors.find((v) => v.name === "Vendor Two")!;
    const t0 = new Date("2027-01-06T10:00:00.000Z");

    // Vendor One quotes both items: (2 * 10000 + 2 * 5000) = 30,000 + 18% = 35,400
    await submitVendorQuote(
      v1.token,
      {
        deliveryDays: 5,
        lines: [
          { itemId: laptop.id, cantSupply: false, unitPrice: "10,000", taxPercent: "18" },
          { itemId: monitor.id, cantSupply: false, unitPrice: "5,000", taxPercent: "18" },
        ],
      },
      t0,
    );

    // Vendor Two quotes only laptop at lower price (can't supply monitor) -> incomplete, never wins
    await submitVendorQuote(
      v2.token,
      {
        deliveryDays: 4,
        lines: [
          { itemId: laptop.id, cantSupply: false, unitPrice: "8,000", taxPercent: "18" },
          { itemId: monitor.id, cantSupply: true, unitPrice: "", taxPercent: "18" },
        ],
      },
      t0,
    );

    let cmp = await getQuoteComparison(workspaceA, detail.id);
    expect(cmp.lowestCompleteQuoteIds).toHaveLength(1);
    const q1 = cmp.quotes.find((q) => q.vendorName === "Vendor One")!;
    const q2 = cmp.quotes.find((q) => q.vendorName === "Vendor Two")!;
    expect(q1.totalBeforeTaxMinor).toBe(3_000_000);
    expect(q1.totalAfterTaxMinor).toBe(3_540_000);
    expect(cmp.lowestCompleteQuoteIds).toEqual([q1.quoteId]);
    expect(q2.isComplete).toBe(false);

    // Vendor Two updates quote after 6 seconds to match Vendor One's total -> tie!
    const t1 = new Date(t0.getTime() + 6000);
    await submitVendorQuote(
      v2.token,
      {
        deliveryDays: 4,
        lines: [
          { itemId: laptop.id, cantSupply: false, unitPrice: "10,000", taxPercent: "18" },
          { itemId: monitor.id, cantSupply: false, unitPrice: "5,000", taxPercent: "18" },
        ],
      },
      t1,
    );

    cmp = await getQuoteComparison(workspaceA, detail.id);
    expect(cmp.lowestCompleteQuoteIds).toHaveLength(2);
    expect(cmp.lowestCompleteQuoteIds).toContain(q1.quoteId);
    expect(cmp.lowestCompleteQuoteIds).toContain(q2.quoteId);
  });

  it("rejects late quotes and duplicate saves within 5 seconds, and allows updates before deadline", async () => {
    const detail = await createPublishedTwoItemRequest();
    const [laptop, monitor] = detail.items;
    const v1 = detail.vendors[0];
    const t0 = new Date("2027-01-10T10:00:00.000Z");

    await submitVendorQuote(
      v1.token,
      {
        deliveryDays: 7,
        note: "Initial quote",
        lines: [
          { itemId: laptop.id, cantSupply: false, unitPrice: "50,000", taxPercent: "18" },
          { itemId: monitor.id, cantSupply: false, unitPrice: "12,000", taxPercent: "18" },
        ],
      },
      t0,
    );

    // Second save within 5 seconds is rejected
    await expect(
      submitVendorQuote(
        v1.token,
        {
          deliveryDays: 6,
          lines: [
            { itemId: laptop.id, cantSupply: false, unitPrice: "49,000", taxPercent: "18" },
            { itemId: monitor.id, cantSupply: false, unitPrice: "12,000", taxPercent: "18" },
          ],
        },
        new Date(t0.getTime() + 4000),
      ),
    ).rejects.toThrow("wait a few seconds");

    // Save after 5 seconds succeeds and updates the existing quote
    await submitVendorQuote(
      v1.token,
      {
        deliveryDays: 6,
        note: "Updated quote",
        lines: [
          { itemId: laptop.id, cantSupply: false, unitPrice: "49,000", taxPercent: "18" },
          { itemId: monitor.id, cantSupply: false, unitPrice: "12,000", taxPercent: "18" },
        ],
      },
      new Date(t0.getTime() + 6000),
    );

    const viewAfterUpdate = await getVendorView(v1.token, new Date(t0.getTime() + 7000));
    expect(viewAfterUpdate.state).toBe("open");
    if (viewAfterUpdate.state === "open") {
      expect(viewAfterUpdate.existingQuote?.deliveryDays).toBe(6);
      expect(viewAfterUpdate.existingQuote?.note).toBe("Updated quote");
    }

    // After deadline (2027-01-20 23:59:59.999 IST = 2027-01-20T18:29:59.999Z)
    const afterDeadline = new Date("2027-01-20T18:30:01.000Z");
    await expect(
      submitVendorQuote(
        v1.token,
        {
          deliveryDays: 5,
          lines: [
            { itemId: laptop.id, cantSupply: false, unitPrice: "48,000", taxPercent: "18" },
            { itemId: monitor.id, cantSupply: false, unitPrice: "12,000", taxPercent: "18" },
          ],
        },
        afterDeadline,
      ),
    ).rejects.toThrow("deadline for this quote request has passed");
  });

  it("getVendorView leaks nothing about other vendors and does not set first_opened_at", async () => {
    const detail = await createPublishedTwoItemRequest();
    const [laptop, monitor] = detail.items;
    const v1 = detail.vendors.find((v) => v.name === "Vendor One")!;
    const v2 = detail.vendors.find((v) => v.name === "Vendor Two")!;

    await submitVendorQuote(
      v2.token,
      {
        deliveryDays: 3,
        note: "Secret Vendor Two Note",
        lines: [
          { itemId: laptop.id, cantSupply: false, unitPrice: "40,000", taxPercent: "18" },
          { itemId: monitor.id, cantSupply: false, unitPrice: "10,000", taxPercent: "18" },
        ],
      },
      new Date("2027-01-06T10:00:00.000Z"),
    );

    const view1 = await getVendorView(v1.token, new Date("2027-01-07T10:00:00.000Z"));
    expect(view1.state).toBe("open");
    const serialized = JSON.stringify(view1);
    expect(serialized).not.toContain("Vendor Two");
    expect(serialized).not.toContain("Secret Vendor Two Note");
    expect(serialized).not.toContain("4000000");

    // first_opened_at is still null until markVendorOpened is called from browser
    const afterGet = await getQuoteRequestDetail(workspaceA, detail.id);
    expect(afterGet.vendors.find((v) => v.id === v1.id)?.firstOpenedAt).toBeNull();

    await markVendorOpened(v1.token, new Date("2027-01-07T10:01:00.000Z"));
    const afterMark = await getQuoteRequestDetail(workspaceA, detail.id);
    expect(afterMark.vendors.find((v) => v.id === v1.id)?.firstOpenedAt).not.toBeNull();
  });

  it("chooses a vendor, locks the request, enforces workspace isolation, and shows closed/selected views", async () => {
    const detail = await createPublishedTwoItemRequest();
    const [laptop, monitor] = detail.items;
    const v1 = detail.vendors.find((v) => v.name === "Vendor One")!;
    const v2 = detail.vendors.find((v) => v.name === "Vendor Two")!;
    const t0 = new Date("2027-01-06T10:00:00.000Z");

    const q1 = await submitVendorQuote(
      v1.token,
      {
        deliveryDays: 5,
        lines: [
          { itemId: laptop.id, cantSupply: false, unitPrice: "50,000", taxPercent: "18" },
          { itemId: monitor.id, cantSupply: false, unitPrice: "10,000", taxPercent: "18" },
        ],
      },
      t0,
    );

    // Workspace B cannot choose a vendor for Workspace A's request
    await expect(
      chooseVendor(workspaceB, { requestId: detail.id, quoteId: q1.quoteId }),
    ).rejects.toThrow(QuoteRequestError);

    // Workspace A chooses Vendor One
    const chosen = await chooseVendor(
      workspaceA,
      { requestId: detail.id, quoteId: q1.quoteId },
      new Date("2027-01-08T10:00:00.000Z"),
    );
    expect(chosen.status).toBe("awarded");
    expect(chosen.awardedVendorName).toBe("Vendor One");

    // Cannot choose a second time
    await expect(
      chooseVendor(workspaceA, { requestId: detail.id, quoteId: q1.quoteId }),
    ).rejects.toThrow("already been chosen");

    // Vendor One sees selected; Vendor Two sees closed with no winner/price
    const v1View = await getVendorView(v1.token);
    const v2View = await getVendorView(v2.token);
    expect(v1View).toEqual({ state: "selected" });
    expect(v2View).toEqual({ state: "closed" });
  });

  it("orders Quote request published above Draft updated and skips Draft updated when nothing changed", async () => {
    const created = await createQuoteRequest(workspaceA, {
      title: "Printers",
      summary: "Office printers",
      deliveryLocation: "Pune",
      neededBy: "2027-02-20",
      deadline: "2027-02-10",
      items: [{ name: "Printer", quantity: 2, unit: "pcs" }],
      vendors: [{ name: "PrintCo" }],
    });

    // No-op update should not add "Draft updated."
    await updateQuoteRequest(workspaceA, {
      id: created.id,
      title: "Printers",
    });
    const beforePub = await getQuoteRequestDetail(workspaceA, created.id);
    expect(beforePub.activity.map((a) => a.message)).toEqual([
      "Draft created by Claude.",
    ]);

    // Publish with an actual change -> "Quote request published." must be first
    await publishQuoteRequest(
      workspaceA,
      created.id,
      { title: "Printers (Updated)" },
      new Date("2027-01-10T10:00:00.000Z"),
    );
    const afterPub = await getQuoteRequestDetail(workspaceA, created.id);
    expect(afterPub.activity.map((a) => a.message)).toEqual([
      "Quote request published.",
      "Draft updated.",
      "Draft created by Claude.",
    ]);
  });

  it("createExampleRequest creates Pune office equipment in Demo Company and refuses duplicates", async () => {
    const demo = await seedDemoWorkspace({
      email: "example@example.com",
      password: "Password123!",
    });

    const now = new Date("2027-01-01T06:00:00.000Z");
    const created = await createExampleRequest(now);
    const detail = await getQuoteRequestDetail(demo.workspaceId, created.id);

    expect(detail.title).toBe("Pune office equipment");
    expect(detail.status).toBe("published");
    expect(detail.source).toBe("claude");
    expect(detail.deliveryLocation).toBe("Pune");
    expect(detail.deadline).toBe("2027-01-21");
    expect(detail.neededBy).toBe("2027-02-05");
    expect(detail.comparison.quotes).toHaveLength(2);
    expect(detail.vendors).toHaveLength(3);

    await expect(createExampleRequest(now)).rejects.toThrow("already exists");
  });

  it("advances quoteRequests.updatedAt when a vendor opens or submits a quote", async () => {
    const t0 = new Date("2027-01-01T10:00:00Z");
    const created = await createQuoteRequest(
      workspaceA,
      {
        title: "Office chairs",
        summary: "Ergonomic chairs",
        deliveryLocation: "Bengaluru",
        neededBy: "2027-02-01",
        deadline: "2027-01-20",
        currency: "INR",
        items: [
          {
            name: "Chair",
            specification: "Mesh back",
            quantity: 10,
            unit: "pcs",
          },
        ],
        vendors: [{ name: "Apex Seating" }],
      },
      "manual",
    );

    const published = await publishQuoteRequest(workspaceA, created.id, undefined, t0);
    const detailAfterPublish = await getQuoteRequestDetail(workspaceA, created.id);
    const token = detailAfterPublish.vendors[0].token;
    const itemId = detailAfterPublish.items[0].id;

    const t1 = new Date("2027-01-01T10:05:00Z");
    await markVendorOpened(token, t1);
    const detailAfterOpen = await getQuoteRequestDetail(workspaceA, created.id);
    expect(new Date(detailAfterOpen.updatedAt).getTime()).toBeGreaterThan(
      new Date(published.updatedAt).getTime(),
    );

    const t2 = new Date("2027-01-01T10:10:00Z");
    await submitVendorQuote(
      token,
      {
        deliveryDays: 5,
        lines: [
          {
            itemId,
            cantSupply: false,
            unitPrice: "8500",
            taxPercent: "18",
          },
        ],
      },
      t2,
    );
    const detailAfterSubmit = await getQuoteRequestDetail(workspaceA, created.id);
    expect(new Date(detailAfterSubmit.updatedAt).getTime()).toBeGreaterThan(
      new Date(detailAfterOpen.updatedAt).getTime(),
    );
  });

  it("resetExampleRequest is idempotent and leaves other requests and workspaces untouched", async () => {
    const now = new Date("2027-01-01T10:00:00Z");
    const seeded = await seedDemoWorkspace({
      email: "reset-example@example.com",
      password: "Password123!",
    });

    const otherDemoReq = await createQuoteRequest(
      seeded.workspaceId,
      {
        title: "Other Demo Request",
        summary: "Keep me untouched",
        deliveryLocation: "Mumbai",
        neededBy: "2027-02-10",
        deadline: "2027-01-25",
        currency: "INR",
        items: [
          {
            name: "Desk",
            specification: "",
            quantity: 5,
            unit: "pcs",
          },
        ],
        vendors: [{ name: "Vendor X" }],
      },
      "manual",
    );

    const otherWsPuneReq = await createQuoteRequest(
      workspaceA,
      {
        title: "Pune office equipment",
        summary: "Same title in another workspace",
        deliveryLocation: "Pune",
        neededBy: "2027-02-10",
        deadline: "2027-01-25",
        currency: "INR",
        items: [
          {
            name: "Monitor",
            specification: "",
            quantity: 3,
            unit: "pcs",
          },
        ],
        vendors: [{ name: "Vendor Y" }],
      },
      "manual",
    );

    const first = await resetExampleRequest(now);
    expect(first.deletedCount).toBe(0);

    const second = await resetExampleRequest(now);
    expect(second.deletedCount).toBe(1);
    expect(second.id).not.toBe(first.id);

    const demoRequests = await ctx.db.query.quoteRequests.findMany({
      where: (t, { eq }) => eq(t.workspaceId, seeded.workspaceId),
    });
    const puneRequests = demoRequests.filter(
      (r) => r.title === "Pune office equipment",
    );
    expect(puneRequests).toHaveLength(1);
    expect(puneRequests[0].id).toBe(second.id);

    const detail = await getQuoteRequestDetail(seeded.workspaceId, second.id);
    expect(detail.status).toBe("published");
    expect(detail.recommendationQuoteId).toBeNull();
    expect(detail.recommendationText).toBeNull();
    expect(detail.comparison.quotes).toHaveLength(2);
    expect(detail.vendors).toHaveLength(3);
    expect(
      detail.vendors.find((v) => v.name === "Deccan Tech")?.repliedAt,
    ).not.toBeNull();
    expect(
      detail.vendors.find((v) => v.name === "Narmada Office Systems")?.repliedAt,
    ).not.toBeNull();
    expect(
      detail.vendors.find((v) => v.name === "Bluepeak Traders")?.repliedAt,
    ).toBeNull();

    const untouchedDemo = await getQuoteRequestDetail(
      seeded.workspaceId,
      otherDemoReq.id,
    );
    expect(untouchedDemo.title).toBe("Other Demo Request");

    const untouchedOtherWs = await getQuoteRequestDetail(
      workspaceA,
      otherWsPuneReq.id,
    );
    expect(untouchedOtherWs.title).toBe("Pune office equipment");
  });
});
