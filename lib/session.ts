import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth";

export interface AppSession {
  user: {
    id: string;
    email: string;
    name: string;
    workspaceId: string;
  };
  workspaceId: string;
}

export async function getOptionalAppSession(): Promise<AppSession | null> {
  const session = await getAuth().api.getSession({
    headers: await headers(),
  });
  if (!session?.user) {
    return null;
  }
  const workspaceId = (session.user as { workspaceId?: string }).workspaceId;
  if (!workspaceId) {
    return null;
  }
  return {
    user: {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      workspaceId,
    },
    workspaceId,
  };
}

export async function requireAppSession(): Promise<AppSession> {
  const session = await getOptionalAppSession();
  if (!session) {
    redirect("/login");
  }
  return session;
}
