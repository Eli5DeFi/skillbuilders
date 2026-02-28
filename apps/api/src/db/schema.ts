import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

// ── Enums ─────────────────────────────────────────────────────────────────────

export const userRoleEnum = pgEnum("user_role", ["user", "moderator", "admin"]);
export const skillStatusEnum = pgEnum("skill_status", [
  "draft",
  "pending_review",
  "published",
  "rejected",
  "revoked",
]);
export const skillDomainEnum = pgEnum("skill_domain", [
  "frontend",
  "backend",
  "infrastructure",
  "data",
  "security",
  "mobile",
  "ml",
  "general",
]);
export const skillVisibilityEnum = pgEnum("skill_visibility", ["public", "unlisted", "private"]);
export const auditActionEnum = pgEnum("audit_action", [
  "skill.create",
  "skill.update",
  "skill.publish",
  "skill.reject",
  "skill.revoke",
  "user.ban",
  "user.strike",
  "moderation.review",
  "session.create",
  "session.destroy",
]);

// ── Users ─────────────────────────────────────────────────────────────────────

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  githubId: integer("github_id").unique().notNull(),
  username: varchar("username", { length: 39 }).unique().notNull(),
  email: varchar("email", { length: 254 }),
  avatarUrl: text("avatar_url"),
  role: userRoleEnum("role").default("user").notNull(),
  strikeCount: integer("strike_count").default(0).notNull(),
  isBanned: boolean("is_banned").default(false).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// ── Skills ────────────────────────────────────────────────────────────────────

export const skills = pgTable(
  "skills",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: varchar("slug", { length: 64 }).unique().notNull(),
    title: varchar("title", { length: 120 }).notNull(),
    description: text("description").notNull(),
    domain: skillDomainEnum("domain").notNull(),
    tags: text("tags").array().default([]).notNull(),
    authorId: uuid("author_id")
      .notNull()
      .references(() => users.id),
    status: skillStatusEnum("status").default("draft").notNull(),
    visibility: skillVisibilityEnum("visibility").default("public").notNull(),
    version: varchar("version", { length: 20 }).notNull(),
    contentHash: varchar("content_hash", { length: 80 }).notNull(), // sha256:hex64
    storageKey: text("storage_key").notNull(), // R2 object key
    downloadCount: integer("download_count").default(0).notNull(),
    moderationScore: text("moderation_score"), // stored as decimal string
    rejectionReason: text("rejection_reason"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    authorIdx: index("skills_author_idx").on(t.authorId),
    domainIdx: index("skills_domain_idx").on(t.domain),
    statusIdx: index("skills_status_idx").on(t.status),
    publishedIdx: index("skills_published_idx").on(t.publishedAt),
  }),
);

// ── Skill versions (append-only history) ─────────────────────────────────────

export const skillVersions = pgTable("skill_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  skillId: uuid("skill_id")
    .notNull()
    .references(() => skills.id),
  version: varchar("version", { length: 20 }).notNull(),
  contentHash: varchar("content_hash", { length: 80 }).notNull(),
  storageKey: text("storage_key").notNull(),
  authorId: uuid("author_id")
    .notNull()
    .references(() => users.id),
  moderationScore: text("moderation_score"),
  publishedAt: timestamp("published_at", { withTimezone: true }).defaultNow().notNull(),
});

// ── Revocation list ───────────────────────────────────────────────────────────

export const revokedHashes = pgTable("revoked_hashes", {
  id: serial("id").primaryKey(),
  contentHash: varchar("content_hash", { length: 80 }).unique().notNull(),
  reason: text("reason").notNull(),
  revokedBy: uuid("revoked_by")
    .notNull()
    .references(() => users.id),
  revokedAt: timestamp("revoked_at", { withTimezone: true }).defaultNow().notNull(),
});

// ── Moderation queue ──────────────────────────────────────────────────────────

export const moderationQueue = pgTable("moderation_queue", {
  id: uuid("id").primaryKey().defaultRandom(),
  skillId: uuid("skill_id")
    .notNull()
    .references(() => skills.id),
  priority: integer("priority").default(0).notNull(), // higher = review first
  staticScore: text("static_score").notNull(),
  llmScore: text("llm_score"),
  reasons: jsonb("reasons").$type<string[]>().default([]).notNull(),
  assignedTo: uuid("assigned_to").references(() => users.id),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// ── Audit log (append-only — no UPDATE or DELETE allowed via RLS) ─────────────

export const auditLog = pgTable(
  "audit_log",
  {
    id: serial("id").primaryKey(),
    action: auditActionEnum("action").notNull(),
    actorId: uuid("actor_id").references(() => users.id),
    targetId: text("target_id"), // skill id, user id, etc.
    targetType: varchar("target_type", { length: 50 }),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    ipAddress: varchar("ip_address", { length: 45 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => ({
    actorIdx: index("audit_actor_idx").on(t.actorId),
    actionIdx: index("audit_action_idx").on(t.action),
    createdAtIdx: index("audit_created_at_idx").on(t.createdAt),
  }),
);
