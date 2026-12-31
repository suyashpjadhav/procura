import { NextResponse } from "next/server";
import { listQuoteRequests } from "@/lib/quote-requests";
import { getOptionalAppSession } from "@/lib/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await getOptionalAppSession();
  if (!session) {
    return NextResponse.json({ error: "Not authorised." }, { status: 401 });
  }

  const requests = await listQuoteRequests(session.workspaceId);
  return NextResponse.json({ requests });
}
