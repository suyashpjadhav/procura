import { randomBytes, randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  activity,
  invitedVendors,
  quoteLines,
  quoteRequests,
  quotes,
  requestItems,
} from "@/db/schema";

const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function isValidCalendarDate(value: string): boolean {
  if (!ISO_DATE_REGEX.test(value)) {
    return false;
  }
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

const isoDateSchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, "Must be a valid date in YYYY-MM-DD format.");

/**
 * A quote request closes at the end of the deadline day in Asia/Kolkata (IST, +05:30).
 */
export function isDeadlinePassed(
  deadline: string,
  now: Date = new Date(),
): boolean {
  const endOfDayIst = new Date(`${deadline}T23:59:59.999+05:30`);
  return now.getTime() > endOfDayIst.getTime();
}

export const SUPPORTED_CURRENCIES = ["INR", "USD", "SGD", "AED"] as const;
export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export const requestItemInputSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(1, "Item name is required.").max(200),
  specification: z.string().trim().max(1000).default(""),
  quantity: z
    .number()
    .int("Quantity must be a whole number.")
    .positive("Quantity must be greater than zero.")
    .max(1_000_000_000),
  unit: z.string().trim().min(1, "Unit is required.").max(50),
});

export const vendorInputSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(1, "Vendor name is required.").max(200),
});

export const createQuoteRequestSchema = z.object({
  title: z.string().trim().min(1, "Title is required.").max(200),
  summary: z.string().trim().min(1, "Summary is required.").max(2000),
  deliveryLocation: z
    .string()
    .trim()
    .min(1, "Delivery location is required.")
    .max(300),
  neededBy: isoDateSchema,
  deadline: isoDateSchema,
  currency: z.enum(SUPPORTED_CURRENCIES).default("INR"),
  items: z
    .array(requestItemInputSchema)
    .min(1, "At least one item is required.")
    .max(100),
  vendors: z.array(vendorInputSchema).max(50).optional(),
});

export const updateQuoteRequestSchema = z.object({
  id: z.string().trim().min(1, "Quote request ID is required.").max(100),
  title: z.string().trim().min(1, "Title is required.").max(200).optional(),
  summary: z.string().trim().min(1, "Summary is required.").max(2000).optional(),
  deliveryLocation: z
    .string()
    .trim()
    .min(1, "Delivery location is required.")
    .max(300)
    .optional(),
  neededBy: isoDateSchema.optional(),
  deadline: isoDateSchema.optional(),
  currency: z.enum(SUPPORTED_CURRENCIES).optional(),
  items: z
    .array(requestItemInputSchema)
    .min(1, "At least one item is required.")
    .max(100)
    .optional(),
  vendors: z.array(vendorInputSchema).max(50).optional(),
  expectedUpdatedAt: z.string().trim().min(1).max(100).optional(),
});

export const listQuoteRequestsSchema = z.object({
  status: z.enum(["draft", "published", "awarded"]).optional(),
});

export const saveRecommendationSchema = z.object({
  id: z.string().trim().min(1, "Quote request ID is required.").max(100),
  recommendedQuoteId: z
    .string()
    .trim()
    .min(1, "Recommended quote ID is required.")
    .max(100),
  reasoning: z
    .string()
    .trim()
    .min(1, "Recommendation reasoning is required.")
    .max(5000),
});

export type CreateQuoteRequestInput = z.input<typeof createQuoteRequestSchema>;
export type UpdateQuoteRequestInput = z.input<typeof updateQuoteRequestSchema>;
export type ListQuoteRequestsInput = z.input<typeof listQuoteRequestsSchema>;
export type SaveRecommendationInput = z.input<typeof saveRecommendationSchema>;

export class QuoteRequestError extends Error {
  constructor(
    message: string,
    public readonly code: "VALIDATION" | "NOT_FOUND" | "CONFLICT" | "RATE_LIMIT",
  ) {
    super(message);
    this.name = "QuoteRequestError";
  }
}

function requireWorkspaceId(workspaceId: string): string {
  if (!workspaceId || !workspaceId.trim()) {
    throw new QuoteRequestError("Workspace ID is required.", "VALIDATION");
  }
  return workspaceId.trim();
}

export function getRequestEditUrl(id: string): string {
  const baseUrl = process.env.BETTER_AUTH_URL?.trim();
  if (baseUrl) {
    return `${baseUrl.replace(/\/$/, "")}/app/requests/${id}`;
  }
  return `/app/requests/${id}`;
}

export async function createQuoteRequest(
  workspaceId: string,
  rawInput: CreateQuoteRequestInput,
  source: "claude" | "manual" = "claude",
  now: Date = new Date(),
) {
  const validWorkspaceId = requireWorkspaceId(workspaceId);
  const parsed = createQuoteRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new QuoteRequestError(
      parsed.error.issues.map((i) => i.message).join(" "),
      "VALIDATION",
    );
  }
  const input = parsed.data;
  const requestId = randomUUID();

  await db.transaction(async (tx) => {
    await tx.insert(quoteRequests).values({
      id: requestId,
      workspaceId: validWorkspaceId,
      title: input.title,
      summary: input.summary,
      deliveryLocation: input.deliveryLocation,
      neededBy: input.neededBy,
      deadline: input.deadline,
      currency: input.currency,
      status: "draft",
      source,
      createdAt: now,
      updatedAt: now,
    });

    await tx.insert(requestItems).values(
      input.items.map((item, idx) => ({
        id: randomUUID(),
        requestId,
        position: idx + 1,
        name: item.name,
        specification: item.specification,
        quantity: item.quantity,
        unit: item.unit,
      })),
    );

    if (input.vendors && input.vendors.length > 0) {
      await tx.insert(invitedVendors).values(
        input.vendors.map((vendor) => ({
          id: randomUUID(),
          requestId,
          name: vendor.name,
          token: randomBytes(24).toString("base64url"),
        })),
      );
    }

    await tx.insert(activity).values({
      id: randomUUID(),
      requestId,
      message:
        source === "claude"
          ? "Draft created by Claude."
          : "Draft created manually.",
      createdAt: now,
    });
  });

  return {
    id: requestId,
    status: "draft" as const,
    editUrl: getRequestEditUrl(requestId),
  };
}

type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function applyDraftUpdateTx(
  tx: DbTransaction,
  validWorkspaceId: string,
  input: z.infer<typeof updateQuoteRequestSchema>,
) {
  const editUrl = getRequestEditUrl(input.id);

  const existingRows = await tx
    .select()
    .from(quoteRequests)
    .where(
      and(
        eq(quoteRequests.id, input.id),
        eq(quoteRequests.workspaceId, validWorkspaceId),
      ),
    )
    .for("update")
    .limit(1);

  const existing = existingRows[0];
  if (!existing) {
    throw new QuoteRequestError(
      "Quote request not found in this workspace.",
      "NOT_FOUND",
    );
  }

  if (existing.status !== "draft") {
    throw new QuoteRequestError(
      `This quote request is already ${existing.status} and cannot be edited here. View it at ${editUrl}`,
      "CONFLICT",
    );
  }

  if (input.expectedUpdatedAt !== undefined) {
    const expectedMs = new Date(input.expectedUpdatedAt).getTime();
    if (
      Number.isNaN(expectedMs) ||
      existing.updatedAt.getTime() !== expectedMs
    ) {
      throw new QuoteRequestError(
        "This draft was updated elsewhere while you were editing. Load the latest version or confirm to overwrite.",
        "CONFLICT",
      );
    }
  }

  const now = new Date();
  const nextTitle = input.title ?? existing.title;
  const nextSummary = input.summary ?? existing.summary;
  const nextDeliveryLocation =
    input.deliveryLocation ?? existing.deliveryLocation;
  const nextNeededBy = input.neededBy ?? existing.neededBy;
  const nextDeadline = input.deadline ?? existing.deadline;
  const nextCurrency = input.currency ?? existing.currency;

  let changed =
    nextTitle !== existing.title ||
    nextSummary !== existing.summary ||
    nextDeliveryLocation !== existing.deliveryLocation ||
    nextNeededBy !== existing.neededBy ||
    nextDeadline !== existing.deadline ||
    nextCurrency !== existing.currency;

  if (input.items !== undefined) {
    const existingItems = await tx
      .select()
      .from(requestItems)
      .where(eq(requestItems.requestId, input.id))
      .orderBy(asc(requestItems.position));
    const existingItemById = new Map(existingItems.map((item) => [item.id, item]));
    const keptItemIds = new Set<string>();

    const itemsMatch =
      existingItems.length === input.items.length &&
      input.items.every((item, idx) => {
        const prev = existingItems[idx];
        return (
          item.id === prev.id &&
          item.name === prev.name &&
          item.specification === prev.specification &&
          item.quantity === prev.quantity &&
          item.unit === prev.unit
        );
      });

    if (!itemsMatch) {
      changed = true;
      for (let idx = 0; idx < input.items.length; idx += 1) {
        const item = input.items[idx];
        const position = idx + 1;
        if (item.id && existingItemById.has(item.id)) {
          keptItemIds.add(item.id);
          await tx
            .update(requestItems)
            .set({
              position,
              name: item.name,
              specification: item.specification,
              quantity: item.quantity,
              unit: item.unit,
            })
            .where(
              and(
                eq(requestItems.id, item.id),
                eq(requestItems.requestId, input.id),
              ),
            );
        } else {
          await tx.insert(requestItems).values({
            id: randomUUID(),
            requestId: input.id,
            position,
            name: item.name,
            specification: item.specification,
            quantity: item.quantity,
            unit: item.unit,
          });
        }
      }

      const removedItemIds = existingItems
        .map((item) => item.id)
        .filter((id) => !keptItemIds.has(id));
      if (removedItemIds.length > 0) {
        await tx
          .delete(requestItems)
          .where(
            and(
              eq(requestItems.requestId, input.id),
              inArray(requestItems.id, removedItemIds),
            ),
          );
      }
    }
  }

  if (input.vendors !== undefined) {
    const existingVendors = await tx
      .select({ id: invitedVendors.id, name: invitedVendors.name })
      .from(invitedVendors)
      .where(eq(invitedVendors.requestId, input.id));
    const existingVendorById = new Map(existingVendors.map((v) => [v.id, v]));
    const keptVendorIds = new Set<string>();

    const vendorsMatch =
      existingVendors.length === input.vendors.length &&
      input.vendors.every((vendor) => {
        if (!vendor.id) return false;
        const prev = existingVendorById.get(vendor.id);
        return prev !== undefined && prev.name === vendor.name;
      });

    if (!vendorsMatch) {
      changed = true;
      for (const vendor of input.vendors) {
        if (vendor.id && existingVendorById.has(vendor.id)) {
          keptVendorIds.add(vendor.id);
          const existingVendor = existingVendorById.get(vendor.id)!;
          if (existingVendor.name !== vendor.name) {
            await tx
              .update(invitedVendors)
              .set({ name: vendor.name })
              .where(
                and(
                  eq(invitedVendors.id, vendor.id),
                  eq(invitedVendors.requestId, input.id),
                ),
              );
          }
        } else {
          await tx.insert(invitedVendors).values({
            id: randomUUID(),
            requestId: input.id,
            name: vendor.name,
            token: randomBytes(24).toString("base64url"),
          });
        }
      }

      const removedVendorIds = existingVendors
        .map((v) => v.id)
        .filter((id) => !keptVendorIds.has(id));
      if (removedVendorIds.length > 0) {
        await tx
          .delete(invitedVendors)
          .where(
            and(
              eq(invitedVendors.requestId, input.id),
              inArray(invitedVendors.id, removedVendorIds),
            ),
          );
      }
    }
  }

  if (!changed) {
    return {
      id: input.id,
      deadline: existing.deadline,
      updatedAt: existing.updatedAt.toISOString(),
      editUrl,
    };
  }

  await tx
    .update(quoteRequests)
    .set({
      title: nextTitle,
      summary: nextSummary,
      deliveryLocation: nextDeliveryLocation,
      neededBy: nextNeededBy,
      deadline: nextDeadline,
      currency: nextCurrency,
      updatedAt: now,
    })
    .where(
      and(
        eq(quoteRequests.id, input.id),
        eq(quoteRequests.workspaceId, validWorkspaceId),
      ),
    );

  await tx.insert(activity).values({
    id: randomUUID(),
    requestId: input.id,
    message: "Draft updated.",
    createdAt: now,
  });

  return {
    id: input.id,
    deadline: nextDeadline,
    updatedAt: now.toISOString(),
    editUrl,
  };
}

export async function updateQuoteRequest(
  workspaceId: string,
  rawInput: UpdateQuoteRequestInput,
) {
  const validWorkspaceId = requireWorkspaceId(workspaceId);
  const parsed = updateQuoteRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new QuoteRequestError(
      parsed.error.issues.map((i) => i.message).join(" "),
      "VALIDATION",
    );
  }
  const input = parsed.data;

  const updated = await db.transaction(async (tx) =>
    applyDraftUpdateTx(tx, validWorkspaceId, input),
  );

  return {
    id: updated.id,
    status: "draft" as const,
    updatedAt: updated.updatedAt,
    editUrl: updated.editUrl,
  };
}

export async function getQuoteRequestDetail(
  workspaceId: string,
  requestId: string,
) {
  const validWorkspaceId = requireWorkspaceId(workspaceId);
  if (!requestId || !requestId.trim()) {
    throw new QuoteRequestError("Quote request ID is required.", "VALIDATION");
  }

  const requestRows = await db
    .select()
    .from(quoteRequests)
    .where(
      and(
        eq(quoteRequests.id, requestId.trim()),
        eq(quoteRequests.workspaceId, validWorkspaceId),
      ),
    )
    .limit(1);

  const request = requestRows[0];
  if (!request) {
    throw new QuoteRequestError(
      "Quote request not found in this workspace.",
      "NOT_FOUND",
    );
  }

  const [items, vendors, quoteRows, activityRows] = await Promise.all([
    db
      .select()
      .from(requestItems)
      .where(eq(requestItems.requestId, request.id))
      .orderBy(asc(requestItems.position)),
    db
      .select()
      .from(invitedVendors)
      .where(eq(invitedVendors.requestId, request.id))
      .orderBy(asc(invitedVendors.name)),
    db
      .select()
      .from(quotes)
      .where(eq(quotes.requestId, request.id)),
    db
      .select()
      .from(activity)
      .where(eq(activity.requestId, request.id))
      .orderBy(desc(activity.createdAt)),
  ]);

  const quoteIds = quoteRows.map((q) => q.id);
  const lines =
    quoteIds.length > 0
      ? await db
          .select()
          .from(quoteLines)
          .where(inArray(quoteLines.quoteId, quoteIds))
      : [];

  const comparison = buildQuoteComparison(
    request,
    items,
    vendors,
    quoteRows,
    lines,
  );

  const quoteByVendorId = new Map(
    quoteRows.map((q) => [q.invitedVendorId, q]),
  );
  const vendorById = new Map(vendors.map((v) => [v.id, v]));
  const awardedQuote = request.awardedQuoteId
    ? quoteRows.find((q) => q.id === request.awardedQuoteId)
    : undefined;
  const awardedVendorName = awardedQuote
    ? (vendorById.get(awardedQuote.invitedVendorId)?.name ?? null)
    : null;

  return {
    id: request.id,
    title: request.title,
    summary: request.summary,
    deliveryLocation: request.deliveryLocation,
    neededBy: request.neededBy,
    deadline: request.deadline,
    currency: request.currency,
    status: request.status as "draft" | "published" | "awarded",
    source: request.source as "claude" | "manual",
    recommendationQuoteId: request.recommendationQuoteId ?? null,
    recommendationText: request.recommendationText ?? null,
    awardedQuoteId: request.awardedQuoteId ?? null,
    awardedVendorName,
    awardedAt:
      request.status === "awarded" ? request.updatedAt.toISOString() : null,
    updatedAt: request.updatedAt.toISOString(),
    editUrl: getRequestEditUrl(request.id),
    items: items.map((item) => ({
      id: item.id,
      position: item.position,
      name: item.name,
      specification: item.specification,
      quantity: item.quantity,
      unit: item.unit,
    })),
    vendors: vendors.map((vendor) => {
      const q = quoteByVendorId.get(vendor.id);
      return {
        id: vendor.id,
        name: vendor.name,
        token: vendor.token,
        firstOpenedAt: vendor.firstOpenedAt
          ? vendor.firstOpenedAt.toISOString()
          : null,
        repliedAt: q?.submittedAt ? q.submittedAt.toISOString() : null,
      };
    }),
    comparison,
    activity: activityRows.map((entry) => ({
      id: entry.id,
      message: entry.message,
      createdAt: entry.createdAt.toISOString(),
    })),
  };
}

export async function publishQuoteRequest(
  workspaceId: string,
  requestId: string,
  draftInput?: Omit<UpdateQuoteRequestInput, "id">,
  now: Date = new Date(),
) {
  const validWorkspaceId = requireWorkspaceId(workspaceId);
  const trimmedId = requestId.trim();
  if (!trimmedId) {
    throw new QuoteRequestError("Quote request ID is required.", "VALIDATION");
  }

  let parsedDraft: z.infer<typeof updateQuoteRequestSchema> | null = null;
  if (draftInput !== undefined) {
    const parsed = updateQuoteRequestSchema.safeParse({
      id: trimmedId,
      ...draftInput,
    });
    if (!parsed.success) {
      throw new QuoteRequestError(
        parsed.error.issues.map((i) => i.message).join(" "),
        "VALIDATION",
      );
    }
    parsedDraft = parsed.data;
  }

  return db.transaction(async (tx) => {
    let deadline: string;
    let minPublishedAtMs = Date.now();

    if (parsedDraft) {
      const updated = await applyDraftUpdateTx(tx, validWorkspaceId, parsedDraft);
      deadline = updated.deadline;
      minPublishedAtMs = Math.max(
        minPublishedAtMs,
        new Date(updated.updatedAt).getTime() + 1,
      );
    } else {
      const existingRows = await tx
        .select()
        .from(quoteRequests)
        .where(
          and(
            eq(quoteRequests.id, trimmedId),
            eq(quoteRequests.workspaceId, validWorkspaceId),
          ),
        )
        .for("update")
        .limit(1);

      const existing = existingRows[0];
      if (!existing) {
        throw new QuoteRequestError(
          "Quote request not found in this workspace.",
          "NOT_FOUND",
        );
      }
      if (existing.status !== "draft") {
        throw new QuoteRequestError(
          `This quote request is already ${existing.status}.`,
          "CONFLICT",
        );
      }
      deadline = existing.deadline;
    }

    const [items, vendors] = await Promise.all([
      tx
        .select({ id: requestItems.id })
        .from(requestItems)
        .where(eq(requestItems.requestId, trimmedId)),
      tx
        .select({ id: invitedVendors.id })
        .from(invitedVendors)
        .where(eq(invitedVendors.requestId, trimmedId)),
    ]);

    const missing: string[] = [];
    if (items.length === 0) {
      missing.push("Add at least one item before you publish.");
    }
    if (vendors.length === 0) {
      missing.push("Add at least one vendor before you publish.");
    }
    if (isDeadlinePassed(deadline, now)) {
      missing.push(
        "Choose a quote deadline that has not passed in Asia/Kolkata.",
      );
    }

    if (missing.length > 0) {
      throw new QuoteRequestError(missing.join(" "), "VALIDATION");
    }

    const publishedAt = new Date(minPublishedAtMs);
    await tx
      .update(quoteRequests)
      .set({
        status: "published",
        updatedAt: publishedAt,
      })
      .where(
        and(
          eq(quoteRequests.id, trimmedId),
          eq(quoteRequests.workspaceId, validWorkspaceId),
        ),
      );

    await tx.insert(activity).values({
      id: randomUUID(),
      requestId: trimmedId,
      message: "Quote request published.",
      createdAt: publishedAt,
    });

    return {
      id: trimmedId,
      status: "published" as const,
      updatedAt: publishedAt.toISOString(),
    };
  });
}

export async function deleteQuoteRequest(
  workspaceId: string,
  requestId: string,
) {
  const validWorkspaceId = requireWorkspaceId(workspaceId);
  const trimmedId = requestId.trim();
  if (!trimmedId) {
    throw new QuoteRequestError("Quote request ID is required.", "VALIDATION");
  }

  await db.transaction(async (tx) => {
    const existingRows = await tx
      .select({
        id: quoteRequests.id,
        status: quoteRequests.status,
      })
      .from(quoteRequests)
      .where(
        and(
          eq(quoteRequests.id, trimmedId),
          eq(quoteRequests.workspaceId, validWorkspaceId),
        ),
      )
      .for("update")
      .limit(1);

    const existing = existingRows[0];
    if (!existing) {
      throw new QuoteRequestError(
        "Quote request not found in this workspace.",
        "NOT_FOUND",
      );
    }

    if (existing.status !== "draft") {
      throw new QuoteRequestError(
        "Only drafts can be deleted.",
        "CONFLICT",
      );
    }

    await tx
      .delete(quoteRequests)
      .where(
        and(
          eq(quoteRequests.id, trimmedId),
          eq(quoteRequests.workspaceId, validWorkspaceId),
        ),
      );
  });

  return { id: trimmedId, deleted: true as const };
}

export async function listQuoteRequests(
  workspaceId: string,
  rawInput: ListQuoteRequestsInput = {},
) {
  const validWorkspaceId = requireWorkspaceId(workspaceId);
  const parsed = listQuoteRequestsSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new QuoteRequestError(
      parsed.error.issues.map((i) => i.message).join(" "),
      "VALIDATION",
    );
  }

  const conditions = [eq(quoteRequests.workspaceId, validWorkspaceId)];
  if (parsed.data.status) {
    conditions.push(eq(quoteRequests.status, parsed.data.status));
  }

  const rows = await db
    .select()
    .from(quoteRequests)
    .where(and(...conditions))
    .orderBy(desc(quoteRequests.createdAt));

  if (rows.length === 0) {
    return [];
  }

  const requestIds = rows.map((r) => r.id);
  const [vendors, submittedQuotes] = await Promise.all([
    db
      .select({ requestId: invitedVendors.requestId })
      .from(invitedVendors)
      .where(inArray(invitedVendors.requestId, requestIds)),
    db
      .select({ requestId: quotes.requestId })
      .from(quotes)
      .where(
        and(
          inArray(quotes.requestId, requestIds),
          isNotNull(quotes.submittedAt),
        ),
      ),
  ]);

  const vendorCounts = new Map<string, number>();
  for (const v of vendors) {
    vendorCounts.set(v.requestId, (vendorCounts.get(v.requestId) ?? 0) + 1);
  }

  const quoteCounts = new Map<string, number>();
  for (const q of submittedQuotes) {
    quoteCounts.set(q.requestId, (quoteCounts.get(q.requestId) ?? 0) + 1);
  }

  return rows.map((r) => ({
    id: r.id,
    title: r.title,
    status: r.status as "draft" | "published" | "awarded",
    deadline: r.deadline,
    source: r.source as "claude" | "manual",
    vendorsInvited: vendorCounts.get(r.id) ?? 0,
    quotesReceived: quoteCounts.get(r.id) ?? 0,
    editUrl: getRequestEditUrl(r.id),
  }));
}

function buildQuoteComparison(
  request: typeof quoteRequests.$inferSelect,
  items: Array<typeof requestItems.$inferSelect>,
  vendors: Array<typeof invitedVendors.$inferSelect>,
  quoteRows: Array<typeof quotes.$inferSelect>,
  lines: Array<typeof quoteLines.$inferSelect>,
) {
  const vendorById = new Map(vendors.map((v) => [v.id, v]));
  const linesByQuoteId = new Map<string, typeof lines>();
  for (const line of lines) {
    const existing = linesByQuoteId.get(line.quoteId) ?? [];
    existing.push(line);
    linesByQuoteId.set(line.quoteId, existing);
  }

  const lowestUnitPriceByItemId = new Map<string, number>();
  for (const item of items) {
    let minPrice: number | null = null;
    for (const q of quoteRows) {
      const qLines = linesByQuoteId.get(q.id) ?? [];
      const line = qLines.find((l) => l.itemId === item.id);
      if (line && line.unitPriceMinor !== null) {
        if (minPrice === null || line.unitPriceMinor < minPrice) {
          minPrice = line.unitPriceMinor;
        }
      }
    }
    if (minPrice !== null) {
      lowestUnitPriceByItemId.set(item.id, minPrice);
    }
  }

  const formattedQuotes = quoteRows.map((q) => {
    const vendor = vendorById.get(q.invitedVendorId);
    const qLines = linesByQuoteId.get(q.id) ?? [];

    let totalBeforeTaxMinor = 0;
    let totalTaxMinor = 0;
    let quotedItemCount = 0;
    const missingItems: string[] = [];

    const itemLines = items.map((item) => {
      const line = qLines.find((l) => l.itemId === item.id);
      if (!line || line.unitPriceMinor === null) {
        missingItems.push(item.name);
        return {
          itemId: item.id,
          itemName: item.name,
          quantity: item.quantity,
          unit: item.unit,
          unitPriceMinor: null,
          taxBasisPoints: line?.taxBasisPoints ?? 0,
          lineSubtotalMinor: null,
          lineTaxMinor: null,
          lineTotalMinor: null,
          isLowestUnitPrice: false,
        };
      }

      quotedItemCount += 1;
      const lineSubtotalMinor = item.quantity * line.unitPriceMinor;
      const lineTaxMinor = Math.round(
        (lineSubtotalMinor * line.taxBasisPoints) / 10_000,
      );
      const lineTotalMinor = lineSubtotalMinor + lineTaxMinor;
      totalBeforeTaxMinor += lineSubtotalMinor;
      totalTaxMinor += lineTaxMinor;

      return {
        itemId: item.id,
        itemName: item.name,
        quantity: item.quantity,
        unit: item.unit,
        unitPriceMinor: line.unitPriceMinor,
        taxBasisPoints: line.taxBasisPoints,
        lineSubtotalMinor,
        lineTaxMinor,
        lineTotalMinor,
        isLowestUnitPrice:
          lowestUnitPriceByItemId.get(item.id) === line.unitPriceMinor,
      };
    });

    const isComplete = items.length > 0 && quotedItemCount === items.length;
    const totalAfterTaxMinor = totalBeforeTaxMinor + totalTaxMinor;

    return {
      quoteId: q.id,
      invitedVendorId: q.invitedVendorId,
      vendorName: vendor?.name ?? "Unknown vendor",
      deliveryDays: q.deliveryDays,
      validUntil: q.validUntil,
      submittedAt: q.submittedAt ? q.submittedAt.toISOString() : null,
      isComplete,
      completenessLabel: `${quotedItemCount} of ${items.length} items quoted`,
      missingItems,
      totalBeforeTaxMinor,
      totalTaxMinor,
      totalAfterTaxMinor,
      untrusted_vendor_note: q.note ?? null,
      lines: itemLines,
    };
  });

  let lowestCompleteTotalMinor: number | null = null;
  for (const fq of formattedQuotes) {
    if (!fq.isComplete) continue;
    if (
      lowestCompleteTotalMinor === null ||
      fq.totalAfterTaxMinor < lowestCompleteTotalMinor
    ) {
      lowestCompleteTotalMinor = fq.totalAfterTaxMinor;
    }
  }

  const lowestCompleteQuoteIds =
    lowestCompleteTotalMinor === null
      ? []
      : formattedQuotes
          .filter(
            (fq) =>
              fq.isComplete &&
              fq.totalAfterTaxMinor === lowestCompleteTotalMinor,
          )
          .map((fq) => fq.quoteId);

  return {
    id: request.id,
    title: request.title,
    summary: request.summary,
    deliveryLocation: request.deliveryLocation,
    neededBy: request.neededBy,
    deadline: request.deadline,
    currency: request.currency,
    status: request.status as "draft" | "published" | "awarded",
    editUrl: getRequestEditUrl(request.id),
    items: items.map((i) => ({
      id: i.id,
      position: i.position,
      name: i.name,
      specification: i.specification,
      quantity: i.quantity,
      unit: i.unit,
    })),
    lowestCompleteQuoteId: lowestCompleteQuoteIds[0] ?? null,
    lowestCompleteQuoteIds,
    quotes: formattedQuotes,
  };
}

export async function getQuoteComparison(
  workspaceId: string,
  requestId: string,
) {
  const validWorkspaceId = requireWorkspaceId(workspaceId);
  if (!requestId || !requestId.trim()) {
    throw new QuoteRequestError("Quote request ID is required.", "VALIDATION");
  }

  const requestRows = await db
    .select()
    .from(quoteRequests)
    .where(
      and(
        eq(quoteRequests.id, requestId.trim()),
        eq(quoteRequests.workspaceId, validWorkspaceId),
      ),
    )
    .limit(1);

  const request = requestRows[0];
  if (!request) {
    throw new QuoteRequestError(
      "Quote request not found in this workspace.",
      "NOT_FOUND",
    );
  }

  const [items, vendors, quoteRows] = await Promise.all([
    db
      .select()
      .from(requestItems)
      .where(eq(requestItems.requestId, request.id))
      .orderBy(asc(requestItems.position)),
    db
      .select()
      .from(invitedVendors)
      .where(eq(invitedVendors.requestId, request.id))
      .orderBy(asc(invitedVendors.name)),
    db
      .select()
      .from(quotes)
      .where(eq(quotes.requestId, request.id)),
  ]);

  const quoteIds = quoteRows.map((q) => q.id);
  const lines =
    quoteIds.length > 0
      ? await db
          .select()
          .from(quoteLines)
          .where(inArray(quoteLines.quoteId, quoteIds))
      : [];

  return buildQuoteComparison(request, items, vendors, quoteRows, lines);
}

export async function saveRecommendation(
  workspaceId: string,
  rawInput: SaveRecommendationInput,
) {
  const validWorkspaceId = requireWorkspaceId(workspaceId);
  const parsed = saveRecommendationSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new QuoteRequestError(
      parsed.error.issues.map((i) => i.message).join(" "),
      "VALIDATION",
    );
  }
  const input = parsed.data;

  await db.transaction(async (tx) => {
    const requestRows = await tx
      .select({ id: quoteRequests.id })
      .from(quoteRequests)
      .where(
        and(
          eq(quoteRequests.id, input.id),
          eq(quoteRequests.workspaceId, validWorkspaceId),
        ),
      )
      .limit(1);

    if (!requestRows[0]) {
      throw new QuoteRequestError(
        "Quote request not found in this workspace.",
        "NOT_FOUND",
      );
    }

    const quoteRows = await tx
      .select({ id: quotes.id })
      .from(quotes)
      .where(
        and(
          eq(quotes.id, input.recommendedQuoteId),
          eq(quotes.requestId, input.id),
        ),
      )
      .limit(1);

    if (!quoteRows[0]) {
      throw new QuoteRequestError(
        "Recommended quote does not belong to this quote request.",
        "NOT_FOUND",
      );
    }

    await tx
      .update(quoteRequests)
      .set({
        recommendationQuoteId: input.recommendedQuoteId,
        recommendationText: input.reasoning,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(quoteRequests.id, input.id),
          eq(quoteRequests.workspaceId, validWorkspaceId),
        ),
      );

    await tx.insert(activity).values({
      id: randomUUID(),
      requestId: input.id,
      message: "Recommendation saved by Claude.",
    });
  });

  return {
    id: input.id,
    recommendedQuoteId: input.recommendedQuoteId,
    editUrl: getRequestEditUrl(input.id),
  };
}

export const updateRecommendationTextSchema = z.object({
  id: z.string().trim().min(1, "Quote request ID is required.").max(100),
  reasoning: z
    .string()
    .trim()
    .min(1, "Recommendation text is required.")
    .max(5000),
});

export async function updateRecommendationText(
  workspaceId: string,
  rawInput: z.input<typeof updateRecommendationTextSchema>,
) {
  const validWorkspaceId = requireWorkspaceId(workspaceId);
  const parsed = updateRecommendationTextSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new QuoteRequestError(
      parsed.error.issues.map((i) => i.message).join(" "),
      "VALIDATION",
    );
  }
  const input = parsed.data;
  const now = new Date();

  await db.transaction(async (tx) => {
    const requestRows = await tx
      .select({ id: quoteRequests.id, status: quoteRequests.status })
      .from(quoteRequests)
      .where(
        and(
          eq(quoteRequests.id, input.id),
          eq(quoteRequests.workspaceId, validWorkspaceId),
        ),
      )
      .for("update")
      .limit(1);

    const request = requestRows[0];
    if (!request) {
      throw new QuoteRequestError(
        "Quote request not found in this workspace.",
        "NOT_FOUND",
      );
    }

    if (request.status !== "published") {
      throw new QuoteRequestError(
        "Recommendation can only be edited while collecting quotes.",
        "CONFLICT",
      );
    }

    await tx
      .update(quoteRequests)
      .set({
        recommendationText: input.reasoning,
        updatedAt: now,
      })
      .where(
        and(
          eq(quoteRequests.id, input.id),
          eq(quoteRequests.workspaceId, validWorkspaceId),
        ),
      );
  });

  return { id: input.id, updatedAt: now.toISOString() };
}

export const chooseVendorSchema = z.object({
  requestId: z.string().trim().min(1, "Quote request ID is required.").max(100),
  quoteId: z.string().trim().min(1, "Quote ID is required.").max(100),
});

export async function chooseVendor(
  workspaceId: string,
  rawInput: z.input<typeof chooseVendorSchema>,
  now: Date = new Date(),
) {
  const validWorkspaceId = requireWorkspaceId(workspaceId);
  const parsed = chooseVendorSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new QuoteRequestError(
      parsed.error.issues.map((i) => i.message).join(" "),
      "VALIDATION",
    );
  }
  const { requestId, quoteId } = parsed.data;

  return db.transaction(async (tx) => {
    const requestRows = await tx
      .select({ id: quoteRequests.id, status: quoteRequests.status })
      .from(quoteRequests)
      .where(
        and(
          eq(quoteRequests.id, requestId),
          eq(quoteRequests.workspaceId, validWorkspaceId),
        ),
      )
      .for("update")
      .limit(1);

    const request = requestRows[0];
    if (!request) {
      throw new QuoteRequestError(
        "Quote request not found in this workspace.",
        "NOT_FOUND",
      );
    }

    if (request.status === "draft") {
      throw new QuoteRequestError(
        "Publish this quote request before choosing a vendor.",
        "CONFLICT",
      );
    }
    if (request.status === "awarded") {
      throw new QuoteRequestError(
        "A vendor has already been chosen for this quote request.",
        "CONFLICT",
      );
    }

    const quoteRows = await tx
      .select({
        id: quotes.id,
        invitedVendorId: quotes.invitedVendorId,
      })
      .from(quotes)
      .where(and(eq(quotes.id, quoteId), eq(quotes.requestId, request.id)))
      .limit(1);

    const quote = quoteRows[0];
    if (!quote) {
      throw new QuoteRequestError(
        "Selected quote does not belong to this quote request.",
        "NOT_FOUND",
      );
    }

    const [vendor] = await tx
      .select({ name: invitedVendors.name })
      .from(invitedVendors)
      .where(eq(invitedVendors.id, quote.invitedVendorId))
      .limit(1);

    const vendorName = vendor?.name ?? "Selected vendor";

    await tx
      .update(quoteRequests)
      .set({
        status: "awarded",
        awardedQuoteId: quote.id,
        updatedAt: now,
      })
      .where(
        and(
          eq(quoteRequests.id, request.id),
          eq(quoteRequests.workspaceId, validWorkspaceId),
        ),
      );

    await tx.insert(activity).values({
      id: randomUUID(),
      requestId: request.id,
      message: `Chosen vendor: ${vendorName}.`,
      createdAt: now,
    });

    return {
      id: request.id,
      status: "awarded" as const,
      awardedQuoteId: quote.id,
      awardedVendorName: vendorName,
      updatedAt: now.toISOString(),
    };
  });
}
