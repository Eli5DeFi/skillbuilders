import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { eq, desc, and } from "drizzle-orm";
import { z } from "zod";
import { nanoid } from "nanoid";
import { db, skills, auditLog } from "../db/index.js";
import { requireAuth, rateLimiter } from "../middleware/index.js";
import type { AppEnv, SessionData } from "../types.js";
import { CreateSkillRequestSchema } from "@skillbuilders/core/schema";
import { computeContentHash } from "@skillbuilders/core/format";
import { runStaticModeration } from "@skillbuilders/security/pipeline";

export const skillsRouter = new Hono<AppEnv>();

// List published skills
skillsRouter.get(
  "/",
  zValidator(
    "query",
    z.object({
      domain: z.string().optional(),
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(50).default(20),
    }),
  ),
  async (c) => {
    const { domain, page, limit } = c.req.valid("query");
    const offset = (page - 1) * limit;

    const conditions = [eq(skills.status, "published"), eq(skills.visibility, "public")];
    if (domain) {
      conditions.push(eq(skills.domain, domain as typeof skills.domain._.data));
    }

    const rows = await db
      .select({
        id: skills.id,
        slug: skills.slug,
        title: skills.title,
        description: skills.description,
        domain: skills.domain,
        tags: skills.tags,
        version: skills.version,
        downloadCount: skills.downloadCount,
        publishedAt: skills.publishedAt,
      })
      .from(skills)
      .where(and(...conditions))
      .orderBy(desc(skills.downloadCount))
      .limit(limit)
      .offset(offset);

    return c.json({ skills: rows, page, limit });
  },
);

// Get single skill metadata
skillsRouter.get("/:slug", async (c) => {
  const slug = c.req.param("slug");
  const [skill] = await db
    .select()
    .from(skills)
    .where(and(eq(skills.slug, slug), eq(skills.status, "published")))
    .limit(1);

  if (!skill) return c.json({ error: "Not found" }, 404);
  return c.json(skill);
});

// Create draft skill
skillsRouter.post(
  "/",
  requireAuth,
  rateLimiter({ window: 60, max: 10 }),
  zValidator("json", CreateSkillRequestSchema),
  async (c) => {
    const session = c.get("session") as SessionData;
    const body = c.req.valid("json");

    const contentHash = computeContentHash(body.content);

    const modResult = runStaticModeration({
      content: body.content,
      authorId: session.userId,
    });

    if (modResult.verdict === "rejected") {
      return c.json({ error: "Content rejected by moderation", reasons: modResult.reasons }, 422);
    }

    const slug = `${body.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50)}-${nanoid(6)}`;

    const storageKey = `skills/${session.userId}/${slug}/v1.skill.md`;

    const [skill] = await db
      .insert(skills)
      .values({
        slug,
        title: body.title,
        description: body.description,
        domain: body.domain,
        tags: body.tags,
        authorId: session.userId,
        status: modResult.verdict === "needs_human_review" ? "pending_review" : "draft",
        visibility: body.visibility,
        version: "1.0.0",
        contentHash,
        storageKey,
        moderationScore: String(modResult.combinedScore),
      })
      .returning();

    if (!skill) return c.json({ error: "Failed to create skill" }, 500);

    await db.insert(auditLog).values({
      action: "skill.create",
      actorId: session.userId,
      targetId: skill.id,
      targetType: "skill",
      metadata: { slug, contentHash, verdict: modResult.verdict },
    });

    return c.json(
      { skill, moderation: { verdict: modResult.verdict, score: modResult.combinedScore } },
      201,
    );
  },
);

// Get raw skill content by slug
skillsRouter.get("/:slug/content", async (c) => {
  const slug = c.req.param("slug");
  const [skill] = await db
    .select({ id: skills.id, storageKey: skills.storageKey, status: skills.status, content: skills.contentHash })
    .from(skills)
    .where(and(eq(skills.slug, slug), eq(skills.status, "published")))
    .limit(1);

  if (!skill) return c.json({ error: "Not found" }, 404);

  // Content is stored in R2 — for now, serve from a content column or return 501
  // TODO: integrate R2 when object storage is wired up
  return c.json({ error: "Content storage not yet configured" }, 501);
});

// Publish a skill (author, must own it and be in draft/pending_review)
skillsRouter.put(
  "/:id/publish",
  requireAuth,
  rateLimiter({ window: 60, max: 10 }),
  async (c) => {
    const session = c.get("session") as SessionData;
    const id = c.req.param("id");

    const [skill] = await db.select().from(skills).where(eq(skills.id, id)).limit(1);
    if (!skill) return c.json({ error: "Not found" }, 404);

    if (skill.authorId !== session.userId) {
      return c.json({ error: "Forbidden" }, 403);
    }

    if (skill.status === "published") {
      return c.json({ error: "Skill is already published" }, 409);
    }

    if (skill.status === "rejected" || skill.status === "revoked") {
      return c.json({ error: `Cannot publish a ${skill.status} skill` }, 422);
    }

    // Skills that went through static moderation without human-review flag can be auto-published
    if (skill.status === "pending_review") {
      return c.json(
        { error: "Skill is pending moderator review and cannot be self-published" },
        422,
      );
    }

    const now = new Date();
    const [updated] = await db
      .update(skills)
      .set({ status: "published", publishedAt: now, updatedAt: now })
      .where(eq(skills.id, id))
      .returning();

    if (!updated) return c.json({ error: "Failed to publish skill" }, 500);

    await db.insert(auditLog).values({
      action: "skill.publish",
      actorId: session.userId,
      targetId: id,
      targetType: "skill",
      metadata: { slug: skill.slug, version: skill.version },
    });

    return c.json({ skill: updated });
  },
);

// Revoke a skill (author)
skillsRouter.delete("/:id", requireAuth, async (c) => {
  const session = c.get("session") as SessionData;
  const id = c.req.param("id");

  const [skill] = await db.select().from(skills).where(eq(skills.id, id)).limit(1);
  if (!skill) return c.json({ error: "Not found" }, 404);

  if (skill.authorId !== session.userId) {
    return c.json({ error: "Forbidden" }, 403);
  }

  await db.update(skills).set({ status: "revoked", updatedAt: new Date() }).where(eq(skills.id, id));

  await db.insert(auditLog).values({
    action: "skill.revoke",
    actorId: session.userId,
    targetId: id,
    targetType: "skill",
  });

  return c.json({ success: true });
});
