"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  QuoteRequestError,
  chooseVendor,
  chooseVendorSchema,
  deleteQuoteRequest,
  publishQuoteRequest,
  updateQuoteRequest,
  updateQuoteRequestSchema,
  updateRecommendationText,
  updateRecommendationTextSchema,
} from "@/lib/quote-requests";
import { requireAppSession } from "@/lib/session";

export interface ActionResult {
  ok: boolean;
  updatedAt?: string;
  fieldErrors?: Record<string, string>;
  formError?: string;
  conflict?: boolean;
}

function mapZodErrors(error: z.ZodError): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_form";
    if (!fieldErrors[key]) {
      fieldErrors[key] = issue.message;
    }
  }
  return fieldErrors;
}

export async function saveDraftAction(
  rawInput: unknown,
): Promise<ActionResult> {
  const session = await requireAppSession();
  const parsed = updateQuoteRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: mapZodErrors(parsed.error),
      formError: "Fix the highlighted fields before saving.",
    };
  }

  try {
    const result = await updateQuoteRequest(session.workspaceId, parsed.data);
    revalidatePath("/app");
    revalidatePath(`/app/requests/${parsed.data.id}`);
    return { ok: true, updatedAt: result.updatedAt };
  } catch (err) {
    if (err instanceof QuoteRequestError) {
      return {
        ok: false,
        conflict:
          err.code === "CONFLICT" && err.message.includes("updated elsewhere"),
        formError: err.message,
      };
    }
    return {
      ok: false,
      formError: "Could not save changes. Please try again.",
    };
  }
}

export async function publishRequestAction(
  rawInput: unknown,
): Promise<ActionResult> {
  const session = await requireAppSession();
  const parsed = updateQuoteRequestSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      fieldErrors: mapZodErrors(parsed.error),
      formError: "Fix the highlighted fields before publishing.",
    };
  }

  const { id, ...draftFields } = parsed.data;

  try {
    const result = await publishQuoteRequest(
      session.workspaceId,
      id,
      draftFields,
    );
    revalidatePath("/app");
    revalidatePath(`/app/requests/${id}`);
    return { ok: true, updatedAt: result.updatedAt };
  } catch (err) {
    if (err instanceof QuoteRequestError) {
      return {
        ok: false,
        conflict:
          err.code === "CONFLICT" && err.message.includes("updated elsewhere"),
        formError: err.message,
      };
    }
    return {
      ok: false,
      formError: "Could not publish this quote request. Please try again.",
    };
  }
}

const deleteSchema = z.object({
  id: z.string().trim().min(1, "Quote request ID is required.").max(100),
});

export async function deleteDraftAction(
  rawInput: unknown,
): Promise<ActionResult> {
  const session = await requireAppSession();
  const parsed = deleteSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      formError: "Invalid quote request ID.",
    };
  }

  try {
    await deleteQuoteRequest(session.workspaceId, parsed.data.id);
    revalidatePath("/app");
    return { ok: true };
  } catch (err) {
    if (err instanceof QuoteRequestError) {
      return {
        ok: false,
        formError: err.message,
      };
    }
    return {
      ok: false,
      formError: "Could not delete this draft. Please try again.",
    };
  }
}

export async function saveRecommendationTextAction(
  rawInput: unknown,
): Promise<ActionResult> {
  const session = await requireAppSession();
  const parsed = updateRecommendationTextSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      formError: parsed.error.issues.map((i) => i.message).join(" "),
    };
  }

  try {
    const result = await updateRecommendationText(
      session.workspaceId,
      parsed.data,
    );
    revalidatePath(`/app/requests/${parsed.data.id}`);
    return { ok: true, updatedAt: result.updatedAt };
  } catch (err) {
    if (err instanceof QuoteRequestError) {
      return { ok: false, formError: err.message };
    }
    return {
      ok: false,
      formError: "Could not save recommendation. Please try again.",
    };
  }
}

export async function chooseVendorAction(
  rawInput: unknown,
): Promise<ActionResult> {
  const session = await requireAppSession();
  const parsed = chooseVendorSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      formError: "Invalid selection.",
    };
  }

  try {
    const result = await chooseVendor(session.workspaceId, parsed.data);
    revalidatePath("/app");
    revalidatePath(`/app/requests/${parsed.data.requestId}`);
    return { ok: true, updatedAt: result.updatedAt };
  } catch (err) {
    if (err instanceof QuoteRequestError) {
      return { ok: false, formError: err.message };
    }
    return {
      ok: false,
      formError: "Could not record your choice. Please try again.",
    };
  }
}
