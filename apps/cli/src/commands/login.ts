import { Command } from "commander";
import chalk from "chalk";
import { saveAuthToken } from "../auth/token.js";

const API_URL = process.env["SKILLBUILDERS_API_URL"] ?? "https://api.skillbuilders.dev";
const WEB_URL = process.env["SKILLBUILDERS_WEB_URL"] ?? "https://skillbuilders.dev";

export const loginCommand = new Command("login")
  .description("Authenticate with Skill Builders (opens browser for GitHub OAuth)")
  .action(async () => {
    console.log(chalk.cyan("\nOpening browser for GitHub authentication...\n"));

    // Generate a device code flow state
    const state = crypto.randomUUID();

    const authUrl = `${WEB_URL}/auth/cli?state=${state}`;
    console.log(`If the browser doesn't open, visit:\n${chalk.blue(authUrl)}\n`);

    // Try to open browser
    try {
      const { exec } = await import("node:child_process");
      const cmd =
        process.platform === "darwin"
          ? `open "${authUrl}"`
          : process.platform === "win32"
            ? `start "${authUrl}"`
            : `xdg-open "${authUrl}"`;
      exec(cmd);
    } catch { /* ignore — URL is printed above */ }

    // Poll for completion
    console.log("Waiting for authentication...");
    const pollUrl = `${API_URL}/auth/cli/poll?state=${state}`;
    const startTime = Date.now();
    const TIMEOUT = 5 * 60 * 1000; // 5 minutes

    while (Date.now() - startTime < TIMEOUT) {
      await sleep(3000);
      try {
        const res = await fetch(pollUrl);
        if (res.status === 200) {
          const data = await res.json() as { token: string; username: string };
          await saveAuthToken(data.token);
          console.log(chalk.green(`\nAuthenticated as ${chalk.bold(data.username)}`));
          return;
        }
        if (res.status !== 202) {
          console.error(chalk.red("Authentication failed"));
          process.exit(1);
        }
      } catch { /* retry */ }
    }

    console.error(chalk.red("Authentication timed out. Please try again."));
    process.exit(1);
  });

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
