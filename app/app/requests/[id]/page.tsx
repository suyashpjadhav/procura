import { notFound } from "next/navigation";
import { QuoteRequestError, getQuoteRequestDetail } from "@/lib/quote-requests";
import { requireAppSession } from "@/lib/session";
import { RequestDetailClient } from "./request-detail-client";

export const dynamic = "force-dynamic";

export default async function RequestDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireAppSession();
  const { id } = await params;

  let detail;
  try {
    detail = await getQuoteRequestDetail(session.workspaceId, id);
  } catch (err) {
    if (err instanceof QuoteRequestError && err.code === "NOT_FOUND") {
      notFound();
    }
    throw err;
  }

  return <RequestDetailClient initialDetail={detail} />;
}
