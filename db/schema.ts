import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const workspaces = pgTable("workspaces", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const users = pgTable(
  "users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").default(false).notNull(),
    image: text("image"),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("users_workspace_id_idx").on(table.workspaceId)],
);

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
});

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at", {
    withTimezone: true,
  }),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
    withTimezone: true,
  }),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const verifications = pgTable("verifications", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow(),
});

export const rateLimits = pgTable("rate_limits", {
  id: text("id").primaryKey(),
  key: text("key").notNull(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

export const apiKeys = pgTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyHash: text("key_hash").notNull().unique(),
    lastFour: text("last_four").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (table) => [index("api_keys_workspace_id_idx").on(table.workspaceId)],
);

export const quoteRequests = pgTable(
  "quote_requests",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    deliveryLocation: text("delivery_location").notNull(),
    neededBy: date("needed_by", { mode: "string" }).notNull(),
    deadline: date("deadline", { mode: "string" }).notNull(),
    currency: text("currency").notNull().default("INR"),
    status: text("status").notNull().default("draft"),
    source: text("source").notNull().default("claude"),
    recommendationQuoteId: text("recommendation_quote_id"),
    recommendationText: text("recommendation_text"),
    awardedQuoteId: text("awarded_quote_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("quote_requests_workspace_id_idx").on(table.workspaceId),
    check(
      "quote_requests_status_check",
      sql`${table.status} IN ('draft', 'published', 'awarded')`,
    ),
    check(
      "quote_requests_source_check",
      sql`${table.source} IN ('claude', 'manual')`,
    ),
  ],
);

export const requestItems = pgTable(
  "request_items",
  {
    id: text("id").primaryKey(),
    requestId: text("request_id")
      .notNull()
      .references(() => quoteRequests.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    name: text("name").notNull(),
    specification: text("specification").notNull().default(""),
    quantity: integer("quantity").notNull(),
    unit: text("unit").notNull(),
  },
  (table) => [index("request_items_request_id_idx").on(table.requestId)],
);

export const invitedVendors = pgTable(
  "invited_vendors",
  {
    id: text("id").primaryKey(),
    requestId: text("request_id")
      .notNull()
      .references(() => quoteRequests.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    token: text("token").notNull().unique(),
    firstOpenedAt: timestamp("first_opened_at", { withTimezone: true }),
  },
  (table) => [index("invited_vendors_request_id_idx").on(table.requestId)],
);

export const quotes = pgTable(
  "quotes",
  {
    id: text("id").primaryKey(),
    requestId: text("request_id")
      .notNull()
      .references(() => quoteRequests.id, { onDelete: "cascade" }),
    invitedVendorId: text("invited_vendor_id")
      .notNull()
      .unique()
      .references(() => invitedVendors.id, { onDelete: "cascade" }),
    deliveryDays: integer("delivery_days"),
    validUntil: date("valid_until", { mode: "string" }),
    note: text("note"),
    submittedAt: timestamp("submitted_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("quotes_request_id_idx").on(table.requestId)],
);

export const quoteLines = pgTable(
  "quote_lines",
  {
    id: text("id").primaryKey(),
    quoteId: text("quote_id")
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => requestItems.id, { onDelete: "cascade" }),
    unitPriceMinor: bigint("unit_price_minor", { mode: "number" }),
    taxBasisPoints: integer("tax_basis_points").notNull().default(0),
  },
  (table) => [
    index("quote_lines_quote_id_idx").on(table.quoteId),
    uniqueIndex("quote_lines_quote_item_unique").on(
      table.quoteId,
      table.itemId,
    ),
  ],
);

export const activity = pgTable(
  "activity",
  {
    id: text("id").primaryKey(),
    requestId: text("request_id")
      .notNull()
      .references(() => quoteRequests.id, { onDelete: "cascade" }),
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [index("activity_request_id_idx").on(table.requestId)],
);
