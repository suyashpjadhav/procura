import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  activity,
  invitedVendors,
  quoteLines,
  quoteRequests,
  quotes,
  rateLimits,
  requestItems,
  workspaces,
} from "@/db/schema";
import {
  parsePriceToMinor,
  parseTaxPercentToBasisPoints,
} from "@/lib/format";
import { QuoteRequestError, isDeadlinePassed } from "@/lib/quote-requests";

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export type VendorViewResult =
  | { state: "not_found" }
  | { state: "not_published" }
  | { state: "selected" }
  | { state: "closed" }
  | {
      state: "deadline_passed";
      buyerName: string;
      vendorName: string;
      title: string;
      deliveryLocation: string;
      neededBy: string;
      deadline: string;
      currency: string;
      hasSubmittedQuote: boolean;
    }
  | {
      state: "open";
      buyerName: string;
      vendorName: string;
      title: string;
      summary: string;
      deliveryLocation: string;
      neededBy: string;
      deadline: string;
      currency: string;
      firstOpenedAt: string | null;
      items: Array<{
        id: string;
        position: number;
        name: string;
        specification: string;
        quantity: number;
        unit: string;
      }>;
      existingQuote: {
        deliveryDays: number;
        validUntil: string | null;
        note: string | null;
        submittedAt: string | null;
        updatedAt: string;
        lines: Array<{
          itemId: string;
          cantSupply: boolean;
          unitPriceMinor: number | null;
          taxBasisPoints: number;
        }>;
      } | null;
    };

/**
 * Loads only this vendor's own data for /q/[token].
 * Never exposes other vendors, their prices, or how many there are.
 * Never mutates first_opened_at (that happens from the browser after mount).
 */
export async function getVendorView(
  token: string,
  now: Date = new Date(),
): Promise<VendorViewResult> {
  const trimmedToken = token.trim();
  if (!trimmedToken || trimmedToken.length > 200) {
    return { state: "not_found" };
  }

  const [vendor] = await db
    .select({
      id: invitedVendors.id,
      requestId: invitedVendors.requestId,
      name: invitedVendors.name,
      firstOpenedAt: invitedVendors.firstOpenedAt,
    })
    .from(invitedVendors)
    .where(eq(invitedVendors.token, trimmedToken))
    .limit(1);

  if (!vendor) {
    return { state: "not_found" };
  }

  const [request] = await db
    .select({
      id: quoteRequests.id,
      workspaceId: quoteRequests.workspaceId,
      title: quoteRequests.title,
      summary: quoteRequests.summary,
      deliveryLocation: quoteRequests.deliveryLocation,
      neededBy: quoteRequests.neededBy,
      deadline: quoteRequests.deadline,
      currency: quoteRequests.currency,
      status: quoteRequests.status,
      awardedQuoteId: quoteRequests.awardedQuoteId,
    })
    .from(quoteRequests)
    .where(eq(quoteRequests.id, vendor.requestId))
    .limit(1);

  if (!request) {
    return { state: "not_found" };
  }

  if (request.status === "draft") {
    return { state: "not_published" };
  }

  const [existingQuote] = await db
    .select()
    .from(quotes)
    .where(eq(quotes.invitedVendorId, vendor.id))
    .limit(1);

  if (request.status === "awarded") {
    if (
      request.awardedQuoteId &&
      existingQuote &&
      existingQuote.id === request.awardedQuoteId
    ) {
      return { state: "selected" };
    }
    return { state: "closed" };
  }

  const [workspace] = await db
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, request.workspaceId))
    .limit(1);

  const buyerName = workspace?.name ?? "Buyer";

  if (isDeadlinePassed(request.deadline, now)) {
    return {
      state: "deadline_passed",
      buyerName,
      vendorName: vendor.name,
      title: request.title,
      deliveryLocation: request.deliveryLocation,
      neededBy: request.neededBy,
      deadline: request.deadline,
      currency: request.currency,
      hasSubmittedQuote: Boolean(existingQuote?.submittedAt),
    };
  }

  const items = await db
    .select({
      id: requestItems.id,
      position: requestItems.position,
      name: requestItems.name,
      specification: requestItems.specification,
      quantity: requestItems.quantity,
      unit: requestItems.unit,
    })
    .from(requestItems)
    .where(eq(requestItems.requestId, request.id))
    .orderBy(asc(requestItems.position));

  const lines = existingQuote
    ? await db
        .select({
          itemId: quoteLines.itemId,
          unitPriceMinor: quoteLines.unitPriceMinor,
          taxBasisPoints: quoteLines.taxBasisPoints,
        })
        .from(quoteLines)
        .where(eq(quoteLines.quoteId, existingQuote.id))
    : [];

  return {
    state: "open",
    buyerName,
    vendorName: vendor.name,
    title: request.title,
    summary: request.summary,
    deliveryLocation: request.deliveryLocation,
    neededBy: request.neededBy,
    deadline: request.deadline,
    currency: request.currency,
    firstOpenedAt: vendor.firstOpenedAt
      ? vendor.firstOpenedAt.toISOString()
      : null,
    items,
    existingQuote: existingQuote
      ? {
          deliveryDays: existingQuote.deliveryDays ?? 1,
          validUntil: existingQuote.validUntil,
          note: existingQuote.note,
          submittedAt: existingQuote.submittedAt
            ? existingQuote.submittedAt.toISOString()
            : null,
          updatedAt: existingQuote.updatedAt.toISOString(),
          lines: lines.map((l) => ({
            itemId: l.itemId,
            cantSupply: l.unitPriceMinor === null,
            unitPriceMinor: l.unitPriceMinor,
            taxBasisPoints: l.taxBasisPoints,
          })),
        }
      : null,
  };
}

/**
 * Sets first_opened_at once when called from the vendor's browser after mount.
 */
export async function markVendorOpened(
  token: string,
  now: Date = new Date(),
): Promise<{ ok: boolean }> {
  const trimmedToken = token.trim();
  if (!trimmedToken || trimmedToken.length > 200) {
    return { ok: false };
  }

  const [vendor] = await db
    .select({
      id: invitedVendors.id,
      requestId: invitedVendors.requestId,
      firstOpenedAt: invitedVendors.firstOpenedAt,
    })
    .from(invitedVendors)
    .where(eq(invitedVendors.token, trimmedToken))
    .limit(1);

  if (!vendor || vendor.firstOpenedAt !== null) {
    return { ok: Boolean(vendor) };
  }

  const [request] = await db
    .select({ status: quoteRequests.status })
    .from(quoteRequests)
    .where(eq(quoteRequests.id, vendor.requestId))
    .limit(1);

  if (!request || request.status !== "published") {
    return { ok: false };
  }

  const updated = await db
    .update(invitedVendors)
    .set({ firstOpenedAt: now })
    .where(
      and(
        eq(invitedVendors.id, vendor.id),
        isNull(invitedVendors.firstOpenedAt),
      ),
    )
    .returning({ id: invitedVendors.id });

  if (updated.length > 0) {
    await db
      .update(quoteRequests)
      .set({ updatedAt: now })
      .where(eq(quoteRequests.id, vendor.requestId));
  }

  return { ok: true };
}

export const vendorQuoteLineInputSchema = z.object({
  itemId: z.string().trim().min(1).max(100),
  cantSupply: z.boolean(),
  unitPrice: z.string().max(40).default(""),
  taxPercent: z.string().max(20).default("18"),
});

export const submitVendorQuoteSchema = z.object({
  deliveryDays: z
    .number()
    .int("Delivery days must be a whole number.")
    .min(1, "Delivery days must be at least 1.")
    .max(3650, "Delivery days must be 3650 or less."),
  validUntil: z
    .string()
    .trim()
    .max(20)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null))
    .refine(
      (v) => v === null || isValidCalendarDate(v),
      "Price valid until must be a valid date.",
    ),
  note: z
    .string()
    .trim()
    .max(2000, "Note must be 2000 characters or less.")
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  lines: z.array(vendorQuoteLineInputSchema).min(1).max(100),
});

export type SubmitVendorQuoteInput = z.input<typeof submitVendorQuoteSchema>;

/**
 * Submits or updates a vendor quote inside a single transaction with the
 * quote_requests row locked (.for("update")).
 */
export async function submitVendorQuote(
  token: string,
  rawInput: SubmitVendorQuoteInput,
  now: Date = new Date(),
) {
  const trimmedToken = token.trim();
  if (!trimmedToken || trimmedToken.length > 200) {
    throw new QuoteRequestError("This quote link is not valid.", "NOT_FOUND");
  }

  const parsed = submitVendorQuoteSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new QuoteRequestError(
      parsed.error.issues.map((i) => i.message).join(" "),
      "VALIDATION",
    );
  }
  const input = parsed.data;

  return db.transaction(async (tx) => {
    const [vendor] = await tx
      .select({
        id: invitedVendors.id,
        requestId: invitedVendors.requestId,
        name: invitedVendors.name,
        firstOpenedAt: invitedVendors.firstOpenedAt,
      })
      .from(invitedVendors)
      .where(eq(invitedVendors.token, trimmedToken))
      .limit(1);

    if (!vendor) {
      throw new QuoteRequestError("This quote link is not valid.", "NOT_FOUND");
    }

    const [request] = await tx
      .select()
      .from(quoteRequests)
      .where(eq(quoteRequests.id, vendor.requestId))
      .for("update")
      .limit(1);

    if (!request) {
      throw new QuoteRequestError("This quote link is not valid.", "NOT_FOUND");
    }

    if (request.status === "draft") {
      throw new QuoteRequestError(
        "This quote request is not open yet.",
        "CONFLICT",
      );
    }
    if (request.status === "awarded") {
      throw new QuoteRequestError(
        "This request is now closed.",
        "CONFLICT",
      );
    }

    if (isDeadlinePassed(request.deadline, now)) {
      throw new QuoteRequestError(
        "The deadline for this quote request has passed.",
        "CONFLICT",
      );
    }

    const [existingQuote] = await tx
      .select()
      .from(quotes)
      .where(eq(quotes.invitedVendorId, vendor.id))
      .limit(1);

    if (
      existingQuote &&
      now.getTime() - existingQuote.updatedAt.getTime() < 5000
    ) {
      throw new QuoteRequestError(
        "Please wait a few seconds before saving again.",
        "RATE_LIMIT",
      );
    }

    const items = await tx
      .select()
      .from(requestItems)
      .where(eq(requestItems.requestId, request.id))
      .orderBy(asc(requestItems.position));

    const lineByItemId = new Map(input.lines.map((l) => [l.itemId, l]));

    let pricedCount = 0;
    let totalBeforeTaxMinor = 0;
    let totalTaxMinor = 0;

    const preparedLines: Array<{
      itemId: string;
      unitPriceMinor: number | null;
      taxBasisPoints: number;
    }> = [];

    for (const item of items) {
      const lineInput = lineByItemId.get(item.id);
      if (!lineInput) {
        throw new QuoteRequestError(
          `Missing quote entry for "${item.name}".`,
          "VALIDATION",
        );
      }

      if (lineInput.cantSupply) {
        preparedLines.push({
          itemId: item.id,
          unitPriceMinor: null,
          taxBasisPoints: 0,
        });
        continue;
      }

      const unitPriceMinor = parsePriceToMinor(lineInput.unitPrice);
      if (unitPriceMinor === null) {
        throw new QuoteRequestError(
          `Enter a valid unit price for "${item.name}".`,
          "VALIDATION",
        );
      }

      const taxBasisPoints = parseTaxPercentToBasisPoints(lineInput.taxPercent);
      if (taxBasisPoints === null) {
        throw new QuoteRequestError(
          `Enter a valid tax % (0 to 100) for "${item.name}".`,
          "VALIDATION",
        );
      }

      pricedCount += 1;
      const lineSubtotalMinor = item.quantity * unitPriceMinor;
      const lineTaxMinor = Math.round(
        (lineSubtotalMinor * taxBasisPoints) / 10_000,
      );
      totalBeforeTaxMinor += lineSubtotalMinor;
      totalTaxMinor += lineTaxMinor;

      preparedLines.push({
        itemId: item.id,
        unitPriceMinor,
        taxBasisPoints,
      });
    }

    if (pricedCount === 0) {
      throw new QuoteRequestError(
        "Enter a unit price for at least one item before sending your quote.",
        "VALIDATION",
      );
    }

    const quoteId = existingQuote?.id ?? randomUUID();
    const submittedAt = existingQuote?.submittedAt ?? now;

    if (existingQuote) {
      await tx
        .update(quotes)
        .set({
          deliveryDays: input.deliveryDays,
          validUntil: input.validUntil,
          note: input.note,
          submittedAt,
          updatedAt: now,
        })
        .where(eq(quotes.id, existingQuote.id));

      await tx.delete(quoteLines).where(eq(quoteLines.quoteId, existingQuote.id));
    } else {
      await tx.insert(quotes).values({
        id: quoteId,
        requestId: request.id,
        invitedVendorId: vendor.id,
        deliveryDays: input.deliveryDays,
        validUntil: input.validUntil,
        note: input.note,
        submittedAt,
        updatedAt: now,
      });
    }

    await tx.insert(quoteLines).values(
      preparedLines.map((line) => ({
        id: randomUUID(),
        quoteId,
        itemId: line.itemId,
        unitPriceMinor: line.unitPriceMinor,
        taxBasisPoints: line.taxBasisPoints,
      })),
    );

    if (vendor.firstOpenedAt === null) {
      await tx
        .update(invitedVendors)
        .set({ firstOpenedAt: now })
        .where(
          and(
            eq(invitedVendors.id, vendor.id),
            isNull(invitedVendors.firstOpenedAt),
          ),
        );
    }

    await tx.insert(activity).values({
      id: randomUUID(),
      requestId: request.id,
      message: existingQuote
        ? `${vendor.name} updated their quote.`
        : `${vendor.name} submitted a quote.`,
      createdAt: now,
    });

    await tx
      .update(quoteRequests)
      .set({ updatedAt: now })
      .where(eq(quoteRequests.id, request.id));

    return {
      quoteId,
      submittedAt: submittedAt.toISOString(),
      updatedAt: now.toISOString(),
      totalBeforeTaxMinor,
      totalTaxMinor,
      totalAfterTaxMinor: totalBeforeTaxMinor + totalTaxMinor,
    };
  });
}

/**
 * Simple DB-backed rate limiter using the existing rate_limits table.
 */
export async function checkVendorRateLimit(
  key: string,
  maxRequests: number = 30,
  windowMs: number = 60_000,
  nowMs: number = Date.now(),
): Promise<boolean> {
  const [existing] = await db
    .select()
    .from(rateLimits)
    .where(eq(rateLimits.key, key))
    .limit(1);

  if (!existing) {
    await db.insert(rateLimits).values({
      id: randomUUID(),
      key,
      count: 1,
      lastRequest: nowMs,
    });
    return true;
  }

  if (nowMs - existing.lastRequest > windowMs) {
    await db
      .update(rateLimits)
      .set({ count: 1, lastRequest: nowMs })
      .where(eq(rateLimits.id, existing.id));
    return true;
  }

  if (existing.count >= maxRequests) {
    return false;
  }

  await db
    .update(rateLimits)
    .set({ count: existing.count + 1, lastRequest: nowMs })
    .where(eq(rateLimits.id, existing.id));
  return true;
}
