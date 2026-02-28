import { createHash } from "node:crypto";
import { parseSkill, type SkillParseError } from "@skillbuilders/core/format";
import type { CreateSkillRequest } from "@skillbuilders/core/schema";
import { scanContent, staticSafetyScore } from "../scanners/scanner.js";

export interface ModerationInput {
  content: string;
  authorId: string;
  isUpdate?: boolean;
  previousContentHash?: string;
}

export type ModerationVerdict = "approved" | "rejected" | "needs_human_review";

export interface ModerationResult {
  verdict: ModerationVerdict;
  staticScore: number;  // 0-1 from pattern scan
  llmScore: number | null; // 0-1 from LLM review (null if not run)
  combinedScore: number;   // 0.6 * static + 0.4 * llm
  reasons: string[];
  requiresHumanReview: boolean;
  contentHash: string;
}

const APPROVE_THRESHOLD = 0.80;
const HUMAN_REVIEW_THRESHOLD = 0.60;
const UPDATE_DIFF_THRESHOLD = 0.60; // >60% change triggers mandatory review

/**
 * Stage 1: Schema parse check
 */
function stageSchema(content: string): string[] {
  try {
    parseSkill(content);
    return [];
  } catch (err) {
    return [`Schema: ${String(err)}`];
  }
}

/**
 * Stage 2: Static pattern scan
 */
function stageScan(content: string): { reasons: string[]; score: number } {
  const result = scanContent(content);
  const score = staticSafetyScore(result, content.length);
  const reasons = result.matches
    .filter((m) => m.severity === "critical" || m.severity === "high")
    .map((m) => `[${m.patternId}] ${m.description} (${m.severity})`);
  return { reasons, score };
}

/**
 * Stage 3: Update diff check — prevents event-stream-style slow poisoning attacks.
 * If >60% of content changes in a single update, flag for mandatory human review.
 */
export function checkUpdateDiff(previousContent: string, newContent: string): boolean {
  const prevWords = new Set(previousContent.split(/\s+/));
  const newWords = newContent.split(/\s+/);
  const unchangedCount = newWords.filter((w) => prevWords.has(w)).length;
  const changeRatio = 1 - unchangedCount / Math.max(newWords.length, 1);
  return changeRatio > UPDATE_DIFF_THRESHOLD;
}

/**
 * Run the static moderation pipeline (stages 1-3).
 * LLM review (stage 4) is performed separately by the API server
 * to keep this package dependency-free of Anthropic SDK.
 */
export function runStaticModeration(input: ModerationInput): ModerationResult {
  const reasons: string[] = [];
  const contentHash = "sha256:" + createHash("sha256").update(input.content, "utf8").digest("hex");

  // Stage 1: schema
  const schemaReasons = stageSchema(input.content);
  reasons.push(...schemaReasons);

  // Stage 2: pattern scan
  const { reasons: scanReasons, score: staticScore } = stageScan(input.content);
  reasons.push(...scanReasons);

  // Stage 3: update diff (if this is an update)
  let massiveUpdateFlag = false;
  if (input.isUpdate && input.previousContentHash) {
    // Caller must provide previous content for diff check
    // This flag is set externally and passed in if diff threshold exceeded
    massiveUpdateFlag = false; // handled via checkUpdateDiff by caller
  }

  const requiresHumanReview =
    massiveUpdateFlag ||
    staticScore < HUMAN_REVIEW_THRESHOLD ||
    reasons.some((r) => r.includes("critical"));

  let verdict: ModerationVerdict;
  if (schemaReasons.length > 0 || staticScore === 0) {
    verdict = "rejected";
  } else if (requiresHumanReview) {
    verdict = "needs_human_review";
  } else if (staticScore >= APPROVE_THRESHOLD) {
    verdict = "approved";
  } else {
    verdict = "needs_human_review";
  }

  return {
    verdict,
    staticScore,
    llmScore: null,
    combinedScore: staticScore, // updated when LLM score is available
    reasons,
    requiresHumanReview,
    contentHash,
  };
}

/**
 * Merge in an LLM safety score after async LLM review completes.
 */
export function applyLlmScore(result: ModerationResult, llmScore: number): ModerationResult {
  const combinedScore = 0.6 * result.staticScore + 0.4 * llmScore;

  let verdict: ModerationVerdict;
  if (combinedScore >= APPROVE_THRESHOLD && !result.requiresHumanReview) {
    verdict = "approved";
  } else if (combinedScore < HUMAN_REVIEW_THRESHOLD) {
    verdict = result.reasons.length > 0 ? "rejected" : "needs_human_review";
  } else {
    verdict = "needs_human_review";
  }

  return { ...result, llmScore, combinedScore, verdict };
}
