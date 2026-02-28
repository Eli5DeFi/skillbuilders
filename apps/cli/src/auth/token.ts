import { join } from "node:path";
import { homedir } from "node:os";
import { mkdir, readFile, writeFile, chmod } from "node:fs/promises";

const TOKEN_PATH = join(homedir(), ".skillbuilders", "auth.json");

interface StoredAuth {
  token: string;
  savedAt: string;
}

export async function saveAuthToken(token: string): Promise<void> {
  const dir = join(homedir(), ".skillbuilders");
  await mkdir(dir, { recursive: true });
  const data: StoredAuth = { token, savedAt: new Date().toISOString() };
  await writeFile(TOKEN_PATH, JSON.stringify(data), { encoding: "utf8", mode: 0o600 });
  // Ensure file is only readable by the current user
  await chmod(TOKEN_PATH, 0o600);
}

export async function loadAuthToken(): Promise<string | null> {
  try {
    const raw = await readFile(TOKEN_PATH, "utf8");
    const data = JSON.parse(raw) as StoredAuth;
    return data.token ?? null;
  } catch {
    return null;
  }
}

export async function clearAuthToken(): Promise<void> {
  try {
    const { unlink } = await import("node:fs/promises");
    await unlink(TOKEN_PATH);
  } catch { /* ignore */ }
}
