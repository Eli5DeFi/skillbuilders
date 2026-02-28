import { Hono } from "hono";
import { eq } from "drizzle-orm";
import { db, users, auditLog } from "../db/index.js";
import { createSession, destroySession, requireAuth, redis } from "../middleware/index.js";
import type { AppEnv, SessionData } from "../types.js";

const GITHUB_CLIENT_ID = process.env["GITHUB_CLIENT_ID"] ?? "";
const GITHUB_CLIENT_SECRET = process.env["GITHUB_CLIENT_SECRET"] ?? "";
const WEB_URL = process.env["WEB_URL"] ?? "http://localhost:3000";
const API_URL = process.env["API_URL"] ?? "http://localhost:3001";

export const authRouter = new Hono<AppEnv>();

// Redirect to GitHub OAuth
authRouter.get("/github", (c) => {
  const cliState = c.req.query("cli_state");
  const oauthState = crypto.randomUUID();
  const state = cliState ? `${oauthState}|${cliState}` : oauthState;
  const params = new URLSearchParams({
    client_id: GITHUB_CLIENT_ID,
    redirect_uri: `${API_URL}/auth/github/callback`,
    scope: "read:user user:email",
    state,
  });
  c.header(
    "Set-Cookie",
    `oauth_state=${state}; HttpOnly; Secure; SameSite=Lax; Max-Age=300; Path=/`,
  );
  return c.redirect(`https://github.com/login/oauth/authorize?${params.toString()}`);
});

// GitHub OAuth callback
authRouter.get("/github/callback", async (c) => {
  const code = c.req.query("code");
  const state = c.req.query("state");

  const cookieHeader = c.req.header("cookie") ?? "";
  const stateMatch = /(?:^|;\s*)oauth_state=([^;]+)/.exec(cookieHeader);
  if (!state || stateMatch?.[1] !== state) {
    return c.json({ error: "Invalid OAuth state" }, 400);
  }
  if (!code) return c.json({ error: "Missing authorization code" }, 400);

  // Extract cli_state if present (format: "oauthUUID|cliState")
  const stateParts = state.split("|");
  const cliState = stateParts.length > 1 ? stateParts[1] : null;

  const tokenRes = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: GITHUB_CLIENT_ID, client_secret: GITHUB_CLIENT_SECRET, code }),
  });

  const tokenData = (await tokenRes.json()) as { access_token?: string; error?: string };
  if (!tokenData.access_token) {
    return c.json({ error: "GitHub OAuth failed" }, 400);
  }

  const ghUserRes = await fetch("https://api.github.com/user", {
    headers: {
      Authorization: `Bearer ${tokenData.access_token}`,
      "User-Agent": "skillbuilders/1.0",
    },
  });
  const ghUser = (await ghUserRes.json()) as {
    id: number;
    login: string;
    avatar_url?: string;
    email?: string;
  };

  if (!ghUser.id || !ghUser.login) {
    return c.json({ error: "Failed to fetch GitHub profile" }, 400);
  }

  const [user] = await db
    .insert(users)
    .values({
      githubId: ghUser.id,
      username: ghUser.login,
      ...(ghUser.email ? { email: ghUser.email } : {}),
      ...(ghUser.avatar_url ? { avatarUrl: ghUser.avatar_url } : {}),
    })
    .onConflictDoUpdate({
      target: users.githubId,
      set: {
        username: ghUser.login,
        ...(ghUser.avatar_url ? { avatarUrl: ghUser.avatar_url } : {}),
        updatedAt: new Date(),
      },
    })
    .returning();

  if (!user || user.isBanned) {
    return c.json({ error: "Account suspended" }, 403);
  }

  // Build meta only with defined values — exactOptionalPropertyTypes safe
  const sessionMeta: { ip?: string; ua?: string } = {};
  const ip = c.req.header("x-forwarded-for");
  const ua = c.req.header("user-agent");
  if (ip) sessionMeta.ip = ip;
  if (ua) sessionMeta.ua = ua;

  const sessionId = await createSession(user.id, sessionMeta);

  await db.insert(auditLog).values({
    action: "session.create",
    actorId: user.id,
    metadata: { githubId: ghUser.id },
    ...(ip ? { ipAddress: ip } : {}),
  });

  c.header(
    "Set-Cookie",
    `sb_session=${sessionId}; HttpOnly; Secure; SameSite=Lax; Max-Age=${60 * 60 * 24 * 7}; Path=/`,
  );

  if (cliState) {
    await redis.setex(
      `cli_auth:${cliState}`,
      60,
      JSON.stringify({ token: sessionId, username: ghUser.login }),
    );
    return c.redirect(`${WEB_URL}/library?cli=done`);
  }

  return c.redirect(`${WEB_URL}/library`);
});

// Logout
authRouter.post("/logout", requireAuth, async (c) => {
  const session = c.get("session") as SessionData;
  await destroySession(session.sessionId);

  await db.insert(auditLog).values({
    action: "session.destroy",
    actorId: session.userId,
  });

  c.header("Set-Cookie", "sb_session=; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Path=/");
  return c.json({ success: true });
});

// Get current user
authRouter.get("/me", requireAuth, async (c) => {
  const session = c.get("session") as SessionData;
  const [user] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
  if (!user) return c.json({ error: "User not found" }, 404);
  return c.json(user);
});

// CLI auth poll
authRouter.get("/cli/poll", async (c) => {
  const state = c.req.query("state");
  if (!state) return c.json({ error: "state query param required" }, 400);

  const raw = await redis.get(`cli_auth:${state}`);
  if (!raw) return c.json({ error: "Not found" }, 404);

  let data: { pending?: boolean; token?: string; username?: string };
  try {
    data = JSON.parse(raw);
  } catch {
    return c.json({ error: "Invalid session data" }, 500);
  }

  if (data.pending) {
    return c.json({ status: "pending" }, 202);
  }

  if (data.token && data.username) {
    await redis.del(`cli_auth:${state}`);
    return c.json({ token: data.token, username: data.username }, 200);
  }

  return c.json({ error: "Unknown state" }, 500);
});
