import type { Context, MiddlewareHandler } from "hono";
import { createMiddleware } from "hono/factory";
import { Redis } from "ioredis";
import { nanoid } from "nanoid";
import type { AppEnv, SessionData } from "../types.js";

export type { SessionData };

const SESSION_COOKIE = "sb_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const REDIS_URL = process.env["REDIS_URL"];
if (!REDIS_URL) throw new Error("REDIS_URL environment variable is required");

export const redis = new Redis(REDIS_URL, {
  tls: REDIS_URL.startsWith("rediss://") ? {} : undefined,
  lazyConnect: true,
  maxRetriesPerRequest: 3,
});

function sessionKey(sessionId: string): string {
  return `session:${sessionId}`;
}

export async function createSession(
  userId: string,
  meta: { ip?: string; ua?: string } = {},
): Promise<string> {
  const sessionId = nanoid(32);
  const now = Date.now();
  const session: SessionData = {
    sessionId,
    userId,
    createdAt: now,
    expiresAt: now + SESSION_TTL_SECONDS * 1000,
  };
  await redis.setex(sessionKey(sessionId), SESSION_TTL_SECONDS, JSON.stringify(session));
  return sessionId;
}

export async function getSession(sessionId: string): Promise<SessionData | null> {
  const raw = await redis.get(sessionKey(sessionId));
  if (!raw) return null;
  try {
    return JSON.parse(raw) as SessionData;
  } catch {
    return null;
  }
}

export async function destroySession(sessionId: string): Promise<void> {
  await redis.del(sessionKey(sessionId));
}

/**
 * Session middleware — attaches session to context if valid cookie present.
 */
export const sessionMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const cookieHeader = c.req.header("cookie") ?? "";
  const match = new RegExp(`(?:^|;\\s*)${SESSION_COOKIE}=([^;]+)`).exec(cookieHeader);

  if (match?.[1]) {
    const session = await getSession(match[1]);
    if (session && session.expiresAt > Date.now()) {
      c.set("session", session);
      c.set("userId", session.userId);
    }
  }

  await next();
});

/**
 * Auth gate — returns 401 if no valid session.
 */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  // Variables are always present in AppVariables but may not have been set yet.
  // We check the raw variable via a cast here since Hono sets undefined for unset vars.
  const session = c.get("session") as SessionData | undefined;
  if (!session) {
    return c.json({ error: "Authentication required" }, 401);
  }
  await next();
});

/**
 * Rate limiter using Redis sliding window.
 */
export function rateLimiter(opts: {
  window: number;
  max: number;
  keyFn?: (c: Context) => string;
}): MiddlewareHandler {
  return createMiddleware(async (c, next) => {
    const key = opts.keyFn
      ? opts.keyFn(c)
      : `ratelimit:${c.req.header("x-forwarded-for") ?? "anon"}:${c.req.path}`;

    const now = Date.now();
    const windowStart = now - opts.window * 1000;

    const pipeline = redis.pipeline();
    pipeline.zremrangebyscore(key, 0, windowStart);
    pipeline.zadd(key, now, `${now}-${Math.random()}`);
    pipeline.zcard(key);
    pipeline.expire(key, opts.window);

    const results = await pipeline.exec();
    const count = (results?.[2]?.[1] as number) ?? 0;

    if (count > opts.max) {
      return c.json({ error: "Too many requests" }, 429);
    }

    await next();
  });
}
