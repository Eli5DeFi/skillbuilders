import { Command } from "commander";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
import ora from "ora";
import chalk from "chalk";
import Anthropic from "@anthropic-ai/sdk";
import { detectLanguages, detectFrameworks } from "@skillbuilders/git-analyzer/profiler";
import { getCommitHistory, buildCouplingMatrix } from "@skillbuilders/git-analyzer/git";
import { extractSignaturesFromSource, aggregatePatterns } from "@skillbuilders/git-analyzer/ast";
import { AnalysisCache } from "@skillbuilders/git-analyzer/cache";
import { buildAnalysisPayload } from "@skillbuilders/git-analyzer/synthesis";
import { buildCliSynthesisPrompt } from "@skillbuilders/ai/prompts";
import { SandboxedFS } from "@skillbuilders/core/sandbox";
import { parseSkill, serializeSkill } from "@skillbuilders/core/format";
import { runStaticModeration } from "@skillbuilders/security/pipeline";
import { homedir } from "node:os";
import { join, extname } from "node:path";

const SUPPORTED_EXTENSIONS = new Set([
  ".ts", ".tsx", ".js", ".jsx", ".mts", ".mjs",
  ".py", ".rs", ".go", ".java", ".kt", ".rb",
]);

const MAX_FILES = 2_000;
const MAX_FILE_SIZE = 200_000; // 200KB — skip files larger than this

export const analyzeCommand = new Command("analyze")
  .description("Analyze a git repository and generate a skill file")
  .argument("[path]", "Path to git repository", ".")
  .option("-o, --output <file>", "Output file path")
  .option("--no-cache", "Skip incremental cache")
  .option("--dry-run", "Print generated skill without saving")
  .action(async (repoPath: string, opts: { output?: string; cache: boolean; dryRun?: boolean }) => {
    const absPath = resolve(repoPath);
    const spinner = ora();

    try {
      spinner.start("Scanning repository...");

      const fs = new SandboxedFS(absPath);
      const cacheDir = join(homedir(), ".skillbuilders", "cache");
      const cache = new AnalysisCache(cacheDir);

      // Enumerate files (no content read yet)
      const allFiles = await walkDirectory(fs, "");
      const sourceFiles = allFiles.filter((f) =>
        SUPPORTED_EXTENSIONS.has(extname(f).toLowerCase()),
      );

      if (sourceFiles.length === 0) {
        spinner.fail("No supported source files found");
        process.exit(1);
      }

      // Detect languages from file extensions (no reads)
      const languages = detectLanguages(sourceFiles);

      // Try to read package.json for framework detection
      let packageDeps: Record<string, string> = {};
      if (await fs.exists("package.json")) {
        try {
          const pkgRaw = await fs.readFile("package.json");
          const pkg = JSON.parse(pkgRaw) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
          packageDeps = { ...pkg.dependencies, ...pkg.devDependencies };
        } catch { /* skip */ }
      }

      const frameworks = detectFrameworks(sourceFiles, packageDeps);

      // Git history (file paths only)
      spinner.text = "Analyzing git history...";
      let commitHistory: Awaited<ReturnType<typeof getCommitHistory>> = [];
      try {
        commitHistory = await getCommitHistory(absPath, 500);
      } catch { /* not a git repo or no history */ }

      const coupledModules = buildCouplingMatrix(commitHistory, 3, 20);

      // AST extraction — signatures only, never bodies
      spinner.text = "Extracting code patterns...";
      const allSignatures: ReturnType<typeof extractSignaturesFromSource>[0][] = [];

      const fileSample = sourceFiles.slice(0, MAX_FILES);
      for (const filePath of fileSample) {
        try {
          const stat = await fs.stat(filePath);
          if (stat.size > MAX_FILE_SIZE) continue;

          const content = await fs.readFile(filePath);
          const lang = languages[0]?.name ?? "unknown";
          const sigs = extractSignaturesFromSource(content, filePath, lang);
          allSignatures.push(...sigs);
        } catch { /* skip unreadable files */ }
      }

      const patterns = aggregatePatterns(allSignatures, 0.05, fileSample.length);

      // Build sanitized payload
      const repoName = absPath.split("/").pop() ?? "unknown-repo";
      const payload = buildAnalysisPayload({
        repoName,
        fileCount: fileSample.length,
        commitCount: commitHistory.length,
        languages,
        frameworks,
        patterns,
        coupledModules,
      });

      // LLM synthesis
      spinner.text = "Generating skill with Claude...";
      const apiKey = process.env["ANTHROPIC_API_KEY"];
      if (!apiKey) {
        spinner.fail("ANTHROPIC_API_KEY environment variable is required");
        process.exit(1);
      }

      const anthropic = new Anthropic({ apiKey });
      const prompt = buildCliSynthesisPrompt(payload);

      const msg = await anthropic.messages.create({
        model: "claude-opus-4-6",
        max_tokens: 4096,
        messages: [{ role: "user", content: prompt }],
      });

      const rawContent = msg.content[0]?.type === "text" ? msg.content[0].text : "";

      // Extract .skill.md content from code block if wrapped
      const codeBlockMatch = /```(?:[\w]*\n)?([\s\S]+?)```/.exec(rawContent);
      const skillContent = codeBlockMatch?.[1]?.trim() ?? rawContent.trim();

      // Validate generated skill
      spinner.text = "Validating generated skill...";
      try {
        parseSkill(skillContent);
      } catch (err) {
        spinner.fail(`Generated skill has invalid format: ${String(err)}`);
        if (opts.dryRun) {
          console.log(chalk.yellow("\nRaw output:\n"), skillContent);
        }
        process.exit(1);
      }

      // Static moderation scan
      const modResult = runStaticModeration({
        content: skillContent,
        authorId: "cli-local",
      });

      if (modResult.verdict === "rejected") {
        spinner.fail("Generated skill failed moderation");
        console.error(chalk.red("Reasons:"), modResult.reasons.join(", "));
        process.exit(1);
      }

      spinner.succeed("Skill generated successfully");

      if (opts.dryRun) {
        console.log(chalk.cyan("\n─── Generated Skill ─────────────────────────────\n"));
        console.log(skillContent);
        console.log(chalk.cyan("\n─────────────────────────────────────────────────\n"));
        console.log(chalk.green(`Moderation score: ${modResult.combinedScore.toFixed(2)}`));
        return;
      }

      const outputPath = opts.output ?? `${repoName}.skill.md`;
      const { writeFile } = await import("node:fs/promises");
      await writeFile(resolve(outputPath), skillContent, "utf8");

      console.log(chalk.green(`\nSkill saved to: ${outputPath}`));
      console.log(
        chalk.gray(
          `Run ${chalk.white(`skillbuilders publish ${outputPath}`)} to share it in the library`,
        ),
      );
    } catch (err) {
      spinner.fail(`Analysis failed: ${String(err)}`);
      process.exit(1);
    }
  });

async function walkDirectory(fs: SandboxedFS, dir: string, results: string[] = []): Promise<string[]> {
  const entries = await fs.listDir(dir || ".");
  for (const entry of entries) {
    const fullPath = dir ? `${dir}/${entry}` : entry;
    if (entry.endsWith("/")) {
      const dirName = entry.slice(0, -1);
      // Skip common non-source directories
      if (["node_modules", ".git", "dist", "build", ".next", "coverage", "vendor", "__pycache__"].includes(dirName)) {
        continue;
      }
      if (results.length < MAX_FILES) {
        await walkDirectory(fs, fullPath.slice(0, -1), results);
      }
    } else {
      results.push(fullPath);
    }
  }
  return results;
}
