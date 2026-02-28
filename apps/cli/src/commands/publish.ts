import { Command } from "commander";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import ora from "ora";
import chalk from "chalk";
import { parseSkill } from "@skillbuilders/core/format";
import { runStaticModeration } from "@skillbuilders/security/pipeline";
import { loadAuthToken } from "../auth/token.js";

const API_URL = process.env["SKILLBUILDERS_API_URL"] ?? "https://api.skillbuilders.dev";

export const publishCommand = new Command("publish")
  .description("Publish a skill file to the Skill Builders library")
  .argument("<file>", "Path to .skill.md file")
  .option("--visibility <visibility>", "public | unlisted | private", "public")
  .action(async (filePath: string, opts: { visibility: string }) => {
    const spinner = ora();

    try {
      const absPath = resolve(filePath);
      const content = await readFile(absPath, "utf8");

      // Validate locally first
      spinner.start("Validating skill...");
      let skill;
      try {
        skill = parseSkill(content);
      } catch (err) {
        spinner.fail(`Invalid skill file: ${String(err)}`);
        process.exit(1);
      }

      // Local moderation pre-check
      const modResult = runStaticModeration({ content, authorId: "cli-local" });
      if (modResult.verdict === "rejected") {
        spinner.fail("Skill failed local moderation check");
        for (const reason of modResult.reasons) {
          console.error(chalk.red(`  - ${reason}`));
        }
        process.exit(1);
      }

      spinner.succeed("Skill validated");

      // Auth check
      const token = await loadAuthToken();
      if (!token) {
        console.error(chalk.yellow("\nNot authenticated. Run: skillbuilders login"));
        process.exit(1);
      }

      // Upload to API
      spinner.start("Publishing to library...");
      const res = await fetch(`${API_URL}/skills`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: `sb_session=${token}`,
        },
        body: JSON.stringify({
          title: skill.frontmatter.title,
          description: skill.frontmatter.description,
          domain: skill.frontmatter.domain,
          tags: skill.frontmatter.tags,
          content,
          visibility: opts.visibility,
        }),
      });

      if (!res.ok) {
        const body = await res.json() as { error?: string; reasons?: string[] };
        spinner.fail(`Publish failed: ${body.error ?? res.statusText}`);
        if (body.reasons?.length) {
          for (const r of body.reasons) {
            console.error(chalk.red(`  - ${r}`));
          }
        }
        process.exit(1);
      }

      const result = await res.json() as { skill: { slug: string }; moderation: { verdict: string } };
      spinner.succeed("Skill published!");

      console.log(chalk.green(`\nView at: https://skillbuilders.dev/skills/${result.skill.slug}`));

      if (result.moderation.verdict === "needs_human_review") {
        console.log(chalk.yellow("Note: Skill is pending moderator review before going public."));
      }
    } catch (err) {
      spinner.fail(`Publish failed: ${String(err)}`);
      process.exit(1);
    }
  });
