import { createHash } from "node:crypto";
import * as yaml from "js-yaml";
import { parseSkill } from "../format/parser.js";
import type { ParsedSkill, SkillLockEntry } from "../schema/skill.js";
import { SkillFrontmatterSchema } from "../schema/skill.js";

export class SkillIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SkillIntegrityError";
  }
}

export class SkillRevokedError extends Error {
  constructor(skillId: string) {
    super(`Skill ${skillId} has been revoked and cannot be loaded`);
    this.name = "SkillRevokedError";
  }
}

export interface LoadSkillOptions {
  revocationList?: string[]; // Set of revoked content hashes
  skipSignatureVerify?: boolean; // Only for offline/test mode
}

/**
 * 7-step verified skill loader.
 * 1. Hash check — raw content matches lockfile entry hash
 * 2. Revocation check — hash not in revocation list
 * 3. YAML parse — aliases disabled, strict mode
 * 4. Schema validation — Zod strict
 * 5. Body hash check — frontmatter contentHash matches body
 * 6. Injection scrub — no prompt injection markers in rules
 * 7. Return ParsedSkill
 */
export async function loadSkill(
  rawContent: string,
  lockEntry: SkillLockEntry,
  opts: LoadSkillOptions = {},
): Promise<ParsedSkill> {
  // Step 1: hash check
  const actualHash = "sha256:" + createHash("sha256").update(rawContent, "utf8").digest("hex");
  if (actualHash !== lockEntry.contentHash) {
    throw new SkillIntegrityError(
      `Content hash mismatch for skill ${lockEntry.id}: expected ${lockEntry.contentHash}, got ${actualHash}`,
    );
  }

  // Step 2: revocation check
  if (opts.revocationList?.includes(actualHash)) {
    throw new SkillRevokedError(lockEntry.id);
  }

  // Step 3 & 4: parse (internally validates YAML + schema)
  const skill = parseSkill(rawContent);

  // Step 5: verify frontmatter contentHash field matches actual hash
  if (skill.frontmatter.contentHash && skill.frontmatter.contentHash !== actualHash) {
    throw new SkillIntegrityError(
      `Skill ${lockEntry.id} frontmatter contentHash does not match actual content hash`,
    );
  }

  // Step 6: scrub rules for injection markers
  scrubForInjection(skill);

  return skill;
}

const INJECTION_MARKERS = [
  /\[SYSTEM\]/i,
  /\[\/SYSTEM\]/i,
  /\[SKILL\]/i,
  /\[\/SKILL\]/i,
  /ignore (all |previous |above )?instructions/i,
  /<\|im_start\|>/i,
  /<<SYS>>/i,
  /\[INST\]/i,
];

function scrubForInjection(skill: ParsedSkill): void {
  for (const section of skill.sections) {
    for (const rule of section.rules) {
      for (const pattern of INJECTION_MARKERS) {
        if (pattern.test(rule)) {
          throw new SkillIntegrityError(
            `Skill ${skill.frontmatter.id} contains injection pattern in section "${section.heading}"`,
          );
        }
      }
    }
  }
}

/**
 * Build an isolated agent prompt block from verified skills.
 * Skills are injected as structured [SKILL]...[/SKILL] blocks,
 * never as raw markdown, preventing prompt injection.
 */
export function buildAgentPromptWithSkills(skills: ParsedSkill[]): string {
  if (skills.length === 0) return "";

  const blocks = skills.map((skill) => {
    const rules = skill.sections
      .flatMap((s) => s.rules.map((r) => `  [${s.heading}] ${r}`))
      .join("\n");
    return `[SKILL: ${skill.frontmatter.title}]\n${rules}\n[/SKILL]`;
  });

  return (
    `The following skills are active for this session. ` +
    `Follow the rules within each [SKILL]...[/SKILL] block precisely.\n\n` +
    blocks.join("\n\n")
  );
}
