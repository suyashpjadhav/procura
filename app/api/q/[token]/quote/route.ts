import { NextResponse } from "next/server";
import { QuoteRequestError } from "@/lib/quote-requests";
import { checkVendorRateLimit, submitVendorQuote } from "@/lib/vendor-quotes";

export const dynamic = "force-dynamic";

export async function POST(
  req: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const allowed = await checkVendorRateLimit(`quote:${token}`, 20, 60_000);
  if (!allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment and try again." },
      { status: 429 },
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 },
    );
  }

  try {
    const result = await submitVendorQuote(token, body as never);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof QuoteRequestError) {
      const status =
        err.code === "NOT_FOUND"
          ? 404
          : err.code === "RATE_LIMIT"
            ? 429
            : err.code === "CONFLICT"
              ? 409
              : 400;
      return NextResponse.json({ error: err.message }, { status });
    }
    return NextResponse.json(
      { error: "Could not save your quote. Please try again." },
      { status: 500 },
    );
  }
}
