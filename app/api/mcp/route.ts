import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { z } from "zod";
import { findWorkspaceByKey } from "@/lib/api-keys";

const handler = createMcpHandler(
  (server) => {
    server.registerTool(
      "ping",
      {
        title: "Check connection",
        description: "Check that Procura is connected.",
        inputSchema: z.object({}),
        annotations: { readOnlyHint: true },
      },
      async (_args, ctx) => {
        const workspaceId = ctx.http?.authInfo?.extra?.workspaceId as
          | string
          | undefined;
        if (!workspaceId) {
          return {
            isError: true,
            content: [{ type: "text", text: "Not authorised." }],
          };
        }
        return { content: [{ type: "text", text: "Procura is connected." }] };
      },
    );
  },
  { serverInfo: { name: "Procura", version: "1.0.0" } },
);

const authed = withMcpAuth(
  handler,
  async (_req, token) => {
    if (!token) return undefined;
    const workspace = await findWorkspaceByKey(token);
    if (!workspace) return undefined;
    return {
      token,
      clientId: workspace.workspaceId,
      scopes: [],
      extra: { workspaceId: workspace.workspaceId },
    };
  },
  { required: true },
);

export { authed as GET, authed as POST };
