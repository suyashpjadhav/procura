import { NextResponse } from "next/server";
import { QuoteRequestError, getQuoteRequestDetail } from "@/lib/quote-requests";
import { getOptionalAppSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  const session = await getOptionalAppSession();
  if (!session) {
    return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  }

  const { id } = await context.params;

  try {
    const request = await getQuoteRequestDetail(session.workspaceId, id);
    return NextResponse.json({ request });
  } catch (err) {
    if (err instanceof QuoteRequestError) {
      const status = err.code === "NOT_FOUND" ? 404 : 400;
      return NextResponse.json({ error: err.message }, { status });
    }
    return NextResponse.json(
      { error: "Could not load quote request." },
      { status: 500 },
    );
  }
}
