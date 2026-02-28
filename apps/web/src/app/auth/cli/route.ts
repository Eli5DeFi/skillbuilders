import { type NextRequest, NextResponse } from "next/server";

const API_URL = process.env["API_URL"] ?? "http://localhost:3001";

/**
 * GET /auth/cli?state=<uuid>
 *
 * Entry point for CLI device-code OAuth flow.
 * Reads ?state= and redirects to the API's GitHub OAuth, passing it as cli_state
 * so the callback can write the token to Redis for CLI polling.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const state = request.nextUrl.searchParams.get("state");

  if (!state || state.length < 10) {
    return new NextResponse(
      `<!doctype html>
<html lang="en">
<head><title>Invalid Auth Request — Skill Builders</title></head>
<body style="background:#030712;color:#f3f4f6;font-family:monospace;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">
  <div style="border:1px solid #991b1b;background:#450a0a;padding:2rem;border-radius:0.75rem;max-width:400px;text-align:center">
    <h1 style="color:#fca5a5;margin:0 0 0.5rem">Invalid Auth Request</h1>
    <p style="color:#f87171;font-size:0.875rem;margin:0">
      Missing or invalid <code>state</code> parameter.<br/>
      Run <code>skillbuilders login</code> to start authentication.
    </p>
  </div>
</body>
</html>`,
      { status: 400, headers: { "Content-Type": "text/html" } },
    );
  }

  const githubOAuthUrl = `${API_URL}/auth/github?cli_state=${encodeURIComponent(state)}`;
  return NextResponse.redirect(githubOAuthUrl);
}
