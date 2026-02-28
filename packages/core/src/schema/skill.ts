import { z } from "zod";

// ── Primitive validators ──────────────────────────────────────────────────────

const semver = z
  .string()
  .regex(/^\d+\.\d+\.\d+$/, "Must be semver (x.y.z)")
  .describe("Semantic version string");

const sha256Hash = z
  .string()
  .regex(/^sha256:[a-f0-9]{64}$/, "Must be sha256:<hex64>")
  .describe("SHA-256 content hash");

const slugId = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Must be kebab-case slug")
  .min(3)
  .max(64);

// ── Enums ─────────────────────────────────────────────────────────────────────

export const SkillDomain = z.enum([
  "frontend",
  "backend",
  "infrastructure",
  "data",
  "security",
  "mobile",
  "ml",
  "general",
]);
export type SkillDomain = z.infer<typeof SkillDomain>;

export const SkillVisibility = z.enum(["public", "unlisted", "private"]);
export type SkillVisibility = z.infer<typeof SkillVisibility>;

export const SkillStatus = z.enum(["draft", "pending_review", "published", "rejected", "revoked"]);
export type SkillStatus = z.infer<typeof SkillStatus>;

// ── Frontmatter schema (parsed from YAML header) ──────────────────────────────

export const SkillFrontmatterSchema = z
  .object({
    id: slugId,
    title: z.string().min(5).max(120),
    description: z.string().min(20).max(500),
    version: semver,
    domain: SkillDomain,
    tags: z.array(z.string().min(1).max(32)).max(10).default([]),
    author: z.string().min(1).max(100),
    authorId: z.string().uuid(),
    license: z.string().default("MIT"),
    contentHash: sha256Hash.optional(),
    visibility: SkillVisibility.default("public"),
    agentCompatibility: z
      .array(z.enum(["claude", "gpt-4", "gemini", "any"]))
      .default(["any"]),
    minContextTokens: z.number().int().min(0).max(200_000).default(4_000),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .strict();

export type SkillFrontmatter = z.infer<typeof SkillFrontmatterSchema>;

// ── Full parsed skill (frontmatter + structured body sections) ────────────────

export const SkillSectionSchema = z.object({
  heading: z.string().min(1).max(200),
  rules: z.array(z.string().min(1).max(2_000)).min(1).max(100),
});

export type SkillSection = z.infer<typeof SkillSectionSchema>;

export const ParsedSkillSchema = z.object({
  frontmatter: SkillFrontmatterSchema,
  sections: z.array(SkillSectionSchema).min(1).max(20),
  rawBody: z.string().max(50_000),
});

export type ParsedSkill = z.infer<typeof ParsedSkillSchema>;

// ── Lockfile entry ────────────────────────────────────────────────────────────

export const SkillLockEntrySchema = z.object({
  id: slugId,
  version: semver,
  contentHash: sha256Hash,
  resolvedUrl: z.string().url(),
  pinnedAt: z.string().datetime(),
  signature: z.string().optional(),
});

export type SkillLockEntry = z.infer<typeof SkillLockEntrySchema>;

export const SkillLockfileSchema = z.object({
  lockfileVersion: z.literal(1),
  generatedAt: z.string().datetime(),
  skills: z.record(slugId, SkillLockEntrySchema),
});

export type SkillLockfile = z.infer<typeof SkillLockfileSchema>;

// ── API request/response schemas ──────────────────────────────────────────────

export const CreateSkillRequestSchema = z.object({
  title: z.string().min(5).max(120),
  description: z.string().min(20).max(500),
  domain: SkillDomain,
  tags: z.array(z.string()).max(10).default([]),
  content: z.string().min(100).max(50_000),
  visibility: SkillVisibility.default("public"),
});

export type CreateSkillRequest = z.infer<typeof CreateSkillRequestSchema>;

export const PublishResultSchema = z.object({
  skillId: slugId,
  version: semver,
  contentHash: sha256Hash,
  status: SkillStatus,
  moderationScore: z.number().min(0).max(1),
  publishedAt: z.string().datetime().optional(),
  rejectionReason: z.string().optional(),
});

export type PublishResult = z.infer<typeof PublishResultSchema>;
