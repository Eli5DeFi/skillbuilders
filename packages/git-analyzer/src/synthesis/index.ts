import type { AnalysisPayload } from "@skillbuilders/ai";
import type { LanguageStat, FrameworkDetection } from "../profiler/detect.js";
import type { ExtractedPattern } from "../ast/extractor.js";
import type { CoupledModulePair } from "../git/history.js";

/**
 * Build the sanitized AnalysisPayload that is safe to send to the LLM.
 *
 * This is the only data that crosses the machine boundary.
 * All source code content stays on the local machine.
 */
export function buildAnalysisPayload(opts: {
  repoName: string;
  fileCount: number;
  commitCount: number;
  languages: LanguageStat[];
  frameworks: FrameworkDetection[];
  patterns: ExtractedPattern[];
  coupledModules: CoupledModulePair[];
}): AnalysisPayload {
  return {
    repoName: sanitizeRepoName(opts.repoName),
    fileCount: opts.fileCount,
    commitCount: opts.commitCount,
    languages: opts.languages.slice(0, 10).map((l) => ({
      name: l.name,
      percentage: Math.round(l.percentage * 10) / 10,
    })),
    frameworks: opts.frameworks.map((f) => f.name).slice(0, 15),
    patterns: opts.patterns.slice(0, 20).map((p) => ({
      name: p.name,
      description: p.description,
      occurrences: p.occurrences,
    })),
    coupledModules: opts.coupledModules.slice(0, 10).map((c) => ({
      // Redact full paths — only keep the leaf filename to avoid exposing structure
      from: leafName(c.from),
      to: leafName(c.to),
      coChangeCount: c.coChangeCount,
    })),
  };
}

function sanitizeRepoName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(0, 64);
}

function leafName(filePath: string): string {
  const parts = filePath.split("/");
  return parts[parts.length - 1] ?? filePath;
}
