import { MODERATION_PATTERNS, type ModerationPattern } from "./patterns.js";

export interface ScanMatch {
  patternId: string;
  category: ModerationPattern["category"];
  severity: ModerationPattern["severity"];
  description: string;
  matchedText: string;
  offset: number;
}

export interface ScanResult {
  passed: boolean;
  criticalCount: number;
  highCount: number;
  mediumCount: number;
  lowCount: number;
  matches: ScanMatch[];
}

const SEVERITY_WEIGHTS = { critical: 4, high: 3, medium: 2, low: 1 } as const;

/**
 * Scan raw content against all moderation patterns.
 * Returns a ScanResult with all matches and aggregate counts.
 *
 * A scan fails (passed=false) if any critical or high severity match is found.
 */
export function scanContent(content: string, patterns = MODERATION_PATTERNS): ScanResult {
  const matches: ScanMatch[] = [];

  for (const pat of patterns) {
    // Reset regex state between calls
    const re = new RegExp(pat.pattern.source, pat.pattern.flags.replace("g", "") + "g");
    let match: RegExpExecArray | null;

    while ((match = re.exec(content)) !== null) {
      // Truncate matched text to avoid leaking large payloads in logs
      const matchedText = match[0].slice(0, 120);
      matches.push({
        patternId: pat.id,
        category: pat.category,
        severity: pat.severity,
        description: pat.description,
        matchedText,
        offset: match.index,
      });

      // Prevent infinite loops on zero-length matches
      if (match.index === re.lastIndex) re.lastIndex++;
    }
  }

  const criticalCount = matches.filter((m) => m.severity === "critical").length;
  const highCount = matches.filter((m) => m.severity === "high").length;
  const mediumCount = matches.filter((m) => m.severity === "medium").length;
  const lowCount = matches.filter((m) => m.severity === "low").length;

  return {
    passed: criticalCount === 0 && highCount === 0,
    criticalCount,
    highCount,
    mediumCount,
    lowCount,
    matches,
  };
}

/**
 * Compute a 0-1 static safety score from a ScanResult.
 * 1.0 = perfectly clean; 0.0 = maximum violation density.
 */
export function staticSafetyScore(result: ScanResult, contentLength: number): number {
  if (result.matches.length === 0) return 1.0;

  const weightedSum = result.matches.reduce(
    (acc, m) => acc + SEVERITY_WEIGHTS[m.severity],
    0,
  );

  // Normalize by content length to avoid penalizing longer skills
  const density = weightedSum / Math.max(contentLength / 500, 1);
  return Math.max(0, 1 - density * 0.1);
}
