import { listApiKeys } from "@/lib/api-keys";
import { requireAppSession } from "@/lib/session";
import { ConnectClient } from "./connect-client";

export const dynamic = "force-dynamic";

export default async function ConnectPage() {
  const session = await requireAppSession();
  const baseUrl = (
    process.env.BETTER_AUTH_URL ?? "http://localhost:3000"
  ).replace(/\/+$/, "");
  const mcpUrl = `${baseUrl}/api/mcp`;

  const keys = await listApiKeys(session.workspaceId);

  return (
    <ConnectClient
      mcpUrl={mcpUrl}
      initialKeys={keys.map((k) => ({
        id: k.id,
        name: k.name,
        lastFour: k.lastFour,
        createdAt: k.createdAt.toISOString(),
      }))}
    />
  );
}
