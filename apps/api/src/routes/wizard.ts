import { Hono } from "hono";
import Anthropic from "@anthropic-ai/sdk";
import { nanoid } from "nanoid";
import { redis, rateLimiter } from "../middleware/index.js";
import { WIZARD_SYSTEM_PROMPT, DOMAIN_OPENING_QUESTIONS, buildSkillSynthesisPrompt } from "@skillbuilders/ai/prompts";
import type { AppEnv } from "../types.js";

const WIZARD_TTL = 7200; // 2 hours

function wizardKey(sessionId: string): string {
  return `wizard:${sessionId}`;
}

const anthropic = new Anthropic({ apiKey: process.env["ANTHROPIC_API_KEY"] });

export const wizardRouter = new Hono<AppEnv>();

// POST /wizard/start
wizardRouter.post(
  "/start",
  rateLimiter({ window: 60, max: 5 }),
  async (c) => {
    let body: { domain?: string; title?: string; description?: string };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON" }, 400);
    }

    const { domain, title, description } = body;
    if (!domain || !title || !description) {
      return c.json({ error: "domain, title, and description are required" }, 400);
    }

    const openingQuestion = DOMAIN_OPENING_QUESTIONS[domain as keyof typeof DOMAIN_OPENING_QUESTIONS];
    if (!openingQuestion) {
      return c.json({ error: "Invalid domain" }, 400);
    }

    const sessionId = nanoid(32);
    const session = {
      userId: null,
      domain,
      title,
      description,
      answers: [],
      messages: [
        { role: "assistant", content: openingQuestion },
      ],
      createdAt: Date.now(),
    };

    await redis.setex(wizardKey(sessionId), WIZARD_TTL, JSON.stringify(session));

    return c.json({ sessionId, question: openingQuestion });
  },
);

// POST /wizard/:sessionId/step
wizardRouter.post(
  "/:sessionId/step",
  rateLimiter({ window: 60, max: 20 }),
  async (c) => {
    const sessionId = c.req.param("sessionId");
    const raw = await redis.get(wizardKey(sessionId));
    if (!raw) return c.json({ error: "Wizard session not found" }, 404);

    let session: {
      userId: string | null;
      domain: string;
      title: string;
      description: string;
      answers: Array<{ question: string; answer: string }>;
      messages: Array<{ role: "user" | "assistant"; content: string }>;
      createdAt: number;
    };
    try {
      session = JSON.parse(raw);
    } catch {
      return c.json({ error: "Invalid session data" }, 500);
    }

    let body: { answer?: string };
    try {
      body = await c.req.json();
    } catch {
      return c.json({ error: "Invalid JSON" }, 400);
    }

    const { answer } = body;
    if (!answer) {
      return c.json({ error: "answer is required" }, 400);
    }

    // Get the last assistant message as the current question
    const lastAssistantMsg = [...session.messages].reverse().find((m) => m.role === "assistant");
    if (lastAssistantMsg) {
      session.answers.push({ question: lastAssistantMsg.content, answer });
    }

    // Append user answer to messages
    session.messages.push({ role: "user", content: answer });

    // Build messages for Claude (skip the first assistant message since it's the opening question)
    const claudeMessages = session.messages.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    }));

    const response = await anthropic.messages.create({
      model: "claude-haiku-4-5-20251001",
      max_tokens: 512,
      system: WIZARD_SYSTEM_PROMPT,
      messages: claudeMessages,
    });

    const nextQuestion =
      response.content[0]?.type === "text" ? response.content[0].text.trim() : "Can you tell me more?";

    session.messages.push({ role: "assistant", content: nextQuestion });

    await redis.setex(wizardKey(sessionId), WIZARD_TTL, JSON.stringify(session));

    return c.json({ question: nextQuestion });
  },
);

// POST /wizard/:sessionId/generate
wizardRouter.post(
  "/:sessionId/generate",
  rateLimiter({ window: 60, max: 3 }),
  async (c) => {
    const sessionId = c.req.param("sessionId");
    const raw = await redis.get(wizardKey(sessionId));
    if (!raw) return c.json({ error: "Wizard session not found" }, 404);

    let session: {
      userId: string | null;
      domain: string;
      title: string;
      description: string;
      answers: Array<{ question: string; answer: string }>;
      messages: Array<{ role: "user" | "assistant"; content: string }>;
      createdAt: number;
    };
    try {
      session = JSON.parse(raw);
    } catch {
      return c.json({ error: "Invalid session data" }, 500);
    }

    const userAnswers: Record<string, string> = {};
    for (const { question, answer } of session.answers) {
      userAnswers[question] = answer;
    }

    const synthesisPrompt = buildSkillSynthesisPrompt({
      domain: session.domain as Parameters<typeof buildSkillSynthesisPrompt>[0]["domain"],
      title: session.title,
      description: session.description,
      userAnswers,
      iterationCount: session.answers.length,
    });

    const response = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 4096,
      system: WIZARD_SYSTEM_PROMPT,
      messages: [{ role: "user", content: synthesisPrompt }],
    });

    let draftContent =
      response.content[0]?.type === "text" ? response.content[0].text.trim() : "";

    // Strip code fences if present
    draftContent = draftContent
      .replace(/^```(?:markdown|md)?\s*/i, "")
      .replace(/\s*```\s*$/, "")
      .trim();

    return c.json({ draftContent });
  },
);
