import { randomUUID } from "node:crypto";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "@/db";
import * as schema from "@/db/schema";
import {
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from "@/lib/password-rules";

function createAuth() {
  return betterAuth({
    secret: process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.BETTER_AUTH_URL,
    database: drizzleAdapter(db, {
      provider: "pg",
      schema,
      usePlural: true,
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
    },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        "/sign-in/email": {
          window: 900,
          max: 20,
        },
        "/sign-up/email": {
          window: 900,
          max: 10,
        },
      },
    },
    user: {
      additionalFields: {
        workspaceId: {
          type: "string",
          required: false,
          input: false,
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const existingWorkspaceId = (
              user as Record<string, unknown>
            ).workspaceId;
            if (
              typeof existingWorkspaceId === "string" &&
              existingWorkspaceId.length > 0
            ) {
              return { data: user };
            }

            const workspaceId = randomUUID();
            const workspaceName = user.name
              ? `${user.name}'s workspace`
              : "Workspace";
            await db.insert(schema.workspaces).values({
              id: workspaceId,
              name: workspaceName,
            });

            return {
              data: {
                ...user,
                workspaceId,
              },
            };
          },
        },
      },
    },
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;

let authInstance: AuthInstance | null = null;

/**
 * Lazily creates the Better Auth instance so Next.js builds (including
 * Preview deployments without BETTER_AUTH_SECRET) succeed cleanly.
 */
export function getAuth(): AuthInstance {
  if (!authInstance) {
    authInstance = createAuth();
  }
  return authInstance;
}

/**
 * Allows tests to reset the cached Better Auth instance when swapping
 * the underlying PGlite database.
 */
export function resetAuthForTests(): void {
  authInstance = null;
}
