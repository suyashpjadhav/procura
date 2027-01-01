import { NextResponse } from "next/server";
import { checkVendorRateLimit, markVendorOpened } from "@/lib/vendor-quotes";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  context: { params: Promise<{ token: string }> },
) {
  const { token } = await context.params;
  const allowed = await checkVendorRateLimit(`opened:${token}`, 30, 60_000);
  if (!allowed) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  const result = await markVendorOpened(token);
  return NextResponse.json(result);
}
