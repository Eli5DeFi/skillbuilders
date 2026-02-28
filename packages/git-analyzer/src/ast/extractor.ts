import { createHash } from "node:crypto";
import { extname } from "node:path";

export interface FunctionSignature {
  name: string;
  params: string[];
  returnType: string | null;
  isExported: boolean;
  isAsync: boolean;
  filePath: string;
  lineNumber: number;
}

export interface ExtractedPattern {
  name: string;
  description: string;
  occurrences: number;
  exampleFiles: string[];
}

/**
 * Extract function signatures from source content using regex-based heuristics.
 *
 * NOTE: Production implementation should use Tree-sitter (web-tree-sitter WASM)
 * for proper AST parsing. This regex fallback provides reasonable coverage
 * for TypeScript/JavaScript without native module dependencies.
 *
 * CRITICAL INVARIANT: Function BODIES are never extracted — only signatures.
 * This prevents source code exfiltration to the LLM.
 */
export function extractSignaturesFromSource(
  content: string,
  filePath: string,
  _language: string,
): FunctionSignature[] {
  const signatures: FunctionSignature[] = [];
  const lines = content.split("\n");

  // TypeScript/JavaScript function patterns — signature only, no body
  const patterns = [
    // export async function name(params): ReturnType
    /^(export\s+)?(async\s+)?function\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(([^)]*)\)\s*(?::\s*([^{]+))?\s*\{/,
    // export const name = async (params): ReturnType =>
    /^(export\s+)?(?:const|let)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=\s*(async\s+)?\(([^)]*)\)\s*(?::\s*([^=>]+))?\s*=>/,
    // method in class: name(params): ReturnType
    /^\s{2,}(async\s+)?([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(([^)]*)\)\s*(?::\s*([^{]+))?\s*\{/,
  ];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";

    for (const pattern of patterns) {
      const m = pattern.exec(line);
      if (!m) continue;

      const isExported = /\bexport\b/.test(line);
      const isAsync = /\basync\b/.test(line);

      // Extract name from appropriate capture group
      const name = m[3] ?? m[2] ?? "";
      if (!name || name.length > 60) continue;

      // Extract params as list of names only (no types — minimal info)
      const rawParams = m[4] ?? m[3] ?? "";
      const params = rawParams
        .split(",")
        .map((p) => p.trim().split(":")[0]?.trim() ?? "")
        .filter(Boolean)
        .slice(0, 10); // cap at 10 params

      // Extract return type annotation only
      const returnType = (m[5] ?? m[4])?.trim().replace(/\s*\{.*/, "").trim() ?? null;

      signatures.push({
        name,
        params,
        returnType: returnType?.slice(0, 80) ?? null,
        isExported,
        isAsync,
        filePath,
        lineNumber: i + 1,
      });

      break; // Only match one pattern per line
    }
  }

  return signatures;
}

/**
 * Aggregate raw signatures into higher-level patterns based on naming conventions.
 * Returns patterns sorted by occurrence frequency.
 */
export function aggregatePatterns(
  signatures: FunctionSignature[],
  adoptionThreshold = 0.05, // 5% of files
  totalFiles = 1,
): ExtractedPattern[] {
  const patternCounts = new Map<string, { count: number; files: Set<string> }>();

  // Naming convention patterns
  const namingRules = [
    { pattern: /^use[A-Z]/, name: "React hooks (use* convention)" },
    { pattern: /^handle[A-Z]/, name: "Event handlers (handle* convention)" },
    { pattern: /^on[A-Z]/, name: "Event callbacks (on* convention)" },
    { pattern: /^get[A-Z]/, name: "Getter functions (get* convention)" },
    { pattern: /^set[A-Z]/, name: "Setter functions (set* convention)" },
    { pattern: /^create[A-Z]/, name: "Factory functions (create* convention)" },
    { pattern: /^build[A-Z]/, name: "Builder functions (build* convention)" },
    { pattern: /^fetch[A-Z]/, name: "Async fetch functions (fetch* convention)" },
    { pattern: /^validate[A-Z]/, name: "Validation functions (validate* convention)" },
    { pattern: /^parse[A-Z]/, name: "Parser functions (parse* convention)" },
    { pattern: /^format[A-Z]/, name: "Formatter functions (format* convention)" },
    { pattern: /^transform[A-Z]/, name: "Transform functions (transform* convention)" },
    { pattern: /^is[A-Z]/, name: "Boolean predicates (is* convention)" },
    { pattern: /^has[A-Z]/, name: "Boolean predicates (has* convention)" },
    { pattern: /^can[A-Z]/, name: "Permission checks (can* convention)" },
  ];

  for (const sig of signatures) {
    for (const rule of namingRules) {
      if (rule.pattern.test(sig.name)) {
        const entry = patternCounts.get(rule.name) ?? { count: 0, files: new Set() };
        entry.count++;
        entry.files.add(sig.filePath);
        patternCounts.set(rule.name, entry);
      }
    }

    // Async pattern
    if (sig.isAsync) {
      const entry = patternCounts.get("Async functions") ?? { count: 0, files: new Set() };
      entry.count++;
      entry.files.add(sig.filePath);
      patternCounts.set("Async functions", entry);
    }

    // Exported pattern
    if (sig.isExported) {
      const entry = patternCounts.get("Exported functions") ?? { count: 0, files: new Set() };
      entry.count++;
      entry.files.add(sig.filePath);
      patternCounts.set("Exported functions", entry);
    }
  }

  const minOccurrences = Math.max(3, Math.floor(totalFiles * adoptionThreshold));

  return Array.from(patternCounts.entries())
    .filter(([, v]) => v.count >= minOccurrences)
    .sort((a, b) => b[1].count - a[1].count)
    .map(([name, v]) => ({
      name,
      description: `Detected in ${v.files.size} files`,
      occurrences: v.count,
      exampleFiles: Array.from(v.files).slice(0, 3),
    }));
}
