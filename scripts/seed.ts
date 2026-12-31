import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { users, workspaces } from "@/db/schema";
import { createApiKey } from "@/lib/api-keys";
import { getAuth } from "@/lib/auth";

export interface SeedResult {
  workspaceId: string;
  userId: string;
  apiKey: string;
}

/**
 * Creates one demo workspace, one demo user (via Better Auth sign-up),
 * and one API key in that same workspace. Refuses to run if the demo
 * workspace or user already exists.
 */
export async function seedDemoWorkspace(options: {
  email: string;
  password: string;
  workspaceName?: string;
}): Promise<SeedResult> {
  const email = options.email.trim().toLowerCase();
  const password = options.password;
  const workspaceName = options.workspaceName?.trim() || "Demo Company";

  if (!email || !password) {
    throw new Error("DEMO_EMAIL and DEMO_PASSWORD are required.");
  }

  const [existingWorkspace] = await db
    .select({ id: workspaces.id })
    .from(workspaces)
    .where(eq(workspaces.name, workspaceName))
    .limit(1);

  if (existingWorkspace) {
    throw new Error(
      `Workspace "${workspaceName}" already exists. Refusing to run seed.`,
    );
  }

  const [existingUser] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  if (existingUser) {
    throw new Error(`User "${email}" already exists. Refusing to run seed.`);
  }

  const signUpResult = await getAuth().api.signUpEmail({
    body: {
      name: "Demo Buyer",
      email,
      password,
    },
  });

  const userId = signUpResult.user.id;
  const [createdUser] = await db
    .select({ workspaceId: users.workspaceId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!createdUser?.workspaceId) {
    throw new Error("Demo user was created without a workspace.");
  }

  const workspaceId = createdUser.workspaceId;
  await db
    .update(workspaces)
    .set({ name: workspaceName })
    .where(eq(workspaces.id, workspaceId));

  const apiKeyRecord = await createApiKey(workspaceId, "Claude");

  return {
    workspaceId,
    userId,
    apiKey: apiKeyRecord.key,
  };
}

const isCliEntry =
  typeof process.argv[1] === "string" &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCliEntry) {
  const email = process.env.DEMO_EMAIL ?? "";
  const password = process.env.DEMO_PASSWORD ?? "";

  if (!email.trim() || !password) {
    console.error("DEMO_EMAIL and DEMO_PASSWORD must be set.");
    process.exit(1);
  }

  seedDemoWorkspace({ email, password })
    .then((result) => {
      console.log(`Seed complete.`);
      console.log(`Workspace ID: ${result.workspaceId}`);
      console.log(`Demo email: ${email.trim().toLowerCase()}`);
      console.log(`API Key (shown once): ${result.apiKey}`);
      process.exit(0);
    })
    .catch((err: unknown) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
