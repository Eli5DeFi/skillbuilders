import type { AnalysisPayload } from "../types.js";

/**
 * Build the synthesis prompt from a sanitized repo analysis payload.
 * IMPORTANT: Only the payload allowlisted fields are ever sent to the LLM —
 * never raw file contents, never function bodies.
 */
export function buildCliSynthesisPrompt(payload: AnalysisPayload): string {
  const frameworkList = payload.frameworks.join(", ") || "none detected";
  const langList = payload.languages
    .map((l) => `${l.name} (${l.percentage.toFixed(1)}%)`)
    .join(", ");

  const patternSummary = payload.patterns
    .slice(0, 20) // cap at 20 top patterns
    .map((p) => `- ${p.name}: ${p.description} (seen in ${p.occurrences} files)`)
    .join("\n");

  const couplingInfo = payload.coupledModules
    .slice(0, 10)
    .map((c) => `- ${c.from} ↔ ${c.to} (${c.coChangeCount} co-changes)`)
    .join("\n");

  return `\
You are analyzing a software repository to generate a skill file that captures its \
coding conventions and architectural patterns.

## Repository profile

Languages: ${langList}
Frameworks: ${frameworkList}
Total files analyzed: ${payload.fileCount}
Commit history analyzed: ${payload.commitCount} commits

## Detected patterns (function signatures and usage, NO function bodies)

${patternSummary || "No significant patterns detected."}

## High-coupling module pairs (co-change analysis)

${couplingInfo || "No high-coupling pairs detected."}

## Task

Generate a complete, valid .skill.md file that captures the most important conventions, \
patterns, and architectural decisions visible in this repository.

Requirements:
- Output ONLY the .skill.md content
- Infer the domain from the languages/frameworks
- Base rules on OBSERVED patterns, not generic advice
- 4-7 sections, each with 4-8 specific, actionable rules
- Do NOT reveal or reconstruct source code
- Do NOT include file paths that could leak private structure
- Do NOT include any credentials or secrets (there should be none in the payload)

Format:
\`\`\`
---
id: <kebab-case slug from repo name>
title: <descriptive title>
description: <1-2 sentences about what this skill captures>
version: "1.0.0"
domain: <detected domain>
tags: [<relevant tags>]
author: "automated-cli"
authorId: "00000000-0000-0000-0000-000000000000"
license: "MIT"
visibility: "unlisted"
agentCompatibility: ["any"]
minContextTokens: 4000
createdAt: "${new Date().toISOString()}"
updatedAt: "${new Date().toISOString()}"
---

## <Section>

- <Rule>
\`\`\`
`;
}

/**
 * Prompt to ask the LLM to identify the primary domain of a repo.
 */
export function buildDomainDetectionPrompt(
  languages: string[],
  frameworks: string[],
  filePatterns: string[],
): string {
  return `\
Given the following repository characteristics, identify the primary domain.

Languages: ${languages.join(", ")}
Frameworks/libraries: ${frameworks.join(", ")}
Common file patterns: ${filePatterns.slice(0, 20).join(", ")}

Respond with exactly one of these domain values and nothing else:
frontend | backend | infrastructure | data | security | mobile | ml | general
`;
}
