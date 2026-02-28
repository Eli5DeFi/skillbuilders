import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { logger as honoLogger } from "hono/logger";
import { authRouter, skillsRouter, wizardRouter } from "./routes/index.js";
import { sessionMiddleware, rateLimiter } from "./middleware/index.js";
import { logger } from "./observability/logger.js";
import type { AppEnv } from "./types.js";

const WEB_URL = process.env["WEB_URL"] ?? "http://localhost:3000";
const PORT = Number(process.env["PORT"] ?? 3001);

const app = new Hono<AppEnv>();

// ── Security headers ──────────────────────────────────────────────────────────
app.use("*", secureHeaders());

// ── CORS — only allow the web app origin ─────────────────────────────────────
app.use(
  "*",
  cors({
    origin: WEB_URL,
    credentials: true,
    allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  }),
);

// ── Request logging ───────────────────────────────────────────────────────────
app.use("*", honoLogger());

// ── Session parsing ───────────────────────────────────────────────────────────
app.use("*", sessionMiddleware);

// ── Global rate limit ─────────────────────────────────────────────────────────
app.use("*", rateLimiter({ window: 60, max: 200 }));

// ── Routes ────────────────────────────────────────────────────────────────────
app.route("/auth", authRouter);
app.route("/skills", skillsRouter);
app.route("/wizard", wizardRouter);

// ── Health check ──────────────────────────────────────────────────────────────
app.get("/health", (c) => c.json({ status: "ok", ts: new Date().toISOString() }));

// ── 404 handler ───────────────────────────────────────────────────────────────
app.notFound((c) => c.json({ error: "Not found" }, 404));

// ── Error handler ─────────────────────────────────────────────────────────────
app.onError((err, c) => {
  logger.error({ err, path: c.req.path }, "Unhandled error");
  return c.json({ error: "Internal server error" }, 500);
});

// ── Start ─────────────────────────────────────────────────────────────────────
serve({ fetch: app.fetch, port: PORT }, () => {
  logger.info({ port: PORT }, "API server started");
});

export default app;
