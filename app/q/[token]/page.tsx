import type { Metadata } from "next";
import { getVendorView } from "@/lib/vendor-quotes";
import { VendorQuoteClient } from "./vendor-quote-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Submit Quote | Procura",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function VendorQuotePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const view = await getVendorView(token);

  return <VendorQuoteClient token={token} view={view} />;
}
