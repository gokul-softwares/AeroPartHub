import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const authUsers = pgTable(
  "auth_users",
  {
    id: text("id").primaryKey(),
    email: text("email"),
    phone: text("phone"),
    fullName: text("full_name").notNull(),
    passwordHash: text("password_hash"),
    googleSubject: text("google_subject"),
    role: text("role").notNull().default("customer"),
    permissions: text("permissions").array().notNull().default([]),
    emailVerified: boolean("email_verified").notNull().default(false),
    phoneVerified: boolean("phone_verified").notNull().default(false),
    failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("auth_users_email_unique").on(table.email),
    uniqueIndex("auth_users_phone_unique").on(table.phone),
    uniqueIndex("auth_users_google_subject_unique").on(table.googleSubject),
    index("auth_users_role_idx").on(table.role),
  ],
);

export const authChallenges = pgTable(
  "auth_challenges",
  {
    id: text("id").primaryKey(),
    flowTokenHash: text("flow_token_hash").notNull(),
    identifier: text("identifier").notNull(),
    channel: text("channel").notNull(),
    purpose: text("purpose").notNull(),
    codeHash: text("code_hash").notNull(),
    userId: text("user_id").references(() => authUsers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    resendAvailableAt: timestamp("resend_available_at", { withTimezone: true }).notNull(),
    attemptCount: integer("attempt_count").notNull().default(0),
    cooldownUntil: timestamp("cooldown_until", { withTimezone: true }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("auth_challenges_flow_token_hash_unique").on(table.flowTokenHash),
    index("auth_challenges_identifier_purpose_idx").on(table.identifier, table.purpose),
    index("auth_challenges_expiry_idx").on(table.expiresAt),
  ],
);

export const authSessions = pgTable(
  "auth_sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("auth_sessions_user_id_idx").on(table.userId), index("auth_sessions_expiry_idx").on(table.expiresAt)],
);

export const authResetTokens = pgTable(
  "auth_reset_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: text("user_id").notNull().references(() => authUsers.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("auth_reset_tokens_user_id_idx").on(table.userId), index("auth_reset_tokens_expiry_idx").on(table.expiresAt)],
);
